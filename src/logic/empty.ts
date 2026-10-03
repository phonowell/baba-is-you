import {
  CellIndex,
  fnvChar,
  fnvInt,
  fnvText,
  forEachDelta,
  keyFor,
  MOVE_DELTAS,
  NEIGHBOR_DELTAS,
  ORTHOGONAL_DELTAS,
} from './helpers.js'
import {
  createRuleMatchContext,
  matchesRuleObjectWord,
  matchesRuleSubject,
} from './rule-match.js'

import type { GroupMembers, RuleMatchContext } from './rule-match.js'

import type { Item } from './game-types.js'
import type { Direction, Property, Rule, RuleCondition } from './types.js'

export type EmptyMatchItem = {
  id: number
  name: string
  x: number
  y: number
  isText: boolean
  dir?: Direction
}

export type EmptyMatchContext = {
  byCell: CellIndex<EmptyMatchItem>
  groupMembers: GroupMembers
  height: number
  width: number
  idle?: boolean
  turn?: number
  // Shared with the unit-side match context when one is supplied — the
  // `without` matcher set is the same scan either way (the empty branch
  // reads the positive-match set under the `:0` key).
  withoutMatchers: Map<string, ReadonlySet<number>>
  // The unit-side context this empty view was adapted from — `powered*`
  // conditions and `without` verdicts are board-global reads that must
  // see the full rule set and unit props, not just the empty subset.
  unitContext: RuleMatchContext
}

const itemsAt = (
  context: EmptyMatchContext,
  x: number,
  y: number,
): EmptyMatchItem[] => context.byCell.at(keyFor(x, y, context.width)) ?? []

const emptyItemHasProp = (item: EmptyMatchItem, prop: string): boolean =>
  'props' in item &&
  Array.isArray(item.props) &&
  (item.props as Property[]).includes(prop as Property)

const matchesObjectAtCell = (
  context: EmptyMatchContext,
  x: number,
  y: number,
  object: string,
  objectNegated: boolean,
): boolean => {
  const cellItems = itemsAt(context, x, y)
  if (object === 'empty') return (cellItems.length === 0) !== objectNegated
  return cellItems.some(
    (item) =>
      matchesRuleObjectWord(item, object, context.groupMembers) !==
      objectNegated,
  )
}

const scanEmptyLine = (
  context: EmptyMatchContext,
  x: number,
  y: number,
  object: string,
  objectNegated: boolean,
  dx: number,
  dy: number,
): boolean => {
  let nx = x + dx
  let ny = y + dy
  while (nx >= 0 && ny >= 0 && nx < context.width && ny < context.height) {
    if (matchesObjectAtCell(context, nx, ny, object, objectNegated))
      return true
    nx += dx
    ny += dy
  }
  return false
}

// `powered*` is a board-global verdict — whether some unit satisfies an
// `x is power*` rule — evaluated against the unit-side context so the
// empty pseudo-unit sees the same powered status as real units.
const EMPTY_POWERED_PROPS: Record<string, string> = {
  powered: 'power',
  powered2: 'power2',
  powered3: 'power3',
}

const matchesEmptyPowered = (
  context: EmptyMatchContext,
  kind: string,
): boolean => {
  const prop = EMPTY_POWERED_PROPS[kind]
  if (prop === undefined) return false
  const cached = context.unitContext.poweredStatus.get(prop)
  if (cached !== undefined) return cached
  const matched = context.unitContext.rules.some(
    (candidate) =>
      candidate.kind === 'is-property' &&
      candidate.object === prop &&
      !candidate.objectNegated &&
      !candidate.subjectNegated &&
      context.unitContext.items.some((unit) =>
        matchesRuleSubject(unit, candidate, context.unitContext),
      ),
  )
  context.unitContext.poweredStatus.set(prop, matched)
  return matched
}

