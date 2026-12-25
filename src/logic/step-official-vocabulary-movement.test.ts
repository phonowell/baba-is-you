import assert from 'node:assert/strict'
import test from 'node:test'

import { createInitialState } from './state.js'
import { step } from './step.js'
import { createItem, findObject, ruleRow } from './step-official-vocabulary-fixtures.js'

import type { LevelData } from './types.js'

test('step FOLLOW aims the subject at the nearest target without moving it', () => {
  const level: LevelData = {
    title: 'follow',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'keke', 4, 0, false, 'right'),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['keke', 'follow', 'baba']),
    ],
  }
  // Officially FOLLOW is aim-only (`updatedir` in moveblock): keke turns
  // to face baba but stays put.
  const one = step(createInitialState(level, 0), null)
  assert.equal(findObject(one.state, 'keke')?.x, 4)
  assert.equal(findObject(one.state, 'keke')?.dir, 'left')
})

test('step FOLLOW steers a MOVE unit toward its target', () => {
  const level: LevelData = {
    title: 'follow-move',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'keke', 4, 0, false, 'right'),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['keke', 'follow', 'baba']),
      ...ruleRow(15, 2, ['keke', 'is', 'move'], 4),
    ],
  }
  // The aim lands before the move take: keke chases baba leftward even
  // though it started facing right.
  const one = step(createInitialState(level, 0), null)
  assert.equal(findObject(one.state, 'keke')?.x, 3)
  const two = step(one.state, null)
  assert.equal(findObject(two.state, 'keke')?.x, 2)
})

test('step FEAR flees an adjacent feared unit and stays otherwise', () => {
  const adjacent: LevelData = {
    title: 'fear-adjacent',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 2, 0, false),
      createItem(2, 'keke', 3, 0, false, 'right'),
      ...ruleRow(3, 1, ['keke', 'fear', 'baba']),
    ],
  }
  // baba sits on keke's left — keke flees right.
  const result = step(createInitialState(adjacent, 0), null)
  assert.equal(findObject(result.state, 'keke')?.x, 4)

  const distant: LevelData = {
    title: 'fear-distant',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 2, false),
      createItem(2, 'keke', 3, 0, false, 'right'),
      ...ruleRow(3, 1, ['keke', 'fear', 'baba']),
    ],
  }
  const far = step(createInitialState(distant, 0), null)
  assert.equal(findObject(far.state, 'keke')?.x, 3)
})

test('step FEAR moves once per feared word in the max direction', () => {
  // Official `findfears` returns `amount = maxfear` — fearing two
  // different words stacked on one cell flees two cells, not one.
  const level: LevelData = {
    title: 'fear-multistep',
    width: 8,
    height: 3,
    items: [
      createItem(1, 'keke', 5, 1, false, 'right'),
      createItem(2, 'skull', 6, 1, false),
      createItem(3, 'ghost', 6, 1, false),
      ...ruleRow(10, 0, ['keke', 'fear', 'skull']),
      ...ruleRow(20, 2, ['keke', 'fear', 'ghost']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'keke')?.x, 3)
})

test('step STILL units turn toward the flee direction without moving', () => {
  // `cantmove` blocks the move but official `updatedir` still applies.
  const level: LevelData = {
    title: 'fear-still',
    width: 8,
    height: 3,
    items: [
      createItem(1, 'keke', 5, 1, false, 'right'),
      createItem(2, 'skull', 6, 1, false),
      ...ruleRow(10, 0, ['keke', 'fear', 'skull']),
      ...ruleRow(20, 2, ['keke', 'is', 'still']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  const keke = findObject(result.state, 'keke')
  assert.equal(keke?.x, 5)
  assert.equal(keke?.dir, 'left')
})

test('step STILL blocks self-movement from MOVE and AUTO stays put when blocked', () => {
  // `cantmove` gates `add_moving_units`: still units never self-move.
  const stillMove: LevelData = {
    title: 'still-move',
    width: 8,
    height: 3,
    items: [
      createItem(1, 'keke', 3, 1, false, 'right'),
      ...ruleRow(10, 0, ['keke', 'is', 'move']),
      ...ruleRow(20, 2, ['keke', 'is', 'still']),
    ],
  }
  const still = step(createInitialState(stillMove, 0), null)
  assert.equal(findObject(still.state, 'keke')?.x, 3)

  // `auto` is not in the official flip set (only move/chill bounce) — a
  // blocked auto unit just stays.
  const autoBlocked: LevelData = {
    title: 'auto-blocked',
    width: 8,
    height: 4,
    items: [
      createItem(1, 'keke', 4, 2, false, 'right'),
      createItem(2, 'wall', 5, 2, false),
      ...ruleRow(10, 0, ['keke', 'is', 'auto']),
      ...ruleRow(20, 3, ['wall', 'is', 'stop']),
    ],
  }
  const auto = step(createInitialState(autoBlocked, 0), null)
  const keke = findObject(auto.state, 'keke')
  assert.equal(keke?.x, 4)
  assert.equal(keke?.dir, 'right')
})

test('step NUDGELEFT self-moves each turn', () => {
  const level: LevelData = {
    title: 'nudge-left',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'keke', 3, 0, false),
      ...ruleRow(3, 1, ['keke', 'is', 'nudgeleft']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'keke')?.x, 2)
})

test('step BACK rewinds a moved entity to its anchored cell', () => {
  const level: LevelData = {
    title: 'back-rewind',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['rock', 'is', 'push', 'and', 'back']),
    ],
  }
  // baba pushes the rock to (2,0); next turn it rewinds to (1,0) and
  // stays anchored there.
  const pushed = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(pushed.state, 'rock')?.x, 2)
  const rewound = step(pushed.state, null)
  assert.equal(findObject(rewound.state, 'rock')?.x, 1)
  const settled = step(rewound.state, null)
  assert.equal(findObject(settled.state, 'rock')?.x, 1)
})

