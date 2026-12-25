import { keyFor } from '../helpers.js'
import { GROUP_NOUNS, matchesRuleSubject } from '../rule-match.js'
import { ruleDedupeKey } from '../rules.js'

import { moveItemsBatch } from './move-batch.js'
import { isLockedFor } from './move-core.js'
import { fallStepInPlace, openFallBoard } from './move-single.js'
import {
  buildGrid,
  hasLatchedFloat,
  hasProp,
  isLevelConditionPositionFree,
  resolveLevelProps,
  resolveLevelPropsGlobal,
  reverseDirection,
  splitByFloatLayer,
} from './shared.js'

import type { RuleRuntime } from '../rule-runtime.js'
import type { Direction, Item, Rule } from '../types.js'

export { applyMoveAdjective } from './phases-autonomous.js'

// `fall` slides downward; `fallup`/`fallleft`/`fallright` are the
// directional variants the official prop set adds. The official
// `fallblock` resolves each cell of a fall through the regular move
// `check`, but lands on ANY nonzero obstacle verdict — pushable,
// pullable and swap units are ground, not pushed — and only passes
// through soft objects plus consumed specials (lock/eat/same-layer
// `weak`, which die mid-fall).
//
// Check entries are grouped by direction in the official list order
// (down, right, up, left); a unit's `reverse` remaps each direction and
// opposite-direction instances cancel pairwise (fd↔fu, fr↔fl). A unit
// listed under several directions falls in every one during the first
// pass — `objectdata.fallen` is only written when `fallblock` returns —
// while later passes restrict it to its first listed direction.
const FALL_PROPS: Record<string, Direction> = {
  fall: 'down',
  fallright: 'right',
  fallup: 'up',
  fallleft: 'left',
}
const FALL_GROUP_ORDER: Direction[] = ['down', 'right', 'up', 'left']

const MAX_FALL_PASSES = 64

export const applyFall = (
  items: Item[],
  runtime: RuleRuntime,
): { items: Item[]; moved: boolean } => {
  // Per-unit direction counts — props are deduped, so this stays at
  // prop granularity (two same-prop rules can't double-count, unlike the
  // official per-rule-instance list).
  const counts = new Map<number, Map<Direction, number>>()
  for (const item of items) {
    if (hasProp(item, 'sleep') || hasProp(item, 'broken')) continue
    const dirs = new Map<Direction, number>()
    const reversed = hasProp(item, 'reverse')
    for (const prop of item.props) {
      const dir = FALL_PROPS[prop]
      if (dir === undefined) continue
      const remapped = reversed ? reverseDirection(dir) : dir
      dirs.set(remapped, (dirs.get(remapped) ?? 0) + 1)
    }
    for (const [a, b] of [
      ['down', 'up'],
      ['left', 'right'],
    ] as const) {
      const cancel = Math.min(dirs.get(a) ?? 0, dirs.get(b) ?? 0)
      if (cancel > 0) {
        dirs.set(a, (dirs.get(a) ?? 0) - cancel)
        dirs.set(b, (dirs.get(b) ?? 0) - cancel)
      }
    }
    if ([...dirs.values()].some((count) => count > 0))
      counts.set(item.id, dirs)
  }
  if (counts.size === 0) return { items, moved: false }

  // Official check-list order: the whole `fall` group first, then
  // fallright, fallup, fallleft — each direction listed once per
  // surviving count.
  const checks: Array<{ id: number; dir: Direction }> = []
  for (const dir of FALL_GROUP_ORDER)
    for (const [id, dirs] of counts)
      for (let i = 0; i < (dirs.get(dir) ?? 0); i += 1)
        checks.push({ id, dir })

  const fallen = new Map<number, Direction>()
  // One cloned work board + one movement context serve every fall step
  // — the engine keeps sets/grid coherent between steps, so context
  // setup (~20x per step on dense fall levels) amortizes to once.
  const work = items.map((item) => ({ ...item }))
  const board = openFallBoard(work, runtime)
  let moved = false

  for (let pass = 0; pass < MAX_FALL_PASSES; pass += 1) {
    let passMoved = false
    for (const { id, dir } of checks) {
      if (pass === 0) {
        // `fallen` latches the first listed direction — recorded whether
        // or not the unit actually moves there.
        if (!fallen.has(id)) fallen.set(id, dir)
      } else if (fallen.get(id) !== dir) {
        continue
      }

      // Each entry falls its unit to ground before the next entry runs.
      // The unit's position is re-read once per entry — other entries'
      // pushes may move it — then chained through this entry's own
      // steps, which are the only writes inside the descent loop.
      let pos = board.sets.byId.get(id)
      for (;;) {
        if (!pos) break
        const { x, y } = pos
        const changed = fallStepInPlace(board, work, dir, runtime, pos)
        pos = board.sets.byId.get(id)
        if (!pos || pos.x !== x || pos.y !== y) {
          moved = true
          passMoved = true
          if (!pos) break
          continue
        }
        // The unit stayed put — keep any side effects (dir aim, removals)
        // but the descent is over.
        if (changed) {
          moved = true
          passMoved = true
        }
        break
      }
    }
    if (!passMoved) break
  }

  return { items: moved ? work : items, moved }
}

