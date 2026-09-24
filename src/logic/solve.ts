import { resolveEmptyPropsByCell } from './empty.js'
import { prepareStep, step } from './step.js'
import { isYouLike } from './step/shared.js'

import { SPECIAL_NOUN_WORDS } from './types.js'

import type {
  Direction,
  GameState,
  Item,
  RuleCondition,
  RuleKind,
} from './types.js'

// State-space search over the step() pipeline. The engine is a pure
// function, so BFS with a transposition table gives the shortest solution
// under our semantics; a drained frontier means provably unwinnable within
// the explored space. Baba Is You is PSPACE-complete in the general case —
// the caps below turn "too big" into `unknown` rather than a wrong answer.

export type SolveResult =
  | {
      kind: 'solved'
      inputs: string
      depth: number
      expanded: number
      // The reached winning state — waypoint searches chain their next
      // segment from it, so the splice only ever feeds real successors.
      state: GameState
    }
  | { kind: 'exhausted'; expanded: number }
  | {
      kind: 'cutoff'
      // 'exhausted' is only emitted by beam search — a truncated frontier
      // that ran dry proves nothing about the pruned branches.
      reason: 'depth' | 'states' | 'timeout' | 'exhausted'
      expanded: number
    }

// `bfs` proves the shortest solution. `greedy`/`astar`/`wastar` rank by
// the wall-aware you→win distance and dive faster on open boards, but
// tele/swap jumps can beat any distance estimate — the heuristic is
// inadmissible, so their solutions are valid wins, not proven optima.
// `beam` caps each depth layer to `beamWidth` best-ranked nodes: fastest
// and deepest, but trades away both optimality and exhaustion proofs.
// `macro` switches granularity entirely — Sokoban-style pushes/pulls and
// walks-to-goal as single decisions, so a 60-cell corridor costs one
// node instead of sixty; every macro's outcome is still produced by the
// real step() pipeline, which keeps results exact.
export type SolveStrategy =
  | 'bfs'
  | 'greedy'
  | 'astar'
  | 'wastar'
  | 'beam'
  | 'macro'

export type SolveCaps = {
  maxDepth: number
  maxStates: number
  deadlineMs: number
  beamWidth?: number
}

// Action encoding matches replay-input.ts: u/d/l/r move, w waits.
const ACTIONS: ReadonlyArray<{ code: string; direction: Direction | null }> = [
  { code: 'u', direction: 'up' },
  { code: 'd', direction: 'down' },
  { code: 'l', direction: 'left' },
  { code: 'r', direction: 'right' },
  { code: 'w', direction: null },
]

// Props that move or otherwise change entities without player input. A
// board with none of them (and no autonomous/empty/level-subject rules)
// can only change through `you` movement, so `w` is provably a no-op
// there — skipping it saves a full step() call per expanded node.
// `more`/`boom` fire every step (dupes / detonation), `tele` re-rolls a
// pad occupant's destination per turn, `often`/`seldom`/`idle` rules make
// wait meaningful again, as do `empty is …`/`level is …` rules.
const AUTO_PROPS = new Set([
  'move',
  'auto',
  'fall',
  'fallleft',
  'fallright',
  'fallup',
  'chill',
  'nudgeleft',
  'nudgeright',
  'nudgeup',
  'nudgedown',
  'turn',
  'deturn',
  'shift',
  'back',
  'more',
  'boom',
  'tele',
])
// `fear`/`follow`/`mimic` are rule kinds, never item props — their
// autonomous movement only shows up in `state.rules`, so it must be
// detected there rather than via AUTO_PROPS. `make`/`write` spawn every
// turn — a board with no `you` can still change on a wait, so they count
// as autonomous too.
const AUTONOMOUS_RULE_KINDS = new Set<RuleKind>([
  'fear',
  'follow',
  'make',
  'mimic',
  'write',
])
const TURN_SENSITIVE_CONDITIONS = new Set(['often', 'seldom', 'idle'])
const ROLL_CONDITIONS = new Set(['often', 'seldom'])

// Expansion can wrap conditions in an `and` composite (conditional
// mimic copies) — kind checks must look through it.
const conditionHasKind = (
  condition: RuleCondition,
  kinds: ReadonlySet<string>,
): boolean =>
  condition.kind === 'and'
    ? condition.conditions.some((sub) => conditionHasKind(sub, kinds))
    : kinds.has(condition.kind)

type BoardActivity = { hasYou: boolean; hasAuto: boolean; hasVirtualRules: boolean }

const boardActivity = (state: GameState): BoardActivity => {
  let hasYou = false
  let hasAuto = false
  for (const item of state.items) {
    if (isYouLike(item)) hasYou = true
    if (item.props.some((prop) => AUTO_PROPS.has(prop))) hasAuto = true
  }
  let hasVirtualRules = false
  let hasTurnRules = false
  for (const rule of state.rules) {
    if (rule.subject === 'empty' || rule.subject === 'level')
      hasVirtualRules = true
    if (AUTONOMOUS_RULE_KINDS.has(rule.kind)) hasAuto = true
    if (
      rule.condition &&
      conditionHasKind(rule.condition, TURN_SENSITIVE_CONDITIONS)
    )
      hasTurnRules = true
  }
  return {
    hasYou,
    hasAuto: hasAuto || hasTurnRules,
    hasVirtualRules,
  }
}