test('step HOLD carries riders sharing the holder cell', () => {
  const level: LevelData = {
    title: 'hold-carry',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'keke', 1, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['keke', 'is', 'you', 'and', 'hold']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'keke')?.x, 2)
  assert.equal(findObject(result.state, 'rock')?.x, 2)
})

test('step FALL frees a carried rider cell for a trailing faller', () => {
  // Column: rock (0,0) over a baba+keke stack (0,1). baba is hold+fall
  // and drops to the floor carrying keke; rock is fall — pass 1 the
  // stack blocks it, pass 2 the vacated cell must read empty so rock
  // falls through and lands on the stack. A stale cell index would
  // leave keke's ghost at (0,1) and keep rock pinned at the top.
  const level: LevelData = {
    title: 'fall-hold-rider-cell',
    width: 7,
    height: 5,
    items: [
      createItem(1, 'rock', 0, 0, false),
      createItem(2, 'baba', 0, 1, false),
      createItem(3, 'keke', 0, 1, false),
      ...ruleRow(10, 0, ['baba', 'is', 'hold', 'and', 'fall'], 2),
      ...ruleRow(20, 2, ['rock', 'is', 'fall'], 2),
      ...ruleRow(30, 3, ['keke', 'is', 'push'], 2),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'baba')?.y, 4)
  assert.equal(findObject(result.state, 'keke')?.y, 4)
  assert.equal(findObject(result.state, 'rock')?.y, 3)
})

