import {
  matchesEmptyCondition,
  resolveEmptyPropsByCell,
  toEmptyMatchContext,
} from '../empty.js'
import { CellIndex, fnvChar, fnvInt, fnvText, keyFor } from '../helpers.js'
import {
  GROUP_NOUNS,
  matchesRuleObjectWord,
  matchesRuleSubject,
  subjectRuleCandidates,
} from '../rule-match.js'
import { ruleDedupeKey } from '../rules.js'

import { moveItemsBatch } from './move-batch.js'
import { buildGrid, hasProp, MOVE_DELTAS, NUDGE_DIRS, reverseDirection } from './shared.js'

import type { RuleRuntime } from '../rule-runtime.js'
import type { Direction, Item, Property, Rule } from '../types.js'

// `chill` picks a deterministic direction per (turn, item) — the official
// `random{-1,1}` pick stands in as a seeded hash so replays stay stable.
const CHILL_DIRS: Direction[] = ['up', 'right', 'down', 'left']

const chillDirection = (turn: number, id: number): Direction => {
  // Same `chill:${turn}:${id}` byte sequence as the original string seed.
  let hash = 2166136261
  hash = fnvText(hash, 'chill:')
  hash = fnvInt(hash, turn)
  hash = fnvChar(hash, 58)
  hash = fnvInt(hash, id)
  return CHILL_DIRS[(hash >>> 0) % 4] ?? 'right'
}

// Official direction numbering (values.lua ndirs): 0=right 1=up 2=left
// 3=down. `x fear y` probes adjacent cells starting behind the unit's
// facing and rotating; the unit flees opposite the first direction that
// holds the most feared targets.
const OFFICIAL_DIRS: Direction[] = ['right', 'up', 'left', 'down']
const OFFICIAL_DIR_INDEX: Record<Direction, number> = {
  right: 0,
  up: 1,
  left: 2,
  down: 3,
}

// Target words for `fear`/`follow` objects resolve through the shared
// object matcher — `text`/`all`/names plus `group*` membership and the
// nameless `level` icon, so `follow group` can chase member units.
// `empty` never matches a unit (cells handle it separately in fear).
const matchesVerbTarget = (
  item: Item,
  word: string,
  negated: boolean,
  groupMembers: RuleRuntime['context']['groupMembers'],
): boolean => {
  const match = matchesRuleObjectWord(item, word, groupMembers)
  return negated ? !match : match
}

const followDirectionForWords = (
  x: number,
  y: number,
  selfId: number,
  items: Item[],
  words: Array<{ word: string; negated: boolean }>,
  groupMembers: RuleRuntime['context']['groupMembers'],
): Direction | null => {
  if (!words.length) return null

  let best: { dist: number; dx: number; dy: number } | null = null
  for (const candidate of items) {
    if (candidate.id === selfId) continue
    if (
      !words.some((w) =>
        matchesVerbTarget(candidate, w.word, w.negated, groupMembers),
      )
    )
      continue
    const dx = candidate.x - x
    const dy = candidate.y - y
    const dist = Math.abs(dx) + Math.abs(dy)
    if (dist === 0) continue
    if (!best || dist < best.dist) best = { dist, dx, dy }
  }
  if (!best) return null

  // Official picks the axis with the larger remaining distance (vertical
  // wins ties) and moves along its sign.
  const vertical = Math.abs(best.dy) >= Math.abs(best.dx)
  if (vertical && best.dy !== 0) return best.dy > 0 ? 'down' : 'up'
  if (best.dx !== 0) return best.dx > 0 ? 'right' : 'left'
  return best.dy > 0 ? 'down' : 'up'
}