// `often`/`seldom` rolls, `chill` picks, and `tele` destinations are all
// seeded by `turn` — merging same-layout boards across turns can prune a
// branch that only wins on the right turn, so those boards keep `turn` in
// the key. Everything else derives from the layout, so merging stays
// free for the common case.
const isTurnSeeded = (state: GameState, chillOrTele: boolean): boolean => {
  if (chillOrTele) return true
  for (const rule of state.rules) {
    if (
      rule.condition &&
      conditionHasKind(rule.condition, ROLL_CONDITIONS)
    )
      return true
    if (
      rule.kind === 'is-property' &&
      rule.subject === 'level' &&
      (rule.object === 'chill' || rule.object === 'tele')
    )
      return true
  }
  return false
}

// Numeric dedupe keys. The old string form built one template + join
// per item per successor — the GC dominator in the search profile.
// Instead each item folds into three decorrelated 32-bit chains (zero
// allocation), and the per-item hashes sum into a 96-bit multiset key:
// order-independent, so no sort is needed. Every field mix ends in an
// xor-shift — imul alone is additive-linear, so a trailing run of
// identical fields would propagate differences linearly and make
// field-swaps between items collide systematically; alternating the two
// linears breaks that channel, leaving ~2^-96 per board pair. A false
// merge can only hide a win — the same fail-safe direction as the old
// merging rules — never a false `solved`, since wins come from real
// states.

// Names and originNames come from a small closed vocabulary, so they
// intern to small ints — one Map hit per item instead of reading string
// bytes. Ids start at 1, leaving 0 as the absent-field sentinel.
const internIds = new Map<string, number>()
const intern = (name: string): number => {
  let id = internIds.get(name)
  if (id === undefined) {
    id = internIds.size + 1
    internIds.set(name, id)
  }
  return id
}

const DIR_CODES: Record<Direction, number> = {
  up: 1,
  right: 2,
  down: 3,
  left: 4,
}
const STATUS_CODES: Record<GameState['status'], number> = {
  playing: 1,
  win: 2,
  lose: 3,
}

// Item identity = the same tuple set as the old key plus the unit fields
// that steer later turns: name, x, y, dir, isText, props (in order —
// `word` membership changes the next parse), originName, prevX,
// prevY, id and `followed` (a follow lock refers to an id). `converted`/
// `spawned`/`teleported`/`floatLatch` are excluded — they are wiped or
// resampled before the next step reads them, so they cannot split a
// search state into a distinct future. Presence flags for the optional
// fields live in `flags`/`flags2` so any raw value — `back` anchors can
// sit off-board, e.g. prevX = -1 — stays distinct from absent. The pass
// also reports `chill`/`tele` props so the turn-seeded check doesn't
// rescan items.
type ItemScan = { a: number; b: number; c: number; chillOrTele: boolean }

const scanItems = (state: GameState): ItemScan => {
  let a = 0
  let b = 0
  let c = 0
  let chillOrTele = false
  for (const item of state.items) {
    if (!chillOrTele)
      chillOrTele = item.props.includes('chill') || item.props.includes('tele')
    const nameId = intern(item.name)
    // Each field gets its own multiply — folding two fields into one xor
    // slot (e.g. seed ^ nameId then ^ x) lets distinct items alias
    // pre-mix (nameId1 ^ x1 = nameId2 ^ x2) and collide at ~0.5% on
    // single-field swaps instead of ~2^-96.
    let h1 = Math.imul(nameId ^ 0x9e3779b9, 0x85ebca6b)
    let h2 = Math.imul(nameId ^ 0x85ebca77, 0xc2b2ae35)
    let h3 = Math.imul(nameId ^ 0xc2b2ae3d, 0x165667b1)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    h1 = Math.imul(h1 ^ item.x, 0xcc9e2d51)
    h2 = Math.imul(h2 ^ item.x, 0x1b873593)
    h3 = Math.imul(h3 ^ item.x, 0x27d4eb2f)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    h1 = Math.imul(h1 ^ item.y, 0x85ebca6b)
    h2 = Math.imul(h2 ^ item.y, 0xc2b2ae35)
    h3 = Math.imul(h3 ^ item.y, 0x165667b1)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    const flags =
      ((item.dir === undefined ? 0 : DIR_CODES[item.dir]) << 4) |
      (item.isText ? 8 : 0) |
      (item.originName === undefined ? 0 : 4) |
      (item.prevX === undefined ? 0 : 2) |
      (item.prevY === undefined ? 0 : 1)
    h1 = Math.imul(h1 ^ flags, 0xcc9e2d51)
    h2 = Math.imul(h2 ^ flags, 0x1b873593)
    h3 = Math.imul(h3 ^ flags, 0x27d4eb2f)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    const origin = item.originName === undefined ? 0 : intern(item.originName)
    h1 = Math.imul(h1 ^ origin, 0x85ebca6b)
    h2 = Math.imul(h2 ^ origin, 0xc2b2ae35)
    h3 = Math.imul(h3 ^ origin, 0x165667b1)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    const prevX = item.prevX ?? 0
    h1 = Math.imul(h1 ^ prevX, 0xcc9e2d51)
    h2 = Math.imul(h2 ^ prevX, 0x1b873593)
    h3 = Math.imul(h3 ^ prevX, 0x27d4eb2f)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    const prevY = item.prevY ?? 0
    h1 = Math.imul(h1 ^ prevY, 0x85ebca6b)
    h2 = Math.imul(h2 ^ prevY, 0xc2b2ae35)
    h3 = Math.imul(h3 ^ prevY, 0x165667b1)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    // `followed`/`id` steer the next step (follow locks refer to unit
    // ids), so boards that differ only there must not merge.
    const flags2 = item.followed === undefined ? 0 : 1
    h1 = Math.imul(h1 ^ flags2, 0xcc9e2d51)
    h2 = Math.imul(h2 ^ flags2, 0x1b873593)
    h3 = Math.imul(h3 ^ flags2, 0x27d4eb2f)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    h1 = Math.imul(h1 ^ item.id, 0x85ebca6b)
    h2 = Math.imul(h2 ^ item.id, 0xc2b2ae35)
    h3 = Math.imul(h3 ^ item.id, 0x165667b1)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    const followed = item.followed ?? 0
    h1 = Math.imul(h1 ^ followed, 0xcc9e2d51)
    h2 = Math.imul(h2 ^ followed, 0x1b873593)
    h3 = Math.imul(h3 ^ followed, 0x27d4eb2f)
    h1 ^= h1 >>> 15
    h2 ^= h2 >>> 16
    h3 ^= h3 >>> 13
    // `props` persist and steer the next step (`word` is read during rule
    // collection) — same-position boards with different props have
    // different futures, so the ordered list folds in too.
    h1 = Math.imul(h1 ^ item.props.length, 0x85ebca6b)
    h2 = Math.imul(h2 ^ item.props.length, 0xc2b2ae35)
    h3 = Math.imul(h3 ^ item.props.length, 0x165667b1)
    for (const prop of item.props) {
      const propId = intern(prop)
      h1 = Math.imul(h1 ^ propId, 0xcc9e2d51)
      h2 = Math.imul(h2 ^ propId, 0x1b873593)
      h3 = Math.imul(h3 ^ propId, 0x27d4eb2f)
      h1 ^= h1 >>> 15
      h2 ^= h2 >>> 16
      h3 ^= h3 >>> 13
    }
    a = (a + h1) | 0
    b = (b + h2) | 0
    c = (c + h3) | 0
  }
  return { a, b, c, chillOrTele }
}

