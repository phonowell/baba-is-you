import { resolveEmptyPropsByCell } from './empty.js'
import { applyProperties } from './resolve.js'
import { collectRuleRuntime, createRuleRuntime } from './rule-runtime.js'
import { STEP_STAGES } from './step/phase-list.js'
import {
  advanceLevelRoom,
  hasProp,
  levelPushPullDelta,
} from './step/shared.js'
import { checkWin, hasAnyYou } from './step/win.js'

import type { RuleRuntime } from './rule-runtime.js'
import type {
  StepPhaseItems,
  StepStage,
  StepStageContext,
  StepStageSync,
} from './step/phase-list.js'
import type {
  Direction,
  GameState,
  Item,
  LevelItem,
  StepResult,
} from './types.js'

type StepFrame = {
  items: Item[]
  runtime: RuleRuntime
  // The items the frame's rules were parsed from — carried so the produced
  // state can answer "would reparsing give the same rules?" next step.
  ruleSourceItems: StepPhaseItems
}

const itemSignature = (item: Item): string =>
  `${item.id}:${item.name}@${item.x},${item.y}${item.isText ? '!' : ''}` +
  `${item.dir ?? ''}(${[...item.props].sort().join('+')})` +
  `${item.originName ?? ''}~${item.prevX ?? ''},${item.prevY ?? ''}` +
  `#${item.followed ?? ''}`

// Every field that can steer a later turn counts as a semantic change —
// `followed` locks, `id` identity (a follow lock refers to one) and back
// anchors are invisible to a name/position comparison but still change
// futures. `converted`/`spawned`/`teleported`/`floatLatch` are excluded:
// `clearPerTurnFlags` wipes the first three and `latchTurnStartFloat`
// resamples the latch before any stage reads them, so the stored values
// never reach a later step — counting them would flag flag-sweep-only
// steps as changes and corrupt undo depth.
const sameItemFields = (a: Item, b: Item): boolean =>
  a === b ||
  (a.id === b.id &&
  a.name === b.name &&
  a.x === b.x &&
  a.y === b.y &&
  a.isText === b.isText &&
  a.dir === b.dir &&
  a.originName === b.originName &&
  a.prevX === b.prevX &&
  a.prevY === b.prevY &&
  a.followed === b.followed &&
  (a.props === b.props ||
    (a.props.length === b.props.length &&
      a.props.every((prop, index) => prop === b.props[index]))))

const sameItems = (before: Item[], after: Item[]): boolean => {
  if (before === after) return true
  if (before.length !== after.length) return false

  // Order-identical fast path: stage pipelines keep survivors in place and
  // append spawns, so a net-unchanged step usually yields a field-equal
  // sequence — comparing fields avoids building any signature strings.
  let ordered = true
  for (let index = 0; index < before.length; index += 1) {
    const a = before[index]
    const b = after[index]
    if (!a || !b || !sameItemFields(a, b)) {
      ordered = false
      break
    }
  }
  if (ordered) return true

  // Item ids are unique per state (parse/spawn/transform allocate fresh
  // ids), so the multiset comparison reduces to an id-keyed field diff —
  // no signature strings. A duplicated id would break the reduction, so
  // its observation falls back to the exact signature path.
  const byId = new Map<number, Item>()
  let duplicateId = false
  for (const item of before) {
    if (byId.has(item.id)) {
      duplicateId = true
      break
    }
    byId.set(item.id, item)
  }
  if (!duplicateId) {
    for (const item of after) {
      const prev = byId.get(item.id)
      // delete() consumes the id: a duplicated id in `after` misses.
      if (prev === undefined || !byId.delete(item.id) ||
        !sameItemFields(prev, item)) {
        return false
      }
    }
    return true
  }

  const counts = new Map<string, number>()
  for (const item of before) {
    const key = itemSignature(item)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const item of after) {
    const key = itemSignature(item)
    const left = (counts.get(key) ?? 0) - 1
    if (left < 0) return false
    counts.set(key, left)
  }
  return true
}