export const matchesEmptyCondition = (
  context: EmptyMatchContext,
  x: number,
  y: number,
  condition?: RuleCondition,
): boolean => {
  if (!condition) return true

  // Conjunction built by rule expansion — every member must hold at
  // this cell.
  if (condition.kind === 'and') {
    const matched = condition.conditions.every((sub) =>
      matchesEmptyCondition(context, x, y, sub),
    )
    return condition.negated ? !matched : matched
  }

  // Parameterless conditions on EMPTY cells: `idle`/`often`/`seldom`
  // behave exactly as for units (global input flag, deterministic roll).
  // `powered*` is a board-global verdict evaluated against the unit-side
  // context — an empty cell carries no props but must still see a live
  // `x is power*` rule. `facing` with a direction and `lonely` keep
  // their dedicated branches below.
  if (
    !('object' in condition) &&
    !('direction' in condition) &&
    condition.kind !== 'lonely'
  ) {
    let matched = false
    if (condition.kind === 'idle') matched = context.idle === true
    else if (condition.kind === 'often' || condition.kind === 'seldom') {
      const sides = condition.kind === 'often' ? 4 : 6
      const hits = condition.kind === 'often' ? 3 : 1
      // Same `${turn}:empty:${x},${y}:${kind}` byte sequence as the
      // original string seed — see fnv* helpers.
      let hash = 2166136261
      hash = fnvInt(hash, context.turn ?? 0)
      hash = fnvText(hash, ':empty:')
      hash = fnvInt(hash, x)
      hash = fnvChar(hash, 44)
      hash = fnvInt(hash, y)
      hash = fnvChar(hash, 58)
      hash = fnvText(hash, condition.kind)
      matched = (hash >>> 0) % sides < hits
    } else {
      matched = matchesEmptyPowered(context, condition.kind)
    }
    return condition.negated ? !matched : matched
  }

  // `empty <cond> not x`: like the unit-side matcher, `objectNegated`
  // inverts the object test while `negated` inverts the whole condition.
  const objectNegated =
    'object' in condition && (condition.objectNegated ?? false)

  if (condition.kind === 'lonely') {
    const lonely = itemsAt(context, x, y).length === 0
    if (condition.negated) return !lonely
    return lonely
  }

  if (condition.kind === 'on') {
    const matched = matchesObjectAtCell(
      context,
      x,
      y,
      condition.object,
      objectNegated,
    )
    return condition.negated ? !matched : matched
  }

  if (condition.kind === 'nextto') {
    let matched = false
    forEachDelta(context, x, y, ORTHOGONAL_DELTAS, (nx, ny) => {
      if (matched) return
      if (matchesObjectAtCell(context, nx, ny, condition.object, objectNegated))
        matched = true
    })
    return condition.negated ? !matched : matched
  }

  if (condition.kind === 'near') {
    let matched = false
    forEachDelta(context, x, y, NEIGHBOR_DELTAS, (nx, ny) => {
      if (matched) return
      if (matchesObjectAtCell(context, nx, ny, condition.object, objectNegated))
        matched = true
    })
    return condition.negated ? !matched : matched
  }

  if (condition.kind === 'above' || condition.kind === 'below') {
    const dy = condition.kind === 'above' ? 1 : -1
    const matched = scanEmptyLine(
      context,
      x,
      y,
      condition.object,
      objectNegated,
      0,
      dy,
    )
    return condition.negated ? !matched : matched
  }

  if (condition.kind === 'besideleft' || condition.kind === 'besideright') {
    const dx = condition.kind === 'besideleft' ? 1 : -1
    const matched = scanEmptyLine(
      context,
      x,
      y,
      condition.object,
      objectNegated,
      dx,
      0,
    )
    return condition.negated ? !matched : matched
  }

  if (condition.kind === 'without') {
    let matched = false
    if (condition.object === 'empty') {
      matched = objectNegated
        ? context.byCell.size === 0
        : context.byCell.size >= context.width * context.height
    } else {
      // Same matcher set the unit-side `without` memoizes — the negated
      // object test is part of the cache key, mirroring the unit branch.
      const cacheKey = `${condition.object}:${objectNegated ? '1' : '0'}`
      let matchers = context.withoutMatchers.get(cacheKey)
      if (matchers === undefined) {
        const collected = new Set<number>()
        for (const list of context.byCell.cells) {
          if (list === null) continue
          for (const item of list)
            if (
              matchesRuleObjectWord(
                item,
                condition.object,
                context.groupMembers,
              ) !== objectNegated
            )
              collected.add(item.id)
        }
        matchers = collected
        context.withoutMatchers.set(cacheKey, matchers)
      }
      matched = matchers.size === 0
    }
    return condition.negated ? !matched : matched
  }

  if (condition.kind === 'facedby') {
    let matched = false
    forEachDelta(context, x, y, ORTHOGONAL_DELTAS, (nx, ny, dx, dy) => {
      for (const item of itemsAt(context, nx, ny)) {
        const [cdx, cdy] = MOVE_DELTAS[item.dir ?? 'right']
        if (cdx === -dx && cdy === -dy)
          if (
            matchesRuleObjectWord(
              item,
              condition.object,
              context.groupMembers,
            ) !== objectNegated
          )
            matched = true
      }
    })
    return condition.negated ? !matched : matched
  }

  if (condition.kind === 'seeing') {
    // Empty cells have no facing — treat sight as scanning all four
    // directions, stopping at hidden-free solid cells like the unit path.
    let matched = false
    for (const [dx, dy] of ORTHOGONAL_DELTAS) {
      let nx = x
      let ny = y
      while (true) {
        nx += dx
        ny += dy
        if (nx < 0 || ny < 0 || nx >= context.width || ny >= context.height)
          break
        const cell = itemsAt(context, nx, ny)
        const visible = cell.filter(
          (item) => !emptyItemHasProp(item, 'hide'),
        )
        for (const item of visible) {
          if (
            matchesRuleObjectWord(
              item,
              condition.object,
              context.groupMembers,
            ) !== objectNegated
          )
            matched = true
        }
        const sightBlocked = visible.some(
          (item) =>
            !emptyItemHasProp(item, 'phantom') &&
            (emptyItemHasProp(item, 'stop') ||
              emptyItemHasProp(item, 'push') ||
              emptyItemHasProp(item, 'pull')),
        )
        if (sightBlocked) break
      }
      if (matched) break
    }
    return condition.negated ? !matched : matched
  }

  // `feeling` reads unit rules — empty cells have no props to feel.
  if (condition.kind === 'feeling')
    return condition.negated ?? false

  if ('direction' in condition) {
    const matched = condition.direction === 'right'
    return condition.negated ? !matched : matched
  }

  const nx = x + 1
  const ny = y
  if (nx < 0 || ny < 0 || nx >= context.width || ny >= context.height)
    return condition.negated ?? false

  const matched = matchesObjectAtCell(
    context,
    nx,
    ny,
    condition.object,
    objectNegated,
  )
  return condition.negated ? !matched : matched
}