// Item sums + header (+ turn, when the board is turn-seeded; + the
// persistent `emptyConverted` cell set when present) → one bigint key.
const foldKey = (
  scan: ItemScan,
  header: number,
  turn: number,
  extra = 0,
): bigint => {
  let a = Math.imul(scan.a ^ header, 0x85ebca6b)
  let b = Math.imul(scan.b ^ header, 0xc2b2ae35)
  let c = Math.imul(scan.c ^ header, 0x165667b1)
  if (turn >= 0) {
    a = Math.imul(a ^ turn, 0x27d4eb2f)
    b = Math.imul(b ^ turn, 0x9e3779b1)
    c = Math.imul(c ^ turn, 0xcc9e2d51)
  }
  if (extra !== 0) {
    a = Math.imul(a ^ extra, 0x27d4eb2f)
    b = Math.imul(b ^ extra, 0x9e3779b1)
    c = Math.imul(c ^ extra, 0xcc9e2d51)
  }
  a ^= a >>> 13
  b ^= b >>> 16
  c ^= c >>> 15
  return (
    (BigInt(a >>> 0) << 64n) |
    (BigInt(b >>> 0) << 32n) |
    BigInt(c >>> 0)
  )
}

// `emptyConverted` survives across turns (official `emptydata.conv`) and
// gates later `empty is x` spawns — two boards identical in layout but
// differing in fired cells have different futures, so the sorted set is
// hashed into the key.
const hashCellSet = (cells: ReadonlySet<number> | undefined): number => {
  if (!cells?.size) return 0
  let hash = 0
  for (const cell of [...cells].sort((p, q) => p - q)) {
    hash = Math.imul(hash ^ cell, 0x9e3779b1)
    hash ^= hash >>> 15
  }
  return hash
}

// Waypoint-goal identity: board contents and status only. `turn` and
// `levelDir` are timing/render details a differently-shaped detour is
// allowed to shift — the full-path replay after a spliced solve is what
// verifies the result.
export const layoutKey = (state: GameState): bigint =>
  foldKey(
    scanItems(state),
    state.items.length * 64 + STATUS_CODES[state.status] * 8,
    -1,
  )

// Dedupe identity for open search. `history` and `levelOffset` are
// excluded on purpose — merging boards that differ only there can hide a
// win behind a different RNG roll, so the failure mode is a safe
// `unknown`, never a false `solved`.
export const stateKey = (state: GameState): bigint => {
  const scan = scanItems(state)
  const header =
    state.items.length * 64 +
    STATUS_CODES[state.status] * 8 +
    (state.levelDir === undefined ? 0 : DIR_CODES[state.levelDir])
  return foldKey(
    scan,
    header,
    isTurnSeeded(state, scan.chillOrTele) ? state.turn : -1,
    hashCellSet(state.emptyConverted),
  )
}