// Official `x follow y` is aim-only: `moveblock` calls `updatedir` and the
// unit never moves under follow alone — movement still needs `move`,
// `auto` & co., which then travel in the freshly aimed direction.
// Target pick: nearest unit (vertical axis wins ties); an adjacent target
// outranks distance — the previously locked target (`item.followed`)
// keeps it, else facing > left-turn > right-turn > last found, and the
// pick becomes the new lock. With no target the lock clears and the unit
// keeps its facing.
// Matched aim-rule objects with their negation — follow/fear both start
// from the same candidate set.
const aimWords = (
  item: Item,
  rules: Rule[],
  context: RuleRuntime['context'],
): { word: string; negated: boolean }[] =>
  subjectRuleCandidates(rules, item)
    .filter((rule) => matchesRuleSubject(item, rule, context))
    .map((rule) => ({
      word: rule.object,
      negated: rule.objectNegated === true,
    }))

const followAim = (
  item: Item,
  items: Item[],
  rules: Rule[],
  context: RuleRuntime['context'],
): { dir: Direction; followed: number } | null => {
  const words = aimWords(item, rules, context)
  if (!words.length) return null

  const facing = OFFICIAL_DIR_INDEX[item.dir ?? 'right'] ?? 0
  const offsets = [0, 1, 3].map(
    (turn) => MOVE_DELTAS[OFFICIAL_DIRS[(facing + turn) % 4]!]!,
  )

  let nearest: { dist: number; dir: Direction } | null = null
  let lockedDir: Direction | null = null
  let adjacentFacing: { id: number; dir: Direction } | null = null
  let adjacentTurn: { id: number; dir: Direction } | null = null
  let adjacentAny: { id: number; dir: Direction } | null = null

  for (const candidate of items) {
    if (candidate.id === item.id) continue
    if (
      !words.some((w) =>
        matchesVerbTarget(candidate, w.word, w.negated, context.groupMembers),
      )
    )
      continue
    const dx = candidate.x - item.x
    const dy = candidate.y - item.y
    const dist = Math.abs(dx) + Math.abs(dy)
    if (dist === 0) continue
    const dir: Direction =
      Math.abs(dx) <= Math.abs(dy)
        ? dy >= 0
          ? 'down'
          : 'up'
        : dx > 0
          ? 'right'
          : 'left'
    if (!nearest || dist <= nearest.dist) nearest = { dist, dir }
    if (dist === 1) {
      if (item.followed === candidate.id) {
        lockedDir = dir
        break
      }
      const entry = { id: candidate.id, dir }
      adjacentAny = entry
      if (
        item.x + offsets[0]![0] === candidate.x &&
        item.y + offsets[0]![1] === candidate.y
      )
        adjacentFacing = entry
      else if (
        !adjacentFacing &&
        item.x + offsets[1]![0] === candidate.x &&
        item.y + offsets[1]![1] === candidate.y
      )
        adjacentTurn = entry
      else if (
        !adjacentFacing &&
        !adjacentTurn &&
        item.x + offsets[2]![0] === candidate.x &&
        item.y + offsets[2]![1] === candidate.y
      )
        adjacentTurn = entry
    }
  }

  if (lockedDir) return { dir: lockedDir, followed: item.followed ?? -1 }
  const pick = adjacentFacing ?? adjacentTurn ?? adjacentAny
  if (pick) return { dir: pick.dir, followed: pick.id }
  return nearest ? { dir: nearest.dir, followed: -1 } : null
}