// Rule collection reads only parser-visible items — text cards and
// `word`-prop units acting as their noun (`collectRuleInstances` skips the
// rest before touching positions). Comparing just that subsequence, in
// order, on id (overridden cards are keyed by it), name, position and
// isText reproduces the parser's input exactly; plain units may move,
// spawn or vanish without disturbing the stored rules.
const isRuleVisible = (item: LevelItem): boolean =>
  item.isText ||
  ('props' in item &&
    Array.isArray(item.props) &&
    (item.props as string[]).includes('word'))

const sameRuleInputs = (
  a: readonly LevelItem[],
  b: readonly LevelItem[],
): boolean => {
  if (a === b) return true
  let i = 0
  let j = 0
  while (true) {
    while (i < a.length && !isRuleVisible(a[i] as LevelItem)) i += 1
    while (j < b.length && !isRuleVisible(b[j] as LevelItem)) j += 1
    const x = a[i]
    const y = b[j]
    if (!x || !y) return !x && !y
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      x.x !== y.x ||
      x.y !== y.y ||
      x.isText !== y.isText
    )
      return false
    i += 1
    j += 1
  }
}

const contextExtras = (
  runtime: RuleRuntime,
): { idle?: boolean; turn?: number } => ({
  ...(runtime.context.idle !== undefined ? { idle: runtime.context.idle } : {}),
  ...(runtime.context.turn !== undefined ? { turn: runtime.context.turn } : {}),
})

// Official `statusblock()` (blocks.lua:373-384, invoked at the top of
// `movecommand`): `unit.values[FLOAT]` is written once per turn from the
// rules parsed at the END of the previous turn — positions can't change
// between turns, so the step-start property pass computes exactly those.
// Every `floating()` layer check reads this latch rather than live rules,
// so a float rule formed mid-turn only takes effect on the next step.
// This is the single resample point — mid-turn prop refreshes leave it
// alone.
const latchTurnStartFloat = (items: Item[]): Item[] => {
  if (
    items.every(
      (item) => (item.floatLatch ?? false) === hasProp(item, 'float'),
    )
  )
    return items
  return items.map((item) =>
    (item.floatLatch ?? false) === hasProp(item, 'float')
      ? item
      : { ...item, floatLatch: hasProp(item, 'float') },
  )
}

// `addunit` runs `statusblock({id})` on freshly created units
// (tools.lua:889 → syntax.lua:86): a unit spawned/converted mid-turn
// latches its float from the rules live at creation — approximated by the
// first property pass the new item undergoes. `undefined` marks "not yet
// latched"; once written the value never resamples until the next step.
const initNewFloatLatch = (items: StepPhaseItems): Item[] => {
  if (!items.some((item) => (item as Item).floatLatch === undefined))
    return items as Item[]
  return items.map((item) => {
    const unit = item as Item
    if (unit.floatLatch !== undefined) return unit
    return { ...unit, floatLatch: hasProp(unit, 'float') }
  })
}

// Property passes are the only moments a mid-turn-created item can latch
// its float (its own rules can't exist before it does) — wrap every
// applyProperties so latch-less items pick up `floatLatch` from their
// freshly resolved props.
const applyFrameProperties = (
  items: StepPhaseItems,
  runtime: RuleRuntime,
): Item[] => initNewFloatLatch(applyProperties(items, runtime))

const resolveFrame = (
  items: StepPhaseItems,
  width: number,
  height: number,
  extras?: { idle?: boolean | undefined; turn?: number | undefined },
): StepFrame => {
  const runtime = collectRuleRuntime(items, width, height, extras)
  return {
    items: applyFrameProperties(items, runtime),
    runtime,
    ruleSourceItems: items,
  }
}

// Rebinding builds a fresh runtime over the frame's parsed rules — same
// rules/overrides/counts, new item set and match context.
const rebindRuntime = (
  items: StepPhaseItems,
  frame: StepFrame,
  extras: Parameters<typeof createRuleRuntime>[6],
): RuleRuntime =>
  createRuleRuntime(
    items,
    frame.runtime.rules,
    frame.runtime.width,
    frame.runtime.height,
    frame.runtime.overriddenTextIds,
    frame.runtime.activeTextIds,
    extras,
    frame.runtime.ruleCounts,
  )

const rebindFrameWithSameRules = (
  items: Item[],
  frame: StepFrame,
): StepFrame => ({
  items,
  runtime: rebindRuntime(items, frame, contextExtras(frame.runtime)),
  ruleSourceItems: frame.ruleSourceItems,
})