// Guided distance: multi-source BFS from every `win` cell over the grid,
// treating `stop`-prop cells as walls, then the nearest you cell's depth.
// Falls back to a large penalty plus Manhattan when no win is reachable so
// the frontier still prefers closer boards. Boards without you or win rank
// 0, keeping FIFO order. One grid scan costs less than a step() call, so
// it pays for itself whenever the wall-aware ranking saves expansions.
const winDistance = (state: GameState): number => {
  const { width, height } = state
  const cells = width * height
  const blocked = new Uint8Array(cells)
  const dist = new Int32Array(cells).fill(-1)
  const queue: number[] = []
  const wins: number[] = []
  for (const item of state.items) {
    const cell = item.y * width + item.x
    if (item.props.includes('win')) {
      dist[cell] = 0
      queue.push(cell)
      wins.push(cell)
    }
    if (item.props.includes('stop')) blocked[cell] = 1
  }
  // Rule-assembly fallback: with no live `win` prop, progress means
  // forming `X IS WIN` (and `X IS YOU` when nothing is controllable).
  // A rule needs three cards on one line — subject, `is`, object — so
  // the cost is a shared-`is` pairing: the cheapest (noun-text, is) +
  // (object-text, same is) Manhattan sum over every candidate noun that
  // has a unit or card on the board.
  const textItems = state.items.filter((item) => item.isText)
  const isCards = textItems.filter((item) => item.name === 'is')
  const nouns = new Set<string>()
  for (const item of state.items) {
    if (!item.isText) nouns.add(item.name)
  }
  // `text is …` rules are also formable — a text card can be the
  // subject — as can the special nouns (`empty is win`, `all is you`).
  if (textItems.length > 0) nouns.add('text')
  for (const word of SPECIAL_NOUN_WORDS) nouns.add(word)
  const assembleCost = (object: string): number => {
    const objects = textItems.filter((item) => item.name === object)
    if (!objects.length || !isCards.length)
      return Number.POSITIVE_INFINITY
    let best = Number.POSITIVE_INFINITY
    for (const is of isCards) {
      let nearestObject = Number.POSITIVE_INFINITY
      for (const o of objects) {
        const d = Math.abs(o.x - is.x) + Math.abs(o.y - is.y)
        if (d < nearestObject) nearestObject = d
      }
      let nearestSubject = Number.POSITIVE_INFINITY
      for (const s of textItems) {
        if (!nouns.has(s.name) || s.name === 'is') continue
        const d = Math.abs(s.x - is.x) + Math.abs(s.y - is.y)
        if (d < nearestSubject) nearestSubject = d
      }
      const cost = nearestObject + nearestSubject
      if (cost < best) best = cost
    }
    return best
  }
  if (queue.length === 0) {
    const hasYou = state.items.some((i) => i.props.includes('you'))
    const winCost = assembleCost('win')
    const youCost = hasYou ? 0 : assembleCost('you')
    return (
      (winCost === Number.POSITIVE_INFINITY ? cells : winCost) +
      (youCost === Number.POSITIVE_INFINITY ? cells : youCost)
    )
  }
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head] as number
    const x = cell % width
    const y = (cell / width) | 0
    const next = dist[cell] as number + 1
    const neighbors = [
      x > 0 ? cell - 1 : -1,
      x < width - 1 ? cell + 1 : -1,
      y > 0 ? cell - width : -1,
      y < height - 1 ? cell + width : -1,
    ]
    for (const n of neighbors) {
      if (n >= 0 && dist[n] === -1 && !blocked[n]) {
        dist[n] = next
        queue.push(n)
      }
    }
  }
  let best = Number.POSITIVE_INFINITY
  let nearestWin = Number.POSITIVE_INFINITY
  for (const item of state.items) {
    if (!item.props.includes('you')) continue
    const cell = item.y * width + item.x
    const d = dist[cell] ?? -1
    if (d >= 0) {
      if (d < best) best = d
      continue
    }
    for (const win of wins) {
      const manhattan =
        Math.abs(item.x - (win % width)) +
        Math.abs(item.y - ((win / width) | 0))
      if (manhattan < nearestWin) nearestWin = manhattan
    }
  }
  if (best < Number.POSITIVE_INFINITY) return best
  if (nearestWin < Number.POSITIVE_INFINITY) return cells + nearestWin
  return 0
}

// Search nodes carry parent links instead of input strings: appending the
// whole path to every queued node costs O(depth) per edge and scales
// badly past depth ~50. The path is rebuilt once, when a goal pops.
type SearchNode = {
  state: GameState
  parent: SearchNode | null
  code: string
  depth: number
  score: number
}

const rootNode = (state: GameState): SearchNode => ({
  state,
  parent: null,
  code: '',
  depth: 0,
  score: 0,
})

const nodeInputs = (node: SearchNode): string => {
  const codes: string[] = []
  for (let n: SearchNode | null = node; n?.parent; n = n.parent)
    codes.push(n.code)
  return codes.reverse().join('')
}

type Frontier = {
  push: (node: SearchNode) => void
  pop: () => SearchNode | undefined
  readonly size: number
}

// BFS uses a plain index-advancing queue; greedy uses a binary min-heap
// on (score, insertion order) so equal ranks still come out FIFO.
const createFrontier = (strategy: SolveStrategy): Frontier => {
  if (strategy === 'bfs') {
    const queue: SearchNode[] = []
    let head = 0
    return {
      push: (node) => {
        queue.push(node)
      },
      pop: () => {
        const node = queue[head]
        if (node !== undefined) head += 1
        return node
      },
      get size() {
        return queue.length - head
      },
    }
  }

  type Entry = { node: SearchNode; seq: number }
  const heap: Entry[] = []
  let seq = 0
  const less = (a: Entry, b: Entry): boolean =>
    a.node.score < b.node.score ||
    (a.node.score === b.node.score && a.seq < b.seq)
  const siftUp = (index: number): void => {
    while (index > 0) {
      const parent = (index - 1) >> 1
      const parentEntry = heap[parent]
      const entry = heap[index]
      if (!parentEntry || !entry || !less(entry, parentEntry)) return
      heap[parent] = entry
      heap[index] = parentEntry
      index = parent
    }
  }
  const siftDown = (index: number): void => {
    for (;;) {
      const left = index * 2 + 1
      const right = left + 1
      let smallest = index
      const leftEntry = heap[left]
      const rightEntry = heap[right]
      const smallestEntry = heap[smallest]
      if (leftEntry && smallestEntry && less(leftEntry, smallestEntry))
        smallest = left
      const currentSmallest = heap[smallest]
      if (rightEntry && currentSmallest && less(rightEntry, currentSmallest))
        smallest = right
      if (smallest === index) return
      const tmp = heap[index]
      const swap = heap[smallest]
      if (!tmp || !swap) return
      heap[index] = swap
      heap[smallest] = tmp
      index = smallest
    }
  }
  return {
    push: (node) => {
      heap.push({ node, seq })
      seq += 1
      siftUp(heap.length - 1)
    },
    pop: () => {
      const top = heap[0]
      if (top === undefined) return undefined
      const last = heap.pop()
      if (heap.length > 0 && last) {
        heap[0] = last
        siftDown(0)
      }
      return top.node
    },
    get size() {
      return heap.length
    },
  }
}