test('step REVERSE flips the mover direction', () => {
  const level: LevelData = {
    title: 'reverse',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 2, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you', 'and', 'reverse']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)
})

test('step STILL blocks player movement but still turns the unit', () => {
  // Official `cantmove` gates the `you` take too: a still you-unit does
  // `updatedir` only — it faces the input without leaving its cell.
  const level: LevelData = {
    title: 'still-self-move',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 1, 1, false),
      ...ruleRow(3, 0, ['baba', 'is', 'you']),
      ...ruleRow(7, 2, ['baba', 'is', 'still']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  assert.equal(baba?.x, 1)
  assert.equal(baba?.dir, 'right')
})

test('step HOLD does not carry STILL riders', () => {
  const level: LevelData = {
    title: 'hold-still-rider',
    width: 8,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 2, false),
      createItem(2, 'wall', 3, 2, false),
      ...ruleRow(4, 0, ['wall', 'is', 'hold']),
      ...ruleRow(8, 1, ['wall', 'is', 'move']),
      ...ruleRow(12, 4, ['baba', 'is', 'still']),
      ...ruleRow(16, 5, ['baba', 'is', 'you']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  // The wall moved right on its own; carrying is an external force, so
  // the still baba stays on the vacated cell.
  assert.equal(findObject(result.state, 'wall')?.x, 4)
  assert.equal(findObject(result.state, 'baba')?.x, 3)
})

test('step bare STILL unit is walkable — cantmove only nils push/pull/swap', () => {
  // Officially `still` prevents the unit from being displaced, but does
  // not wall off its cell: with no push/pull/swap to cancel, a mover
  // simply stacks onto it (canmove contributes result 0).
  const level: LevelData = {
    title: 'still-walkable',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['rock', 'is', 'still']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  const rock = findObject(result.state, 'rock')
  assert.equal(baba?.x, 1)
  assert.equal(rock?.x, 1)
})

test('step STILL+SWAP target is enterable without swapping', () => {
  // `cantmove` nils the swap (no stop is added — unlike push/pull, swap
  // does not decay into stop), so the unit is a plain walkable tile.
  const level: LevelData = {
    title: 'still-swap-walkable',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['rock', 'is', 'swap', 'and', 'still']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  const rock = findObject(result.state, 'rock')
  assert.equal(baba?.x, 1)
  assert.equal(rock?.x, 1)
})

test('step SWAP mover passes a STILL target without displacing it', () => {
  // A swap mover ignores every obstacle verdict (official result 0);
  // `still` targets just aren't carried back to the mover's cell.
  const level: LevelData = {
    title: 'swap-through-still',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 1, ['baba', 'is', 'swap']),
      ...ruleRow(20, 2, ['rock', 'is', 'still']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  const rock = findObject(result.state, 'rock')
  assert.equal(baba?.x, 1)
  assert.equal(rock?.x, 1)
})

test('step target-side SWAP applies in batch movement too', () => {
  // `rock is swap` trades places with a `move`-driven keke walking in —
  // the exchange does not need the mover to carry swap itself.
  const level: LevelData = {
    title: 'batch-target-swap',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'keke', 0, 0, false, 'right'),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['keke', 'is', 'move']),
      ...ruleRow(10, 2, ['rock', 'is', 'swap']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  const keke = findObject(result.state, 'keke')
  const rock = findObject(result.state, 'rock')
  assert.equal(keke?.x, 1)
  assert.equal(rock?.x, 0)
})


test('step EAT consumes a STOP target on entry', () => {
  // `x eat y` is a move-time special: the eaten unit sets `valid=false`
  // and never blocks — not even with `stop`.
  const level: LevelData = {
    title: 'eat-through-stop',
    width: 6,
    height: 5,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['baba', 'eat', 'rock']),
      ...ruleRow(20, 3, ['rock', 'is', 'stop']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  assert.equal(baba?.x, 1)
  assert.equal(findObject(result.state, 'rock'), undefined)
})

test('step EAT consumes a PUSH target instead of pushing it', () => {
  // The eaten obstacle contributes result 0 — it is consumed where it
  // stands rather than pushed onward.
  const level: LevelData = {
    title: 'eat-over-push',
    width: 6,
    height: 5,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['baba', 'eat', 'rock']),
      ...ruleRow(20, 3, ['rock', 'is', 'push']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  assert.equal(baba?.x, 1)
  assert.equal(findObject(result.state, 'rock'), undefined)
})

test('step EAT cannot consume a SAFE target', () => {
  // `issafe` gates the eat special — a safe stop unit still blocks.
  const level: LevelData = {
    title: 'eat-safe-blocked',
    width: 6,
    height: 5,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['baba', 'eat', 'rock']),
      ...ruleRow(20, 3, ['rock', 'is', 'stop', 'and', 'safe']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  const rock = findObject(result.state, 'rock')
  assert.equal(baba?.x, 0)
  assert.equal(rock?.x, 1)
})

test('step EAT does not cross float layers', () => {
  // `floating(id,unitid)` must hold — a float eater ignores grounded prey.
  const level: LevelData = {
    title: 'eat-float-mismatch',
    width: 6,
    height: 6,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['baba', 'eat', 'rock']),
      ...ruleRow(20, 3, ['baba', 'is', 'float']),
      ...ruleRow(30, 4, ['rock', 'is', 'stop']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  const rock = findObject(result.state, 'rock')
  assert.equal(baba?.x, 0)
  assert.equal(rock?.x, 1)
})

test('step MOVE-driven eater consumes targets in batch movement', () => {
  // `keke is move` resolves through the batch engine — the same `eat`
  // special lets it enter and consume a `stop` target.
  const level: LevelData = {
    title: 'batch-eat-stop',
    width: 6,
    height: 5,
    items: [
      createItem(1, 'keke', 0, 0, false, 'right'),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['keke', 'is', 'move']),
      ...ruleRow(10, 2, ['keke', 'eat', 'rock']),
      ...ruleRow(20, 3, ['rock', 'is', 'stop']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  const keke = findObject(result.state, 'keke')
  assert.equal(keke?.x, 1)
  assert.equal(findObject(result.state, 'rock'), undefined)
})

test('step EAT EMPTY frees a stop empty cell', () => {
  // `empty is stop` walls off bare cells, but `x eat empty` sets the
  // empty pseudo-unit's `valid=false` — the eater walks straight in.
  const level: LevelData = {
    title: 'eat-empty-stop',
    width: 6,
    height: 5,
    items: [
      createItem(1, 'baba', 0, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['baba', 'eat', 'empty']),
      ...ruleRow(20, 3, ['empty', 'is', 'stop']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  assert.equal(baba?.x, 1)
})

test('step EAT NOT X spares the named object', () => {
  // `baba eat not rock`: the flag is consumed while the rock still
  // blocks with `stop`.
  const level: LevelData = {
    title: 'eat-not-rock',
    width: 6,
    height: 5,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'flag', 1, 0, false),
      createItem(3, 'rock', 2, 0, false),
      ...ruleRow(10, 1, ['baba', 'is', 'you']),
      ...ruleRow(20, 2, ['baba', 'eat', 'not', 'rock']),
      ...ruleRow(30, 3, ['rock', 'is', 'stop']),
    ],
  }
  let result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'flag'), undefined)
  result = step(result.state, 'right')
  const baba = findObject(result.state, 'baba')
  const rock = findObject(result.state, 'rock')
  assert.equal(baba?.x, 1)
  assert.equal(rock?.x, 2)
})