const refreshProperties = (
  items: StepPhaseItems,
  frame: StepFrame,
): StepFrame => {
  const reboundRuntime = rebindRuntime(items, frame, contextExtras(frame.runtime))
  return {
    items: applyFrameProperties(items, reboundRuntime),
    runtime: reboundRuntime,
    ruleSourceItems: frame.ruleSourceItems,
  }
}

const synchronizeStageFrame = (
  items: StepPhaseItems,
  frame: StepFrame,
  sync: Exclude<StepStageSync, { kind: 'reuse-rules' }>,
): StepFrame => {
  if (sync.kind === 'recollect-rules') {
    // The parser only sees text/`word` items — a stage that moved plain
    // units leaves the ruleset identical, so rebind instead of rescanning.
    // The fresh contexts keep the step's `idle`/`turn` extras — without
    // them `idle` reads false and `often`/`seldom` roll on turn 0 for the
    // rest of the step.
    const extras = contextExtras(frame.runtime)
    if (sameRuleInputs(items, frame.ruleSourceItems)) {
      const reboundRuntime = rebindRuntime(items, frame, extras)
      return {
        items: applyFrameProperties(items, reboundRuntime),
        runtime: reboundRuntime,
        ruleSourceItems: items,
      }
    }
    return resolveFrame(items, frame.runtime.width, frame.runtime.height, extras)
  }

  return refreshProperties(items, frame)
}

const isReuseRulesStage = (
  stage: StepStage,
): stage is Extract<StepStage, { sync: { kind: 'reuse-rules' } }> =>
  stage.sync.kind === 'reuse-rules'

type StageOutcome = {
  frame: StepFrame
  changed: boolean
  rulesStale: boolean
}

const runStage = (
  frame: StepFrame,
  stage: StepStage,
  rulesStale: boolean,
  ctx: StepStageContext,
): StageOutcome => {
  const keepFrame = (
    items: StepPhaseItems,
    recollectable: boolean,
  ): StageOutcome => {
    if (!rulesStale || !recollectable)
      return { frame, changed: false, rulesStale }
    return {
      frame: sameRuleInputs(items, frame.ruleSourceItems)
        ? refreshProperties(items, frame)
        : resolveFrame(
            items,
            frame.runtime.width,
            frame.runtime.height,
            contextExtras(frame.runtime),
          ),
      changed: false,
      rulesStale: false,
    }
  }

  if (isReuseRulesStage(stage)) {
    const result = stage.run(frame.items, frame.runtime, ctx)
    if (!result.changed) return keepFrame(result.items, false)
    return {
      frame: rebindFrameWithSameRules(result.items, frame),
      changed: true,
      rulesStale: true,
    }
  }

  const result = stage.run(frame.items, frame.runtime, ctx)
  if (!result.changed)
    return keepFrame(result.items, stage.sync.kind === 'recollect-rules')
  return {
    frame: synchronizeStageFrame(result.items, frame, stage.sync),
    changed: true,
    rulesStale: stage.sync.kind !== 'recollect-rules',
  }
}

// `back` ("MIMIC"-like rewind): the anchor is *sticky* — `prevX/Y` stays
// where it was first set, so stepping again with `back` still active keeps
// the entity rewinding to the same cell every turn instead of chasing a
// moving window. Dropping the prop clears the anchor.
const withBackMemory = (items: Item[], previousItems: Item[]): Item[] => {
  const startPositions = new Map<number, { x: number; y: number }>()
  for (const item of previousItems)
    startPositions.set(item.id, { x: item.x, y: item.y })
  return items.map((item) => {
    if (!item.props.includes('back')) {
      if (item.prevX === undefined && item.prevY === undefined) return item
      const cleared = { ...item }
      delete cleared.prevX
      delete cleared.prevY
      return cleared
    }
    if (item.prevX !== undefined && item.prevY !== undefined) return item
    const start = startPositions.get(item.id)
    if (!start) return item
    return { ...item, prevX: start.x, prevY: start.y }
  })
}