// Scores only matter to the ranked strategies — bfs pops FIFO, so asking
// for a heuristic there would burn a grid scan per successor for nothing.
const scoreFor = (
  strategy: SolveStrategy,
  next: GameState,
  depth: number,
): number => {
  if (strategy === 'bfs') return 0
  const h = winDistance(next)
  if (strategy === 'greedy') return h
  if (strategy === 'wastar') return depth + 5 * h
  return depth + h
}

// A win popped from the frontier is already the answer — the recorded
// parent chain rebuilds the input string once, at the end.
const solvedAt = (node: SearchNode, expanded: number): SolveResult => ({
  kind: 'solved',
  inputs: nodeInputs(node),
  depth: node.depth,
  expanded,
  state: node.state,
})

// A board with no `you`, no self-moving props and no wait-sensitive rules
// can only produce no-op steps — expanding it churns five step() calls.
const isStaticBoard = (activity: BoardActivity): boolean =>
  !activity.hasYou && !activity.hasAuto && !activity.hasVirtualRules

// Shared per-node guards for the search drivers: the deadline is sampled
// every 1024 expansions (Date.now() is too hot to call per node). A node
// at the cap is never expanded — its children would sit at maxDepth+1,
// which a `solved` return must never report. Callers still check the
// node's own status first, so a win recorded exactly at maxDepth counts.
const searchGuard = (
  node: SearchNode,
  caps: SolveCaps,
  deadline: number,
  expanded: number,
): SolveResult | 'skip' | undefined => {
  if ((expanded & 1023) === 0 && Date.now() > deadline)
    return { kind: 'cutoff', reason: 'timeout', expanded }
  if (node.depth >= caps.maxDepth) return 'skip'
  return undefined
}

// One node's five-action expansion. The per-strategy differences (goal
// test beyond `win`, transposition key, child score) are parameters; the
// mechanics — stepping each action, dropping unchanged/`lose` results and
// enforcing the visited cap — are shared. Terminal outcomes come back as
// 'solved'/'cutoff'; otherwise the scored children are returned for the
// caller's own frontier.
type Expansion =
  | { kind: 'solved'; inputs: string; state: GameState }
  | { kind: 'cutoff'; reason: 'states' }
  | { kind: 'expanded'; children: SearchNode[] }

const expandActions = (
  node: SearchNode,
  activity: BoardActivity,
  caps: SolveCaps,
  visited: Set<bigint>,
  keyOf: (state: GameState) => bigint,
  isGoal: (state: GameState, key: bigint) => boolean,
  scoreOf: (state: GameState, depth: number) => number,
): Expansion => {
  const prepared = prepareStep(node.state)
  const children: SearchNode[] = []
  for (const action of ACTIONS) {
    if (
      action.direction === null &&
      !activity.hasAuto &&
      !activity.hasVirtualRules
    )
      continue
    const result =
      action.direction === null
        ? step(node.state, null)
        : prepared(action.direction)
    if (!result.changed) continue
    const next = result.state
    const key = keyOf(next)
    // Wins are terminal everywhere — surface them from the push side
    // instead of parking them in the frontier for a later pop.
    if (isGoal(next, key) || next.status === 'win') {
      return {
        kind: 'solved',
        inputs: nodeInputs(node) + action.code,
        state: next,
      }
    }
    // `lose` is not terminal — autonomous rules or a re-formed `you` can
    // recover it on a later turn (the Web reducer keeps accepting input
    // after a loss for the same reason), so dead states stay searchable.
    if (visited.has(key)) continue
    visited.add(key)
    if (visited.size > caps.maxStates)
      return { kind: 'cutoff', reason: 'states' }
    children.push({
      state: next,
      parent: node,
      code: action.code,
      depth: node.depth + 1,
      score: scoreOf(next, node.depth + 1),
    })
  }
  return { kind: 'expanded', children }
}

// Wraps a terminal expansion into the search's SolveResult shape.
const expansionResult = (
  expansion: Expansion & { kind: 'solved' | 'cutoff' },
  depth: number,
  expanded: number,
): SolveResult =>
  expansion.kind === 'solved'
    ? {
        kind: 'solved',
        inputs: expansion.inputs,
        depth,
        expanded,
        state: expansion.state,
      }
    : { kind: 'cutoff', reason: expansion.reason, expanded }

// Beam search keeps the frontier as a single sorted layer instead of a
// queue: everything at depth d is expanded, ranked, and truncated before
// depth d+1 starts.
const solveBeam = (initial: GameState, caps: SolveCaps): SolveResult => {
  const deadline = Date.now() + caps.deadlineMs
  const width = caps.beamWidth ?? 5000
  const visited = new Set<bigint>([stateKey(initial)])
  let layer: SearchNode[] = [rootNode(initial)]
  let expanded = 0

  for (let depth = 0; depth <= caps.maxDepth; depth += 1) {
    if (Date.now() > deadline)
      return { kind: 'cutoff', reason: 'timeout', expanded }
    // The last permitted layer is win-checked but never expanded — its
    // children would exceed maxDepth.
    const atCap = depth >= caps.maxDepth
    const nextLayer: SearchNode[] = []
    for (const node of layer) {
      if (node.state.status === 'win') return solvedAt(node, expanded)
      if (atCap) continue
      expanded += 1
      const activity = boardActivity(node.state)
      if (isStaticBoard(activity)) continue
      const expansion = expandActions(
        node,
        activity,
        caps,
        visited,
        stateKey,
        () => false,
        (next) => winDistance(next),
      )
      if (expansion.kind !== 'expanded')
        return expansionResult(expansion, node.depth + 1, expanded)
      nextLayer.push(...expansion.children)
    }
    if (nextLayer.length === 0)
      return {
        kind: 'cutoff',
        reason: atCap ? 'depth' : 'exhausted',
        expanded,
      }
    nextLayer.sort((a, b) => a.score - b.score)
    layer = nextLayer.slice(0, width)
  }
  return { kind: 'cutoff', reason: 'depth', expanded }
}