// Official `findfears` (tools.lua): each adjacent cell is scored by how
// many feared WORDS are present there (not unit count — `diramount`
// increments once per matching target word), scanning directions starting
// opposite the facing. Only maximum-scoring directions stay feared; a
// single one flees straight opposite, ties pick the first unobstructed,
// unfearful candidate rotating [facing, left, right, behind]. The unit
// then moves `amount = maxfear` cells — multiple feared words means a
// multi-cell flee.
const fearDirection = (
  item: Item,
  items: Item[],
  rules: Rule[],
  context: RuleRuntime['context'],
  width: number,
  height: number,
): { dir: Direction; amount: number } | null => {
  const words = aimWords(item, rules, context)
  if (!words.length) return null

  const cellItems = new CellIndex<Item>(width * height)
  for (const candidate of items) {
    if (candidate.id === item.id) continue
    const key = keyFor(candidate.x, candidate.y, width)
    const list = cellItems.at(key) ?? []
    list.push(candidate)
    cellItems.set(key, list)
  }

  const facing = OFFICIAL_DIR_INDEX[item.dir ?? 'right'] ?? 0
  const feardirs = new Array<number>(4).fill(0)
  let maxfear = 0
  let lastFound = -1
  for (let j = 0; j < 4; j += 1) {
    const dirIndex = (facing + 2 + j) % 4
    const direction = OFFICIAL_DIRS[dirIndex]
    if (!direction) continue
    const [dx, dy] = MOVE_DELTAS[direction]
    const cx = item.x + dx
    const cy = item.y + dy
    // Out-of-bounds cells are neither units nor `empty` pseudo-units —
    // and the linear key would silently wrap to another row's cell.
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue
    const cell = cellItems.at(keyFor(cx, cy, width)) ?? []
    let diramount = 0
    for (const w of words) {
      if (w.word === 'empty' && !w.negated) {
        if (!cell.length) diramount += 1
        continue
      }
      if (
        cell.some((c) =>
          matchesVerbTarget(c, w.word, w.negated, context.groupMembers),
        )
      )
        diramount += 1
    }
    if (diramount > 0) {
      feardirs[dirIndex] = diramount
      if (diramount > maxfear) maxfear = diramount
      lastFound = dirIndex
    }
  }
  if (!maxfear || lastFound < 0) return null

  let totalfeardirs = 0
  for (let i = 0; i < 4; i += 1) {
    if (feardirs[i]! >= maxfear) totalfeardirs += 1
    else feardirs[i] = 0
  }

  // Single maximum: flee opposite the last feared direction in scan order
  // (the official loop overwrites resultdir on every found direction).
  if (totalfeardirs === 1) {
    const flee = OFFICIAL_DIRS[(lastFound + 2) % 4]
    return flee ? { dir: flee, amount: maxfear } : null
  }

  // Ties: rotate through [facing, left, right, behind] — the official
  // candidate order produced by the successive ±1/±2 rotations. A
  // candidate is skipped when it still holds fear (`feardirs == 1` is a
  // literal comparison upstream — with maxfear > 1 tied cells never
  // disqualify a direction) or when the cell blocks entry.
  const obstructed = (dirIndex: number): boolean => {
    const direction = OFFICIAL_DIRS[dirIndex]
    if (!direction) return true
    const [dx, dy] = MOVE_DELTAS[direction]
    const cx = item.x + dx
    const cy = item.y + dy
    if (cx < 0 || cx >= width || cy < 0 || cy >= height) return true
    const cell = cellItems.at(keyFor(cx, cy, width)) ?? []
    return cell.some(
      (c) => hasProp(c, 'stop') || hasProp(c, 'still'),
    )
  }

  let resultdir = facing
  for (let tests = 0; tests < 4; tests += 1) {
    const problems = feardirs[resultdir] === 1 || obstructed(resultdir)
    if (!problems) {
      const flee = OFFICIAL_DIRS[resultdir]
      return flee ? { dir: flee, amount: maxfear } : null
    }
    if (tests === 0) resultdir = (resultdir + 3) % 4
    else if (tests === 1) resultdir = (resultdir + 2) % 4
    else if (tests === 2) resultdir = (resultdir + 1) % 4
    else if (tests === 3) resultdir = (resultdir + 2) % 4
  }
  return null
}

