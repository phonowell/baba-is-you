import { isYouLike } from './step/shared.js'

import type { Direction, GameState, RuleCondition, RuleKind } from './types.js'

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

export type BoardActivity = { hasYou: boolean; hasAuto: boolean; hasVirtualRules: boolean }

export const boardActivity = (state: GameState): BoardActivity => {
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