export const solveState = (
  initial: GameState,
  caps: SolveCaps,
  strategy: SolveStrategy = 'bfs',
): SolveResult => {
  if (strategy === 'beam') return solveBeam(initial, caps)
  if (strategy === 'macro') return solveMacro(initial, caps)
  const deadline = Date.now() + caps.deadlineMs
  const visited = new Set<bigint>([stateKey(initial)])
  const frontier = createFrontier(strategy)
  frontier.push(rootNode(initial))
  let expanded = 0
  // Whether any node was skipped for sitting at the depth cap — a drained
  // frontier is `exhausted` only when the cap never fired; otherwise the
  // honest outcome is `depth` (deeper states were never explored).
  let depthSkipped = false

  for (;;) {
    const node = frontier.pop()
    if (!node)
      return depthSkipped
        ? { kind: 'cutoff', reason: 'depth', expanded }
        : { kind: 'exhausted', expanded }
    const state = node.state
    // The status check precedes the guard so a win recorded exactly at
    // maxDepth is still reported.
    if (state.status === 'win') return solvedAt(node, expanded)
    const guard = searchGuard(node, caps, deadline, expanded)
    if (guard === 'skip') {
      depthSkipped = true
      continue
    }
    if (guard) return guard
    expanded += 1

    const activity = boardActivity(state)
    if (isStaticBoard(activity)) continue

    const expansion = expandActions(
      node,
      activity,
      caps,
      visited,
      stateKey,
      () => false,
      (next, depth) => scoreFor(strategy, next, depth),
    )
    if (expansion.kind !== 'expanded')
      return expansionResult(expansion, node.depth + 1, expanded)
    for (const child of expansion.children) frontier.push(child)
  }
}

// Waypoint-chasing BFS: expand toward a recorded layout instead of a win.
// Used by the golden re-solver, which turns one depth-300 blind search
// into a chain of shallow ones. `target` is matched by layout only —
// a mid-path `win` is still returned, since it ends the level outright
// and the caller's full replay decides whether the splice holds.
export const solveToLayout = (
  from: GameState,
  target: GameState,
  caps: SolveCaps,
): SolveResult => {
  const goal = layoutKey(target)
  if (layoutKey(from) === goal) {
    return { kind: 'solved', inputs: '', depth: 0, expanded: 0, state: from }
  }
  const deadline = Date.now() + caps.deadlineMs
  const visited = new Set<bigint>([layoutKey(from)])
  const queue: SearchNode[] = [rootNode(from)]
  let head = 0
  let expanded = 0
  let depthSkipped = false

  while (head < queue.length) {
    const node = queue[head]
    head += 1
    if (!node) break
    const state = node.state
    if (state.status === 'win') return solvedAt(node, expanded)
    const guard = searchGuard(node, caps, deadline, expanded)
    if (guard === 'skip') {
      depthSkipped = true
      continue
    }
    if (guard) return guard
    expanded += 1

    const activity = boardActivity(state)
    if (isStaticBoard(activity)) continue

    const expansion = expandActions(
      node,
      activity,
      caps,
      visited,
      layoutKey,
      (_next, key) => key === goal,
      () => 0,
    )
    if (expansion.kind !== 'expanded')
      return expansionResult(expansion, node.depth + 1, expanded)
    queue.push(...expansion.children)
  }
  return depthSkipped
    ? { kind: 'cutoff', reason: 'depth', expanded }
    : { kind: 'exhausted', expanded }
}

// ── Macro search ──────────────────────────────────────────────
// Sokoban-style decision granularity: one node is one *intent* — push
// unit u in direction d, pull it, walk onto a goal/effect cell, or wait.
// Free-space travel between intents is flooded per state, so a 60-cell
// corridor costs one node instead of sixty. Intermediate cells are still
// produced by step(), so nothing here assumes Sokoban movement — the
// flood only decides which positions are worth trying; anything it gets
// wrong is a wasted expansion, never an invalid replay.
const MACRO_DIRS: ReadonlyArray<{ code: string; dx: number; dy: number }> = [
  { code: 'u', dx: 0, dy: -1 },
  { code: 'd', dx: 0, dy: 1 },
  { code: 'l', dx: -1, dy: 0 },
  { code: 'r', dx: 1, dy: 0 },
]

const codeDirection = new Map<string, Direction | null>(
  ACTIONS.map((action) => [action.code, action.direction]),
)

// A unit carrying any of these makes its cell unenterable (wall, hazard,
// or something that takes an interaction step to resolve). `shut` is
// blocked by default — it becomes an endpoint only when a you carries
// `open`, since the pair then annihilates on contact.
const MACRO_BLOCK_PROPS = new Set([
  'stop',
  'push',
  'pull',
  'word',
  'still',
  'weak',
  'swap',
  'defeat',
  'sink',
  'hot',
  'melt',
  'boom',
  'shut',
])