// Frame resolution depends on direction only through the `idle` flag
// (idle conditions fire on waits). Directional siblings share the entire
// resolve — parser check, rule runtime, property application — which is
// ~18% of a step on large boards.
const resolveStepFrame = (state: GameState, idle: boolean): StepFrame => {
  const extras = { idle, turn: state.turn + 1 }
  // The stored rules were parsed from `rulesSourceItems`; when this step's
  // items still match it on every field the parser reads, reparsing would
  // produce the identical rules and override marks — bind a runtime onto
  // them directly instead.
  const source = state.rulesSourceItems
  const overridden = state.overriddenTextIds
  const active = state.activeTextIds
  if (
    source !== undefined &&
    overridden !== undefined &&
    active !== undefined &&
    sameRuleInputs(source, state.items)
  ) {
    const runtime = createRuleRuntime(
      state.items,
      state.rules,
      state.width,
      state.height,
      overridden,
      active,
      extras,
      state.ruleCounts,
    )
    return {
      items: applyFrameProperties(state.items, runtime),
      runtime,
      ruleSourceItems: state.items,
    }
  }
  return resolveFrame(state.items, state.width, state.height, extras)
}

// Official `flags[CONVERTED]`, `unit.new` and `objectdata[].tele` are
// within-turn guards: `create()` marks engine-spawned units, `conversion()`
// marks converted sources and `moveblock` marks teleported units — then
// `smallclear()` wipes `objectdata` and the native frame loop clears the
// unit flags before the next turn. Without the reset a `has`/`make` drop
// would stay conversion-immune (and `weak`-sweep-exempt) forever, and a
// unit standing on a tele pad would teleport only once ever instead of
// every turn.
const clearPerTurnFlags = (items: Item[]): Item[] => {
  if (!items.some((item) => item.converted || item.spawned || item.teleported))
    return items
  return items.map((item) => {
    if (!item.converted && !item.spawned && !item.teleported) return item
    const cleared = { ...item }
    delete cleared.converted
    delete cleared.spawned
    delete cleared.teleported
    return cleared
  })
}