// `x is back` restores the entity's pre-step position — the official
// undo-buffer restore (`back_init` rewind) approximated per turn. It is a
// state restore, so it ignores blockers entirely.
export const applyBack = (
  items: Item[],
  width: number,
  height: number,
): { items: Item[]; moved: boolean } => {
  let moved = false
  const next = items.map((item) => {
    if (!hasProp(item, 'back')) return item
    const { prevX, prevY } = item
    if (prevX === undefined || prevY === undefined) return item
    if (prevX === item.x && prevY === item.y) return item
    if (prevX < 0 || prevY < 0 || prevX >= width || prevY >= height)
      return item
    moved = true
    // Official marks back-restored units as tele-exhausted
    // (`objectdata[id].tele = 1` on the "update" restore path).
    return { ...item, x: prevX, y: prevY, teleported: true }
  })
  return moved ? { items: next, moved } : { items, moved: false }
}

export const applyShift = (
  items: Item[],
  runtime: RuleRuntime,
  levelDir?: Direction,
): { items: Item[]; moved: boolean } => {
  const { width, height } = runtime
  // `level is shift` shoves every unit along the room's facing
  // (official: all units take a `mapdir` step each turn). One global
  // resolve covers both the shift probe and the float-layer read —
  // the border sweep is only needed when the room can shift at all.
  const levelProps =
    levelDir !== undefined
      ? resolveLevelPropsGlobal(
          runtime.buckets.level,
          runtime.context,
          width,
          height,
        )
      : undefined
  const levelShift = levelProps?.has('shift') ?? false
  // The rider sweep is gated by `floating_level(unit)` (movement.lua:433):
  // only units on the level's float layer ride — the unit side reads the
  // latched `values[FLOAT]`, the level side stays a fresh rule read.
  const levelFloat = levelShift && (levelProps?.has('float') ?? false)
  if (!levelShift && !items.some((item) => hasProp(item, 'shift')))
    return { items, moved: false }

  const shiftedItems = items.map((item) => ({ ...item }))
  const byCell = buildGrid(shiftedItems, width, height)
  const byId = new Map<number, Item>()
  for (const item of shiftedItems) byId.set(item.id, item)

  const movers: Array<{
    id: number
    dir: Direction
    isMove: boolean
    isShift?: boolean
  }> = []
  let facingChanged = false

  // Official take-8 iterates the `is shift` units themselves (belt id
  // order, via findallfeature→findall over unitlists): each belt queues
  // every unit sharing its cell and float layer, so a rider on a lower-id
  // belt moves before one on a higher-id belt. A unit standing on several
  // belts gains one queued move per belt (official `been_seen` bumps
  // `moves`). `updatedir` at state 0 turns the rider to the belt's facing
  // even when the shift itself is blocked.
  //
  // `findallfeature` walks the feature list once per rule instance, so a
  // belt qualifies once per matching rule — `belt is shift and shift` or
  // a duplicated formation conveys its riders twice per turn. Subjects
  // that `findall` can't enumerate (`all`, `empty`, `level`, negated)
  // never produce belts even though they grant the prop.
  const shiftRules = runtime.rules.filter(
    (rule) =>
      rule.kind === 'is-property' &&
      !rule.objectNegated &&
      !rule.subjectNegated &&
      rule.object === 'shift' &&
      rule.subject !== 'all' &&
      rule.subject !== 'empty' &&
      rule.subject !== 'level',
  )
  // Subject-indexed so a belt only evaluates rules that can name it:
  // concrete subjects by name, plus the `group*`/`text` special cases.
  const shiftByName = new Map<string, Rule[]>()
  const shiftGroupRules: Rule[] = []
  const shiftTextRules: Rule[] = []
  for (const rule of shiftRules) {
    if (GROUP_NOUNS.has(rule.subject)) shiftGroupRules.push(rule)
    else if (rule.subject === 'text') shiftTextRules.push(rule)
    else {
      const list = shiftByName.get(rule.subject) ?? []
      list.push(rule)
      shiftByName.set(rule.subject, list)
    }
  }
  const beltShiftCount = (item: Item): number => {
    let count = 0
    const tally = (rules: readonly Rule[]): void => {
      for (const rule of rules)
        if (matchesRuleSubject(item, rule, runtime.context))
          count += runtime.ruleCounts.get(ruleDedupeKey(rule)) ?? 1
    }
    tally(shiftByName.get(item.name) ?? [])
    tally(item.isText ? shiftTextRules : shiftGroupRules)
    return count
  }
  // Rider queue gate is `isstill_or_locked` → `cantmove`: `still`,
  // `locked<beltdir>` and level-hold cancel the queue; `sleep` does NOT
  // (belts convey sleepers — verified against the oracle).
  const levelHeldIds = new Set<number>()
  if (
    runtime.buckets.level.some(
      (rule) => !rule.objectNegated && rule.object === 'hold',
    )
  ) {
    // When every level rule is position-independent the contact-cell
    // resolve is identical at all borders — compute it once.
    const positionFree = runtime.buckets.level.every(
      (rule) =>
        !rule.condition || isLevelConditionPositionFree(rule.condition),
    )
    const sharedProps = positionFree
      ? resolveLevelProps(runtime.buckets.level, runtime.context, 0, 0)
      : undefined
    for (const item of shiftedItems) {
      const atBorder =
        item.x === 0 ||
        item.y === 0 ||
        item.x === width - 1 ||
        item.y === height - 1
      if (!atBorder) continue
      const levelProps =
        sharedProps ??
        resolveLevelProps(
          runtime.buckets.level,
          runtime.context,
          item.x,
          item.y,
        )
      if (hasLatchedFloat(item) !== levelProps.has('float')) continue
      if (levelProps.has('hold')) levelHeldIds.add(item.id)
    }
  }
  const belts = shiftedItems
    .filter((item) => hasProp(item, 'shift'))
    .sort((a, b) => a.id - b.id)
  const shiftCounts = new Map<number, number>()
  for (const belt of belts) {
    const beltLive = byId.get(belt.id)
    if (!beltLive) continue
    const multiplicity = beltShiftCount(beltLive)
    if (multiplicity === 0) continue
    const direction = beltLive.dir ?? 'right'
    const cellItems = byCell.at(keyFor(belt.x, belt.y, width)) ?? []
    for (const layer of splitByFloatLayer(cellItems)) {
      if (!layer.some((item) => item.id === belt.id)) continue
      for (const item of layer) {
        if (item.id === belt.id) continue
        const live = byId.get(item.id)
        if (!live) continue
        if (hasProp(live, 'still')) continue
        if (isLockedFor(live, direction)) continue
        if (levelHeldIds.has(live.id)) continue

        if (live.dir !== direction) {
          live.dir = direction
          facingChanged = true
        }

        shiftCounts.set(
          item.id,
          (shiftCounts.get(item.id) ?? 0) + multiplicity,
        )
        movers.push({ id: item.id, dir: direction, isMove: false, isShift: true })
      }
    }
  }

  if (levelShift && levelDir) {
    // Officially the level-shift sweep inserts a fresh moving_units entry
    // per unit with no `been_seen` dedup — a belt rider ALSO queued by
    // `level is shift` holds two entries and so moves twice. `updatedir`
    // runs before the still/sleep gate: every floating_level unit turns
    // to the room's facing even when it cannot move.
    for (const item of shiftedItems) {
      if (hasLatchedFloat(item) !== levelFloat) continue
      if (item.dir !== levelDir) {
        item.dir = levelDir
        facingChanged = true
      }
      if (hasProp(item, 'sleep') || hasProp(item, 'still')) continue
      shiftCounts.set(item.id, (shiftCounts.get(item.id) ?? 0) + 1)
      movers.push({ id: item.id, dir: levelDir, isMove: false, isShift: true })
    }
  }

  // `facingChanged` writes live on `shiftedItems` — hand them back or
  // the reported direction change never reaches the next stage.
  if (!movers.length)
    return facingChanged
      ? { items: shiftedItems, moved: true }
      : { items, moved: false }

  const shiftedResult = moveItemsBatch(shiftedItems, runtime, movers)
  // `been_seen` multiplicity: each extra queued entry is another step —
  // officially the mover re-enters still_moving at state 10, so a failed
  // extra move just stops (no flip) and the direction stays as queued.
  let multiItems = shiftedResult.items
  let multiMoved = shiftedResult.moved
  for (const [id, count] of shiftCounts) {
    for (let n = 1; n < count; n += 1) {
      const live = multiItems.find((item) => item.id === id)
      if (!live) break
      const extra = moveItemsBatch(multiItems, runtime, [
        { id, dir: live.dir ?? 'right', isMove: false, isShift: true },
      ])
      multiItems = extra.items
      multiMoved ||= extra.moved
      if (!extra.moved) break
    }
  }
  // Official `moveblock` runs again at the end of the turn: every unit
  // resting on a `shift` belt adopts that belt's facing — which is what
  // steers a `x is move` unit riding a conveyor, not the belt that
  // delivered it there. `multiItems` entries are all owned here (the
  // shifted clones above or fresh move results), so the steer pass
  // mutates them in place instead of re-cloning the board.
  const steeredIds = new Set<number>()
  const restByCell = buildGrid(multiItems, width, height)
  const restById = new Map<number, Item>()
  for (const item of multiItems) restById.set(item.id, item)
  for (const cellItems of restByCell.values()) {
    for (const layer of splitByFloatLayer(cellItems)) {
      const belt = layer.find((item) => hasProp(item, 'shift'))
      if (!belt) continue
      const beltLive = restById.get(belt.id)
      if (!beltLive || hasProp(beltLive, 'sleep')) continue
      const direction = beltLive.dir ?? 'right'
      for (const item of layer) {
        if (item.id === belt.id || steeredIds.has(item.id)) continue
        const live = restById.get(item.id)
        if (!live || live.dir === direction) continue
        live.dir = direction
        steeredIds.add(item.id)
        facingChanged = true
      }
    }
  }
  return {
    items: multiItems,
    moved: multiMoved || facingChanged,
  }
}