// Free-standing cells worth ending a walk on.
const MACRO_GOAL_PROPS = new Set(['win', 'bonus', 'end', 'done', 'tele'])

// Flag values in the flood grid.
const CELL_FREE = 0
const CELL_BLOCKED = 1
const CELL_ENDPOINT = 2

// One macro = inputs + the state it produces. States are evaluated along
// the flood tree, so a path of length k costs one step() beyond its
// parent's already-computed state rather than k fresh calls per macro.
type MacroMove = {
  inputs: string
  state: GameState
  changed: boolean
}

const macroMoves = (state: GameState, activity: BoardActivity): MacroMove[] => {
  const { width, height } = state
  const cells = width * height
  const flags = new Uint8Array(cells)
  const cellItems: (Item[] | undefined)[] = new Array(cells)
  const youCells: number[] = []
  const pushables: Item[] = []
  const pullables: Item[] = []

  const youHasOpen = state.items.some(
    (item) => isYouLike(item) && item.props.includes('open'),
  )
  // `baba on flag is win`-style rules make bare cells positional goals —
  // the named unit's cell and its orthogonal neighbors are worth standing
  // on even when nothing there wins.
  const conditionNames = new Set<string>()
  for (const rule of state.rules) {
    const cond = rule.condition
    if (cond && 'object' in cond) conditionNames.add(cond.object)
  }

  for (const item of state.items) {
    const cell = item.y * width + item.x
    ;(cellItems[cell] ?? (cellItems[cell] = [])).push(item)
    if (isYouLike(item)) youCells.push(cell)
    if (item.isText || item.props.includes('push')) pushables.push(item)
    else if (item.props.includes('pull')) pullables.push(item)
  }

  // `empty is …` rules apply to unoccupied cells — they can turn voids
  // into walls (`empty is stop`) or goals (`empty is win`). Per-cell:
  // conditional rules only mark the cells where they hold.
  const emptyPropsByCell = resolveEmptyPropsByCell(
    state.rules,
    state.items,
    width,
    height,
  )

  const endpointCells: number[] = []
  const markEndpoint = (cell: number): void => {
    if (flags[cell] === CELL_FREE) {
      flags[cell] = CELL_ENDPOINT
      endpointCells.push(cell)
    }
  }

  for (let cell = 0; cell < cells; cell += 1) {
    const items = cellItems[cell]
    if (!items || items.length === 0) {
      const props = emptyPropsByCell.get(cell)
      if (props) {
        let blocked = false
        for (const prop of props)
          if (MACRO_BLOCK_PROPS.has(prop)) blocked = true
        if (blocked) {
          flags[cell] = CELL_BLOCKED
          continue
        }
        for (const prop of props)
          if (MACRO_GOAL_PROPS.has(prop)) {
            markEndpoint(cell)
            break
          }
      }
      continue
    }
    for (const item of items) {
      if (item.isText) {
        flags[cell] = CELL_BLOCKED
        break
      }
      let blocked = false
      for (const prop of item.props) {
        if (prop === 'shut' && youHasOpen) {
          markEndpoint(cell)
          continue
        }
        if (MACRO_BLOCK_PROPS.has(prop)) {
          blocked = true
          break
        }
        if (MACRO_GOAL_PROPS.has(prop)) markEndpoint(cell)
      }
      if (blocked) {
        flags[cell] = CELL_BLOCKED
        break
      }
      if (conditionNames.has(item.name)) markEndpoint(cell)
    }
  }
  // Neighbors of condition-named units satisfy near/nextto/facedby-style
  // rules — worth standing on too.
  for (const cell of [...endpointCells]) {
    const items = cellItems[cell]
    if (!items?.some((item) => conditionNames.has(item.name))) continue
    const x = cell % width
    const y = (cell / width) | 0
    for (const dir of MACRO_DIRS) {
      const nx = x + dir.dx
      const ny = y + dir.dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      markEndpoint(ny * width + nx)
    }
  }

  // Flood reachable free space from every you. A cell alone does not
  // identify a route's outcome: arrival direction sets the mover's
  // facing, and path parity feeds turn-sensitive rules (often/seldom),
  // so nodes key on (cell, entry dir, parity). One slot per source cell
  // plus 4 dirs × 2 parities = 9 nodes per cell. Endpoints are recorded
  // as reachable but never expanded through.
  const SLOTS = 9
  const nodeId = (cell: number, slot: number): number => cell * SLOTS + slot
  const nodeCell = (node: number): number => (node / SLOTS) | 0
  const nodeParity = (node: number): number =>
    node % SLOTS === 8 ? 0 : (node % SLOTS) & 1
  const parent = new Int32Array(cells * SLOTS).fill(-1)
  const parentDir = new Uint8Array(cells * SLOTS)
  const queue: number[] = []
  for (const cell of youCells) {
    const node = nodeId(cell, 8)
    if (parent[node] === -1) {
      parent[node] = node
      queue.push(node)
    }
  }
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head] as number
    const cell = nodeCell(node)
    const parity = nodeParity(node)
    const x = cell % width
    const y = (cell / width) | 0
    for (let d = 0; d < MACRO_DIRS.length; d += 1) {
      const dir = MACRO_DIRS[d] as { code: string; dx: number; dy: number }
      const nx = x + dir.dx
      const ny = y + dir.dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      const ncell = ny * width + nx
      const child = nodeId(ncell, d * 2 + (parity ^ 1))
      if (flags[ncell] === CELL_BLOCKED || parent[child] !== -1) continue
      parent[child] = node
      parentDir[child] = d
      if (flags[ncell] === CELL_FREE) queue.push(child)
    }
  }
  const visitedNodesAt = (cell: number): number[] => {
    const nodes: number[] = []
    for (let slot = 0; slot < SLOTS; slot += 1) {
      const node = nodeId(cell, slot)
      if (parent[node] !== -1) nodes.push(node)
    }
    return nodes
  }

  // Lazily evaluated "state after walking to node n": each node costs one
  // step() past its parent's state, and shared path prefixes are computed
  // once. `changed` accumulates so a macro whose every step was a no-op
  // is detectable without replaying anything.
  const stateAt: (GameState | undefined)[] = new Array(cells * SLOTS)
  const changedAt = new Uint8Array(cells * SLOTS)
  const computing = new Uint8Array(cells * SLOTS)
  const arrive = (node: number): GameState => {
    const cached = stateAt[node]
    if (cached) return cached
    if (computing[node]) return state
    computing[node] = 1
    const prev = parent[node] as number
    if (prev === -1 || prev === node) {
      stateAt[node] = state
      changedAt[node] = 0
    } else {
      const before = arrive(prev)
      const dir = MACRO_DIRS[parentDir[node] as number] as (typeof MACRO_DIRS)[number]
      const result = step(before, codeDirection.get(dir.code) ?? null)
      // The reducer and replay tooling discard unchanged steps — the
      // recorded inputs would never reproduce `result.state`, so the
      // pre-step board is what later macros must build on.
      stateAt[node] = result.changed ? result.state : before
      changedAt[node] = changedAt[prev] || result.changed ? 1 : 0
    }
    computing[node] = 0
    return stateAt[node] as GameState
  }

  const moves: MacroMove[] = []
  const seen = new Set<string>()
  const add = (inputs: string, end: GameState, changed: boolean): void => {
    if (inputs.length > 0 && !seen.has(inputs)) {
      seen.add(inputs)
      moves.push({ inputs, state: end, changed })
    }
  }

  const pathTo = (node: number): string => {
    let out = ''
    let cur = node
    for (;;) {
      const prev = parent[cur] as number
      if (prev === -1 || prev === cur) break
      out = (MACRO_DIRS[parentDir[cur] as number] as { code: string }).code + out
      cur = prev
    }
    return out
  }

  for (const cell of endpointCells) {
    for (const node of visitedNodesAt(cell)) {
      add(pathTo(node), arrive(node), changedAt[node] === 1)
    }
  }
  // Push: stand on the far side, step toward the unit.
  // Pull: stand one step past the unit, step away — the pullable at the
  // mover's back follows into the vacated cell.
  for (const [units, sign] of [
    [pushables, -1],
    [pullables, 1],
  ] as const) {
    for (const item of units) {
      for (const dir of MACRO_DIRS) {
        const sx = item.x + sign * dir.dx
        const sy = item.y + sign * dir.dy
        if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue
        const stand = sy * width + sx
        for (const node of visitedNodesAt(stand)) {
          const before = arrive(node)
          const pushed = step(before, codeDirection.get(dir.code) ?? null)
          add(
            pathTo(node) + dir.code,
            pushed.state,
            changedAt[node] === 1 || pushed.changed,
          )
        }
      }
    }
  }
  if (activity.hasAuto || activity.hasVirtualRules) {
    const waited = step(state, null)
    add('w', waited.state, waited.changed)
  }
  // Degenerate boards (no reachable anything) still get raw nudges so the
  // search never goes silently dry on exotic rule sets.
  if (moves.length === 0) {
    for (const dir of MACRO_DIRS) {
      const result = step(state, codeDirection.get(dir.code) ?? null)
      add(dir.code, result.state, result.changed)
    }
  }
  return moves
}