// Adapts a unit-side match context to the empty-cell view: same board
// index, same group/without/powered caches — only the item shape
// narrows.
export const toEmptyMatchContext = (
  context: RuleMatchContext,
  width: number,
  height: number,
): EmptyMatchContext => ({
  byCell: context.byCell as unknown as CellIndex<EmptyMatchItem>,
  groupMembers: context.groupMembers,
  height,
  unitContext: context,
  width,
  withoutMatchers: context.withoutMatchers,
  ...(context.idle !== undefined ? { idle: context.idle } : {}),
  ...(context.turn !== undefined ? { turn: context.turn } : {}),
})

export const createEmptyMatchContext = (
  items: EmptyMatchItem[],
  rules: Rule[],
  width: number,
  height: number,
  extras?: { idle?: boolean | undefined; turn?: number | undefined },
): EmptyMatchContext =>
  toEmptyMatchContext(
    createRuleMatchContext(items, rules, width, height, extras),
    width,
    height,
  )

const collectEmptyRuleTargetsAt = (
  rules: Rule[],
  context: EmptyMatchContext,
  x: number,
  y: number,
  kind: Rule['kind'],
): { yes: Set<string>; no: Set<string> } => {
  const yes = new Set<string>()
  const no = new Set<string>()

  for (const rule of rules) {
    if (rule.kind !== kind) continue
    if (rule.subject !== 'empty') continue
    if (rule.subjectNegated) continue
    if (!matchesEmptyCondition(context, x, y, rule.condition)) continue
    if (rule.objectNegated) no.add(rule.object)
    else yes.add(rule.object)
  }

  return { yes, no }
}