const runStages = (
  state: GameState,
  frame: StepFrame,
  direction: Direction | null,
): StepResult => {
  let rulesStale = false

  if (frame.items.some((item) => item.converted || item.spawned || item.teleported))
    frame = { ...frame, items: clearPerTurnFlags(frame.items) }

  // `statusblock()` at movecommand entry: the float latch is sampled here
  // and only here — mid-turn rule changes never touch it.
  frame = { ...frame, items: latchTurnStartFloat(frame.items) }

  // The produced frame's index is `state.turn + 1`; the predecessor seeds
  // tele RNG with its history length, which is the same value.
  const ctx: StepStageContext = {
    direction,
    turn: state.turn + 1,
    levelDir: state.levelDir ?? 'down',
    // Copy so the predecessor's set stays immutable — undo snapshots and
    // replayed siblings share the same GameState objects.
    emptyConverted: new Set(state.emptyConverted),
  }

  for (const stage of STEP_STAGES) {
    const stageResult = runStage(frame, stage, rulesStale, ctx)
    frame = stageResult.frame
    rulesStale = stageResult.rulesStale
  }

  // One empty-cells scan feeds both the win and the lose checks (the
  // resolver early-outs cheaply when no `empty is …` rules exist). The
  // map stays per-cell: official empty pseudo-units interact only where
  // their own props hold.
  const emptyPropsByCell = resolveEmptyPropsByCell(
    frame.runtime.rules,
    frame.items,
    state.width,
    state.height,
    frame.runtime.context,
  )
  const didWin = checkWin(
    frame.items,
    state.width,
    state.height,
    emptyPropsByCell,
    frame.runtime,
  )
  // Losing requires having had a `you` to lose: rooms that never gave the
  // player control (the official ending/interlude levels like `ba`/`ab`)
  // stay inert `playing` instead of flipping to a defeat screen on the
  // first keypress. A reached `lose` stays `lose` — recovery is the undo
  // stack's job, not the step pipeline's.
  // `empty is you` control exists only in the per-cell prop map — and
  // the prior board's control must be read from the prior board: the
  // freshly computed `emptyPropsByCell` reflects post-step occupancy, so
  // an empty-you turn that ended this step would otherwise be invisible
  // and the level would stay `playing` instead of losing.
  const hadYou =
    state.status === 'lose' ||
    hasAnyYou(
      state.items,
      resolveEmptyPropsByCell(
        state.rules,
        state.items,
        state.width,
        state.height,
      ),
    )
  const didLose =
    !didWin && !hasAnyYou(frame.items, emptyPropsByCell) && hadYou

  // `back` bookkeeping needs the position snapshot only when some entity
  // carries the prop or a stale anchor needs clearing — most steps take
  // the identity path and skip both the map and the pass.
  const needsMemoryPass = frame.items.some(
    (item) =>
      item.props.includes('back') ||
      item.prevX !== undefined ||
      item.prevY !== undefined,
  )
  const itemsWithMemory = needsMemoryPass
    ? withBackMemory(frame.items, state.items)
    : frame.items

  // `level is you/move/…` scrolls or rotates the whole room — purely a
  // render offset (`MF_scrollroom`), so it is computed once here from the
  // final rules rather than moving any logical positions.
  const room = advanceLevelRoom(
    frame.runtime.buckets.level,
    frame.runtime.context,
    direction,
    state.levelDir ?? 'down',
    state.levelOffset ?? { x: 0, y: 0 },
    state.width,
    state.height,
    state.turn + 1,
  )
  // `level is push`/`pull`: units working against the frame move the
  // room instead — detected by comparing pre/post-step positions.
  const pushPull =
    direction === null
      ? null
      : levelPushPullDelta(
          state.items,
          itemsWithMemory,
          frame.runtime.buckets.level,
          frame.runtime.context,
          direction,
          state.width,
          state.height,
        )
  const roomOffset = pushPull
    ? {
        x:
          (((room.offset.x + pushPull.dx) % state.width) + state.width) %
          state.width,
        y:
          (((room.offset.y + pushPull.dy) % state.height) + state.height) %
          state.height,
      }
    : room.offset
  const roomChanged = room.changed || pushPull !== null

  const nextState: GameState = {
    ...state,
    items: itemsWithMemory,
    rules: frame.runtime.rules,
    overriddenTextIds: frame.runtime.overriddenTextIds,
    activeTextIds: frame.runtime.activeTextIds,
    rulesSourceItems: frame.ruleSourceItems,
    ruleCounts: frame.runtime.ruleCounts,
    status: didWin ? 'win' : didLose ? 'lose' : 'playing',
    turn: state.turn + 1,
    ...(roomChanged ||
    state.levelDir !== undefined ||
    state.levelOffset !== undefined
      ? { levelOffset: roomOffset, levelDir: room.dir }
      : {}),
    ...(ctx.emptyConverted.size > 0
      ? { emptyConverted: ctx.emptyConverted }
      : {}),
  }

  const statusChanged =
    (state.status === 'win') !== didWin || (state.status === 'lose') !== didLose

  // `emptyConverted` only grows, so a size shift means a cell was marked
  // permanently ineligible — a spawn-then-destroyed-in-step sequence can
  // leave items identical while future `empty is x` firings diverge.
  const emptyConvertedChanged =
    ctx.emptyConverted.size !== (state.emptyConverted?.size ?? 0)

  // changed follows net state, matching the predecessor engine: a step whose
  // stages mutated then restored the board (e.g. stepping onto a shift belt
  // that pushes straight back) must not count as a processed change — undo
  // depth, tele RNG seeding via turn, and render refresh all key off it.
  return {
    state: nextState,
    changed:
      !sameItems(state.items, itemsWithMemory) ||
      statusChanged ||
      roomChanged ||
      emptyConvertedChanged,
  }
}

export const step = (
  state: GameState,
  direction: Direction | null,
): StepResult =>
  runStages(state, resolveStepFrame(state, direction === null), direction)

// Sibling-expansion entry point for the solver: resolves the rule frame
// once (non-idle), then each returned call runs only the stage pipeline.
// Stages treat their input items as immutable (they copy before writing,
// e.g. move-single's `items.map(({...item}))`), so sharing the prepared
// frame across calls is safe. Waits are NOT covered — `idle` flips rule
// matching, so `step(state, null)` remains the only correct wait.
export const prepareStep = (
  state: GameState,
): ((direction: Direction) => StepResult) => {
  const frame = resolveStepFrame(state, false)
  return (direction) => runStages(state, frame, direction)
}