const solveMacro = (initial: GameState, caps: SolveCaps): SolveResult => {
  const deadline = Date.now() + caps.deadlineMs
  const visited = new Set<bigint>([stateKey(initial)])
  // Greedy ranking: macro nodes already skip the travel, so ordering by
  // wall-aware win distance chases progress instead of breadth order.
  const frontier = createFrontier('greedy')
  frontier.push(rootNode(initial))
  let expanded = 0
  let depthSkipped = false

  for (;;) {
    const node = frontier.pop()
    if (!node)
      return depthSkipped
        ? { kind: 'cutoff', reason: 'depth', expanded }
        : { kind: 'exhausted', expanded }
    const state = node.state
    if (state.status === 'win') {
      const inputs = nodeInputs(node)
      return { kind: 'solved', inputs, depth: inputs.length, expanded, state }
    }
    const guard = searchGuard(node, caps, deadline, expanded)
    if (guard === 'skip') {
      depthSkipped = true
      continue
    }
    if (guard) return guard
    expanded += 1

    const activity = boardActivity(state)
    if (!activity.hasYou && !activity.hasAuto && !activity.hasVirtualRules)
      continue

    // Distinct macros regularly land on the same board (walks ending at
    // neighboring cells, pushes that leave the layout untouched) — dedupe
    // per expansion so each unique successor is queued and scored once.
    const localKeys = new Set<bigint>()
    for (const macro of macroMoves(state, activity)) {
      if (!macro.changed) continue
      const next = macro.state
      if (next.status === 'win') {
        const solved = nodeInputs(node) + macro.inputs
        return {
          kind: 'solved',
          inputs: solved,
          depth: solved.length,
          expanded,
          state: next,
        }
      }
      const key = stateKey(next)
      if (visited.has(key) || !localKeys.add(key)) continue
      visited.add(key)
      if (visited.size > caps.maxStates) {
        return { kind: 'cutoff', reason: 'states', expanded }
      }
      frontier.push({
        state: next,
        parent: node,
        code: macro.inputs,
        depth: node.depth + 1,
        score: winDistance(next),
      })
    }
  }
}