export const resolveEmptyRuleTargetsAt = (
  rules: Rule[],
  context: EmptyMatchContext,
  x: number,
  y: number,
  kind: Rule['kind'],
): string[] => {
  const { yes, no } = collectEmptyRuleTargetsAt(rules, context, x, y, kind)
  return Array.from(yes).filter((target) => !no.has(target))
}

// `empty is not b` objects protect b from an `empty is all` spawn
// (official createall_single consults `empty is not b` rules).
export const resolveEmptyNegatedObjectsAt = (
  rules: Rule[],
  context: EmptyMatchContext,
  x: number,
  y: number,
  kind: Rule['kind'],
): Set<string> =>
  collectEmptyRuleTargetsAt(rules, context, x, y, kind).no

// Whether `condition` holds at any empty pseudo-unit cell — global
// `empty <cond> eat level`-style verdicts evaluate the condition per
// cell, the way the official empty unit list would.
export const emptyConditionHoldsAtAnyCell = (
  rules: Rule[],
  items: EmptyMatchItem[],
  width: number,
  height: number,
  condition: RuleCondition,
  context?: RuleMatchContext,
): boolean => {
  const emptyContext = context
    ? toEmptyMatchContext(context, width, height)
    : createEmptyMatchContext(items, rules, width, height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (itemsAt(emptyContext, x, y).length) continue
      if (matchesEmptyCondition(emptyContext, x, y, condition)) return true
    }
  }
  return false
}

const hasAnyEmptyCell = (
  items: Array<{ x: number; y: number }>,
  width: number,
  height: number,
): boolean => {
  const occupied = new Set<number>()
  for (const item of items) occupied.add(keyFor(item.x, item.y, width))
  return occupied.size < width * height
}

const hasEmptyPropertyRules = (rules: Rule[]): boolean =>
  rules.some(
    (rule) =>
      rule.kind === 'is-property' &&
      rule.subject === 'empty' &&
      !rule.subjectNegated,
  )

// Per-cell target resolution re-checks kind/subject/negated for every
// rule; hoisting that filter out of the cell loop keeps each cell's work
// proportional to the rules that can actually apply.
const emptySubjectRules = (
  rules: Rule[],
  kind: Rule['kind'],
): Rule[] =>
  rules.filter(
    (rule) =>
      rule.kind === kind &&
      rule.subject === 'empty' &&
      !rule.subjectNegated,
  )

// Empty cells are per-cell pseudo-units (official unitid 2): each cell's
// own `empty is <prop>` rules decide how movers interact with it, so a
// conditional rule like `empty near water is push` only applies where the
// condition holds. This map carries cellKey → that cell's props.
//
// When a match context is supplied the occupancy input is its frozen
// `byCell`, so every call on the same (context, rules) pair returns an
// identical map — the memo keeps the per-stage move/spawn checks from
// re-walking the whole board. Callers only read the result.
const emptyPropsByCellCache = new WeakMap<
  RuleMatchContext,
  Map<number, Set<string>>
>()

export const resolveEmptyPropsByCell = (
  rules: Rule[],
  items: EmptyMatchItem[],
  width: number,
  height: number,
  context?: RuleMatchContext,
): Map<number, Set<string>> => {
  if (context && context.rules === rules) {
    const cached = emptyPropsByCellCache.get(context)
    if (cached !== undefined) return cached
    const computed = computeEmptyPropsByCell(rules, items, width, height, context)
    emptyPropsByCellCache.set(context, computed)
    return computed
  }
  return computeEmptyPropsByCell(rules, items, width, height, context)
}

const computeEmptyPropsByCell = (
  rules: Rule[],
  items: EmptyMatchItem[],
  width: number,
  height: number,
  context?: RuleMatchContext,
): Map<number, Set<string>> => {
  const byCell = new Map<number, Set<string>>()
  if (!hasEmptyPropertyRules(rules)) return byCell
  // A caller-held match context over the same board saves the O(items)
  // index rebuild; its byCell size doubles as the empty-cell probe. It must
  // describe the same positions as `items` — callers pass their stage
  // runtime context, whose cells predate only prop-only updates.
  const hasEmpty = context
    ? context.byCell.size < width * height
    : hasAnyEmptyCell(items, width, height)
  if (!hasEmpty) return byCell

  const emptyContext: EmptyMatchContext = context
    ? toEmptyMatchContext(context, width, height)
    : createEmptyMatchContext(items, rules, width, height)
  const emptyRules = emptySubjectRules(rules, 'is-property')
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (itemsAt(emptyContext, x, y).length) continue
      const targets = resolveEmptyRuleTargetsAt(
        emptyRules,
        emptyContext,
        x,
        y,
        'is-property',
      )
      if (targets.length) byCell.set(keyFor(x, y, width), new Set(targets))
    }
  }
  return byCell
}