export const applyMoveAdjective = (
  items: Item[],
  runtime: RuleRuntime,
): { items: Item[]; moved: boolean } => {
  const { context } = runtime

  // `follow` only re-aims units (official `updatedir` in moveblock) — it
  // runs before the movers are collected so `follow`+`move`/`auto` units
  // travel in the aimed direction this same turn. An applied aim counts
  // as a real change: `dir`/`followed` are state fields, and reporting
  // `changed` false would drop them at the stage boundary.
  let aimed = false
  if (runtime.buckets.follow.length) {
    const candidates = items
      .filter((item) => !hasProp(item, 'sleep') && !hasProp(item, 'broken'))
      .sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id)
    const aims = new Map<number, { dir: Direction; followed: number }>()
    for (const item of candidates) {
      const aim = followAim(item, items, runtime.buckets.follow, context)
      if (aim) aims.set(item.id, aim)
    }
    if (aims.size) {
      items = items.map((item) => {
        const aim = aims.get(item.id)
        if (!aim) return item
        const followed = aim.followed >= 0 ? aim.followed : undefined
        if (item.dir === aim.dir && item.followed === followed) return item
        aimed = true
        const next = { ...item, dir: aim.dir }
        if (followed === undefined) delete next.followed
        else next.followed = followed
        return next
      })
    }
  }

  // Movers are collected row-major (y,x) like the predecessor's cell
  // iteration: resolution order decides which direction a contested pushed
  // item is pushed in. `auto`/`chill`/`nudge*` move unprompted like
  // `move`; `broken`/`sleep`/`still` units never move under their own
  // power (official `cantmove` in `add_moving_units`). `reverse` flips
  // every self-move direction (official `reversecheck`). `isMove` marks
  // the move/chill reasons — only they bounce off obstacles; `auto`,
  // `nudge*` and `fear` just stop (and die if `weak`).
  const turn = runtime.context.turn ?? 0
  // Official take order (movement.lua): `move`/`auto`/`chill` resolve in
  // take 2 in that group order, then each `nudge<dir>` is its own take —
  // and within a rule group units queue in creation (unitid) order via
  // `findall`, NOT row-major. A unit listed by several groups joins the
  // earliest take (`been_seen` dedup), and takes 2-6 each drain the
  // movelist separately before the next group starts.
  const TAKE_INDEX: Record<string, number> = {
    nudgeright: 3,
    nudgeup: 4,
    nudgeleft: 5,
    nudgedown: 6,
  }
  // `props` are alphabetically sorted by resolve, so a multi-nudge unit
  // must pick its direction by official take order, not prop order.
  const NUDGE_TAKE_ORDER = Object.keys(NUDGE_DIRS) as Property[]
  const nudgePropOf = (item: Item): string | undefined =>
    NUDGE_TAKE_ORDER.find((prop) => hasProp(item, prop))
  const takeIndexOf = (item: Item): number => {
    if (hasProp(item, 'move')) return 0
    if (hasProp(item, 'auto')) return 1
    if (hasProp(item, 'chill')) return 2
    const nudge = nudgePropOf(item)
    return nudge ? TAKE_INDEX[nudge]! : 0
  }
  // Official `moves`: `add_moving_units` dedups a unit into ONE mover
  // entry via `been_seen`, but every additional active rule instance that
  // lists it bumps `moves` — two identical `wall is move` formations make
  // each wall queue two moves per turn. `ruleCounts` holds the per-rule
  // instance multiplicity that feature dedup would otherwise erase.
  const SELF_MOVE_PROPS = new Set([
    'move',
    'auto',
    'chill',
    'nudgeright',
    'nudgeup',
    'nudgeleft',
    'nudgedown',
  ])
  // Same subject partition as `applyProperties`/`createRuleBuckets`,
  // pre-filtered to self-move objects: concrete subjects by name, `text`
  // subject for text entities, wildcard for negated/`all`/`group*`.
  const moveByName = new Map<string, Rule[]>()
  const moveText: Rule[] = []
  const moveWildcard: Rule[] = []
  for (const rule of runtime.buckets.isProperty) {
    if (rule.objectNegated || !SELF_MOVE_PROPS.has(rule.object)) continue
    if (
      rule.subjectNegated === true ||
      rule.subject === 'all' ||
      GROUP_NOUNS.has(rule.subject)
    )
      moveWildcard.push(rule)
    else if (rule.subject === 'text') moveText.push(rule)
    else {
      const list = moveByName.get(rule.subject) ?? []
      list.push(rule)
      moveByName.set(rule.subject, list)
    }
  }
  const movesOf = (item: Item): number => {
    let count = 0
    const tally = (rules: readonly Rule[]): void => {
      for (const rule of rules)
        if (matchesRuleSubject(item, rule, context))
          count += runtime.ruleCounts.get(ruleDedupeKey(rule)) ?? 1
    }
    tally(item.isText ? moveText : (moveByName.get(item.name) ?? []))
    // Wildcard subjects (all/group*/negated) can never match text.
    if (!item.isText) tally(moveWildcard)
    return Math.max(count, 1)
  }
  const selfMovers = items
    .filter(
      (item) =>
        (hasProp(item, 'move') ||
          hasProp(item, 'auto') ||
          hasProp(item, 'chill') ||
          item.props.some((prop) => prop in NUDGE_DIRS)) &&
        !hasProp(item, 'sleep') &&
        !hasProp(item, 'broken') &&
        !hasProp(item, 'still'),
    )
    .sort((a, b) => takeIndexOf(a) - takeIndexOf(b) || a.id - b.id)
    .map((item) => {
      const takeIndex = takeIndexOf(item)
      const nudge = nudgePropOf(item)
      const isMove = hasProp(item, 'move') || hasProp(item, 'chill')
      // Take-2 movers move in their facing dir (chill gets a fresh random
      // facing each turn); nudge movers ignore facing for their fixed dir.
      const dir =
        takeIndex <= 2
          ? hasProp(item, 'chill')
            ? chillDirection(turn, item.id)
            : (item.dir ?? 'right')
          : (NUDGE_DIRS[nudge ?? 'nudgeright'] ?? 'right')
      return {
        id: item.id,
        dir: hasProp(item, 'reverse') ? reverseDirection(dir) : dir,
        isMove,
        moves: movesOf(item),
        take: takeIndex,
      }
    })

  const verbMovers: Array<{
    id: number
    dir: Direction
    isMove: boolean
    moves: number
  }> = []
  if (runtime.buckets.fear.length) {
    const candidates = items
      .filter((item) => !hasProp(item, 'sleep') && !hasProp(item, 'broken'))
      .sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id)
    const fearDirs = new Map<number, Direction>()
    for (const item of candidates) {
      const fear = fearDirection(
        item,
        items,
        runtime.buckets.fear,
        context,
        runtime.width,
        runtime.height,
      )
      if (!fear) continue
      const dir = hasProp(item, 'reverse')
        ? reverseDirection(fear.dir)
        : fear.dir
      if (hasProp(item, 'still')) {
        // Officially a still unit can't move but still turns to face the
        // flee direction (`cantmove` → `updatedir` without a queue entry).
        fearDirs.set(item.id, dir)
        continue
      }
      verbMovers.push({ id: item.id, dir, isMove: false, moves: fear.amount })
    }
    if (fearDirs.size) {
      items = items.map((item) => {
        const dir = fearDirs.get(item.id)
        if (!dir || item.dir === dir) return item
        aimed = true
        return { ...item, dir }
      })
    }
  }

  // Each official take drains the movelist separately — take 2
  // (move/auto/chill), then each nudge direction, then fear — so later
  // groups must collide against earlier groups' committed positions, not
  // the pre-pass board. Empty-push entries drain last.
  const selfMoverIds = new Set(selfMovers.map((mover) => mover.id))
  // A unit with both self-movement and `fear` keeps both behaviors: the
  // self-move runs in its take below, and the fear move runs in the
  // extra-steps loop (batch arrows dedupe by id, so it can't share the
  // same drain).
  const fearOnlyMovers = verbMovers.filter(
    (mover) => !selfMoverIds.has(mover.id),
  )
  const moverGroups: Array<
    Array<{ id: number; dir: Direction; isMove: boolean; moves: number }>
  > = []
  const takeTwo = selfMovers.filter((mover) => mover.take <= 2)
  if (takeTwo.length) moverGroups.push(takeTwo)
  for (const take of [3, 4, 5, 6]) {
    const group = selfMovers.filter((mover) => mover.take === take)
    if (group.length) moverGroups.push(group)
  }
  if (fearOnlyMovers.length) moverGroups.push(fearOnlyMovers)
  const emptyPushed: Array<{
    id: number
    dir: Direction
    isMove: boolean
    moves: number
  }> = []

  // `empty is move`/`auto`: empty pseudo-units (official unitid 2) move
  // in the direction their `empty is <dir>` rules set (`emptydir`) and
  // push whatever stands in the target cell — or swap under
  // `empty is swap`. `empty is reverse` flips the direction.
  const emptyPropsByCell = resolveEmptyPropsByCell(
    runtime.rules,
    items,
    runtime.width,
    runtime.height,
    runtime.context,
  )
  const emptySwaps: Array<{ id: number; x: number; y: number }> = []
  // Per-cell like the official unitid 2: `still`/`sleep`/`reverse` and
  // the move/auto prop itself only apply where their conditions hold.
  const emptyMovesCell = (props: ReadonlySet<string>): boolean =>
    (props.has('move') || props.has('auto')) &&
    !props.has('still') &&
    !props.has('sleep')
  const emptyMoves = Array.from(emptyPropsByCell.values()).some(
    emptyMovesCell,
  )
  if (emptyMoves) {
    // Facing comes from the cell's own prop set — a conditional
    // `empty near rock is right` lands in `emptyPropsByCell` only where
    // its condition holds, so per-cell reads steer each pseudo-unit
    // individually. Last in official dir order wins, like the last
    // matching rule did.
    const dirFromProps = (props: ReadonlySet<string>): Direction | undefined => {
      let dir: Direction | undefined
      for (const word of OFFICIAL_DIRS)
        if (props.has(word)) dir = word
      return dir
    }
    // `empty follow x` steers each empty cell toward the nearest target —
    // it overrides the direction prop like the official `emptydir`.
    // Conditional follow rules evaluate per cell through the shared
    // empty-condition matcher.
    const emptyFollowRules = runtime.buckets.follow.filter(
      (rule) => rule.subject === 'empty' && !rule.subjectNegated,
    )
    const emptyMatchContext = emptyFollowRules.some(
      (rule) => rule.condition !== undefined,
    )
      ? toEmptyMatchContext(runtime.context, runtime.width, runtime.height)
      : undefined
    const dirAt = (
      x: number,
      y: number,
      props: ReadonlySet<string>,
    ): Direction | undefined => {
      if (emptyFollowRules.length) {
        const active = emptyMatchContext
          ? emptyFollowRules.filter((rule) =>
              matchesEmptyCondition(emptyMatchContext, x, y, rule.condition),
            )
          : emptyFollowRules
        const followed = followDirectionForWords(
          x,
          y,
          -1,
          items,
          active.map((rule) => ({
            word: rule.object,
            negated: rule.objectNegated === true,
          })),
          runtime.context.groupMembers,
        )
        if (followed) return followed
      }
      return dirFromProps(props)
    }
    const grid = buildGrid(items, runtime.width, runtime.height)
    const queued = new Set<number>([
      ...selfMoverIds,
      ...verbMovers.map((mover) => mover.id),
    ])
    for (const [key, props] of emptyPropsByCell) {
      if (!emptyMovesCell(props)) continue
      const x = key % runtime.width
      const y = (key - x) / runtime.width
      const cellDir = dirAt(x, y, props)
      if (!cellDir) continue
      const dir = props.has('reverse')
        ? reverseDirection(cellDir)
        : cellDir
      const [dx, dy] = MOVE_DELTAS[dir]
      const tx = x + dx
      const ty = y + dy
      if (
        tx < 0 ||
        tx >= runtime.width ||
        ty < 0 ||
        ty >= runtime.height
      )
        continue
      const targets = grid.at(keyFor(tx, ty, runtime.width))
      if (!targets?.length) continue
      for (const target of targets) {
        if (props.has('swap')) {
          if (!hasProp(target, 'still'))
            emptySwaps.push({ id: target.id, x, y })
        } else if (
          hasProp(target, 'push') &&
          !hasProp(target, 'still') &&
          !hasProp(target, 'phantom') &&
          !queued.has(target.id)
        ) {
          emptyPushed.push({ id: target.id, dir, isMove: false, moves: 1 })
          queued.add(target.id)
        }
      }
    }
  }

  if (emptyPushed.length) moverGroups.push(emptyPushed)
  if (!moverGroups.length && !emptySwaps.length)
    return { items, moved: aimed }

  // Drain each take group in order — each `moveItemsBatch` commits its
  // moves before the next group's collision pass runs.
  let movedItems = items
  let anyMoved = false
  const escalated = new Set<number>()
  for (const group of moverGroups) {
    const drained = moveItemsBatch(movedItems, runtime, group)
    movedItems = drained.items
    anyMoved ||= drained.moved
    for (const id of drained.escalated) escalated.add(id)
  }

  // Official `still_moving`: movers with queued moves left re-enter the
  // next take's drain — each extra move is a fresh collision pass that
  // re-reads the unit's current facing (`update` rewrote it during the
  // previous move). A mover that failed to move drops out instead of
  // re-queueing (its `solved` flag stays false). Movers escalated past
  // state 0 re-enter at state 10: pushes still resolve but the move/
  // chill flip-retry is skipped — a blocked extra move just stops.
  let stillItems = movedItems
  let stillMoved = false
  let pending: Array<{
    id: number
    dir: Direction
    isMove: boolean
    moves: number
  }> = selfMovers.filter((mover) => mover.moves > 1)
  while (pending.length) {
    const before = new Map(stillItems.map((item) => [item.id, item]))
    const round = pending.flatMap((mover) => {
      const item = before.get(mover.id)
      if (!item) return []
      return [
        {
          id: mover.id,
          dir: item.dir ?? mover.dir,
          isMove: mover.isMove && !escalated.has(mover.id),
          moves: mover.moves - 1,
        },
      ]
    })
    if (!round.length) break
    const extra = moveItemsBatch(stillItems, runtime, round)
    stillItems = extra.items
    stillMoved ||= extra.moved
    for (const id of extra.escalated) escalated.add(id)
    const after = new Map(stillItems.map((item) => [item.id, item]))
    pending = round.flatMap((mover) => {
      const prev = before.get(mover.id)
      const item = after.get(mover.id)
      if (!prev || !item || (item.x === prev.x && item.y === prev.y))
        return []
      return mover.moves > 1 ? [{ ...mover, moves: mover.moves - 1 }] : []
    })
  }

  // Fear movers carry `moves = maxfear`: the official take loop moves the
  // unit that many cells, each a full collision resolution — replay the
  // extra steps as fresh one-mover batches against the moved board.
  // Dual move+fear units were withheld from the fear drain group above,
  // so their whole flee sequence runs here after the self-move.
  let fearItems = stillItems
  let fearMoved = stillMoved
  for (const mover of verbMovers) {
    const start = selfMoverIds.has(mover.id) ? 0 : 1
    for (let stepIndex = start; stepIndex < mover.moves; stepIndex += 1) {
      const extra = moveItemsBatch(fearItems, runtime, [
        { id: mover.id, dir: mover.dir, isMove: false },
      ])
      fearItems = extra.items
      fearMoved = fearMoved || extra.moved
    }
  }

  if (!emptySwaps.length)
    return { items: fearItems, moved: anyMoved || fearMoved || aimed }

  // The swap targets are written onto fresh clones — `byId` must index
  // the clones, not the source board, or the swap lands nowhere.
  const byId = new Map<number, Item>()
  const next = fearItems.map((item) => {
    const clone = { ...item }
    byId.set(item.id, clone)
    return clone
  })
  let swapped = false
  for (const swap of emptySwaps) {
    const item = byId.get(swap.id)
    if (!item || (item.x === swap.x && item.y === swap.y)) continue
    item.x = swap.x
    item.y = swap.y
    swapped = true
  }
  return {
    items: swapped ? next : fearItems,
    moved: anyMoved || fearMoved || swapped || aimed,
  }
}
