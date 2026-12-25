import { resolveEmptyPropsByCell } from './empty.js'
import {
  createFrontier,
  nodeInputs,
  rootNode,
  scoreFor,
  winDistance,
} from './solve-frontier.js'
import { boardActivity, layoutKey, stateKey } from './solve-state.js'
import { prepareStep, step } from './step.js'
import { isYouLike } from './step/shared.js'

import type { SearchNode, SolveStrategy } from './solve-frontier.js'
import type { BoardActivity } from './solve-state.js'
import type { Direction, GameState, Item } from './types.js'

export type { SolveStrategy }
export { layoutKey, stateKey }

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