export const resolveActiveEmptyProps = (
  rules: Rule[],
  items: EmptyMatchItem[],
  width: number,
  height: number,
  context?: RuleMatchContext,
): Set<string> => {
  const active = new Set<string>()
  for (const props of resolveEmptyPropsByCell(
    rules,
    items,
    width,
    height,
    context,
  ).values())
    for (const prop of props) active.add(prop)
  return active
}

export const emptyHasProp = (
  rules: Rule[],
  prop: Property,
  items: EmptyMatchItem[],
  width: number,
  height: number,
): boolean => {
  if (!hasEmptyPropertyRules(rules)) return false
  if (!hasAnyEmptyCell(items, width, height)) return false
  const context = createEmptyMatchContext(items, rules, width, height)
  const emptyRules = emptySubjectRules(rules, 'is-property')
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (itemsAt(context, x, y).length) continue
      const targets = resolveEmptyRuleTargetsAt(
        emptyRules,
        context,
        x,
        y,
        'is-property',
      )
      if (targets.includes(prop)) return true
    }
  }
  return false
}

// `empty has x` drops when an empty pseudo-unit is destroyed during
// movement (official delete(2, x, y) → inside("empty", …)): the spawned
// unit lands on the dead cell itself, with `empty is <dir>` setting its
// facing the way `emptydir` does.
export const appendEmptyHasSpawns = (
  items: Item[],
  deadCells: ReadonlySet<number>,
  hasRules: Rule[],
  dirRules: Rule[],
  width: number,
  height: number,
  // Context inputs beyond the has/dir subset: `rules` must be the full
  // active set so `powered`/`feeling`-style conditions inside a has rule
  // resolve, and `extras` carries the step's idle/turn so `idle` and the
  // `often`/`seldom` rolls agree with the rest of the turn.
  rules?: Rule[],
  extras?: { idle?: boolean | undefined; turn?: number | undefined },
): { items: Item[]; changed: boolean } => {
  const emptyHas = hasRules.filter(
    (rule) => rule.subject === 'empty' && !rule.subjectNegated,
  )
  if (!emptyHas.length || !deadCells.size) return { items, changed: false }

  const context = createEmptyMatchContext(
    items,
    rules ?? emptyHas,
    width,
    height,
    extras,
  )
  let nextId = items.reduce((max, item) => Math.max(max, item.id), 0) + 1
  const spawned: Item[] = []

  for (const key of deadCells) {
    const x = key % width
    const y = (key - x) / width
    const targets = resolveEmptyRuleTargetsAt(emptyHas, context, x, y, 'has')
    if (!targets.length) continue
    const dirs = dirRules.length
      ? resolveEmptyRuleTargetsAt(dirRules, context, x, y, 'is-property')
      : []
    const dir = dirs.find(
      (d): d is Direction =>
        d === 'up' || d === 'right' || d === 'down' || d === 'left',
    )

    for (const target of targets) {
      if (target === 'empty' || target === 'all' || target === 'level')
        continue
      if (target === 'text') {
        spawned.push({
          id: nextId++,
          name: 'empty',
          x,
          y,
          isText: true,
          props: [],
          converted: true,
          spawned: true,
          ...(dir ? { dir } : {}),
        })
        continue
      }
      spawned.push({
        id: nextId++,
        name: target,
        x,
        y,
        isText: false,
        props: [],
        converted: true,
        spawned: true,
        ...(dir ? { dir } : {}),
      })
    }
  }

  if (!spawned.length) return { items, changed: false }
  return { items: [...items, ...spawned], changed: true }
}
