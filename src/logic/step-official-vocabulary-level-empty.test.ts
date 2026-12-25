import assert from 'node:assert/strict'
import test from 'node:test'

import { createInitialState } from './state.js'
import { step } from './step.js'
import { createItem, findObject, ruleRow } from './step-official-vocabulary-fixtures.js'

import type { LevelData, LevelItem } from './types.js'

test('step LEVEL IS WIN wins when a you unit touches the border', () => {
  const level: LevelData = {
    title: 'level-win',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 0, 1, false),
      ...ruleRow(3, 2, ['baba', 'is', 'you']),
      ...ruleRow(10, 3, ['level', 'is', 'win']),
    ],
  }
  // Pressing left keeps baba pinned to the left edge — the win contact.
  const result = step(createInitialState(level, 0), 'left')
  assert.equal(result.state.status, 'win')
})

test('step LEVEL IS WIN wins with a you unit anywhere (global contact)', () => {
  // Officially the level entity touches the whole room — `level is win`
  // plus any live `you` wins regardless of position.
  const level: LevelData = {
    title: 'level-win-mid',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 2, 2, false),
      ...ruleRow(3, 0, ['baba', 'is', 'you']),
      ...ruleRow(10, 3, ['level', 'is', 'win']),
    ],
  }
  const result = step(createInitialState(level, 0), 'left')
  assert.equal(result.state.status, 'win')
})

test('step LEVEL IS DEFEAT kills a you unit on the border', () => {
  const level: LevelData = {
    title: 'level-defeat',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 4, 1, false),
      ...ruleRow(3, 0, ['baba', 'is', 'you']),
      ...ruleRow(10, 3, ['level', 'is', 'defeat']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba'), undefined)
  assert.equal(result.state.status, 'lose')
})

test('step LEVEL IS HOT melts and LEVEL IS OPEN unlocks at the border', () => {
  const level: LevelData = {
    title: 'level-hot-open',
    width: 7,
    height: 4,
    items: [
      createItem(1, 'baba', 2, 2, false),
      createItem(2, 'ice', 0, 0, false),
      createItem(3, 'door', 6, 3, false),
      ...ruleRow(4, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['ice', 'is', 'melt']),
      ...ruleRow(14, 2, ['door', 'is', 'shut']),
      ...ruleRow(20, 3, ['level', 'is', 'hot']),
      ...ruleRow(24, 3, ['level', 'is', 'open']),
    ],
  }
  const result = step(createInitialState(level, 0), 'left')
  // Border ice melts against the hot frame; border door unlocks.
  assert.equal(findObject(result.state, 'ice'), undefined)
  assert.equal(findObject(result.state, 'door'), undefined)
  // Baba in the middle is untouched.
  assert.notEqual(findObject(result.state, 'baba'), undefined)
})

test('step LEVEL IS HOLD pins border units but leaves inner ones free', () => {
  const level: LevelData = {
    title: 'level-hold',
    width: 5,
    height: 5,
    items: [
      createItem(1, 'baba', 0, 2, false),
      createItem(2, 'keke', 2, 3, false),
      ...ruleRow(4, 0, ['baba', 'is', 'you'], 1),
      ...ruleRow(8, 2, ['keke', 'is', 'move'], 1),
      ...ruleRow(12, 4, ['level', 'is', 'hold'], 1),
    ],
  }
  const result = step(createInitialState(level, 0), 'down')
  // Baba hugs the frame with a clear cell below — only the hold pin can
  // stop the move.
  assert.equal(findObject(result.state, 'baba')?.y, 2)
  // Keke (auto-moving right from (2,3)) is off the frame and moves freely.
  assert.equal(findObject(result.state, 'keke')?.x, 3)
})

test('step LEVEL IS FLOAT moves the border contact onto the float layer', () => {
  const base = (): LevelData => ({
    title: 'level-float-defeat',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 4, 1, false),
      ...ruleRow(3, 0, ['baba', 'is', 'you']),
      ...ruleRow(7, 0, ['baba', 'is', 'float']),
      ...ruleRow(11, 3, ['level', 'is', 'defeat']),
      ...ruleRow(15, 3, ['level', 'is', 'float']),
    ],
  })
  // Floating you on the frame contacts the floating level → dies.
  const floating = step(createInitialState(base(), 0), 'right')
  assert.equal(findObject(floating.state, 'baba'), undefined)

  const grounded: LevelData = {
    title: 'level-float-defeat-grounded',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 4, 1, false),
      ...ruleRow(3, 0, ['baba', 'is', 'you']),
      ...ruleRow(10, 3, ['level', 'is', 'defeat']),
      ...ruleRow(14, 3, ['level', 'is', 'float']),
    ],
  }
  // Grounded you on the frame does not touch the floating level → lives.
  const result = step(createInitialState(grounded, 0), 'right')
  assert.notEqual(findObject(result.state, 'baba'), undefined)
})

test('step EMPTY IS YOU pushes units standing in front of empty cells', () => {
  const level: LevelData = {
    title: 'empty-you-push',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 1, 1, false),
      createItem(2, 'keke', 3, 2, false),
      ...ruleRow(4, 0, ['baba', 'is', 'push']),
      ...ruleRow(8, 3, ['empty', 'is', 'you']),
    ],
  }
  // Pressing right: the empty cell at (0,1) pushes baba right.
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 2)
  // Keke is not pushable — the empty cell next to it cannot move it.
  assert.equal(findObject(result.state, 'keke')?.x, 3)
})

test('step EMPTY IS YOU + EMPTY IS SWAP trades places with occupants', () => {
  const level: LevelData = {
    title: 'empty-you-swap',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 1, 1, false),
      ...ruleRow(3, 0, ['empty', 'is', 'you']),
      ...ruleRow(7, 3, ['empty', 'is', 'swap']),
    ],
  }
  // Pressing right: the empty cell at (0,1) swaps with baba at (1,1) —
  // the occupant slides opposite to the input direction.
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 0)
})

test('step conditional reversed EMPTY control works without a real YOU unit', () => {
  const level: LevelData = {
    title: 'conditional-empty-you-reverse',
    width: 8,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 2, false),
      createItem(2, 'rock', 5, 2, false),
      ...ruleRow(3, 0, ['empty', 'near', 'rock', 'is', 'you']),
      ...ruleRow(8, 4, ['empty', 'is', 'reverse']),
      ...ruleRow(11, 5, ['baba', 'is', 'push']),
    ],
  }
  const before = createInitialState(level, 0)
  const snapshot = structuredClone(before)
  // The empty cell at (4,2) is near rock and pushes left on right input.
  const active = step(before, 'right')
  assert.equal(findObject(active.state, 'baba')?.x, 2)
  assert.deepEqual(before, snapshot)

  const noRock = createInitialState({
    ...level,
    items: level.items.filter((item) => item.id !== 2),
  }, 0)
  const inactive = step(noRock, 'right')
  assert.equal(findObject(inactive.state, 'baba')?.x, 3)
  assert.equal(inactive.changed, false)
})

test('step EMPTY IS MOVE pushes units in the emptydir direction', () => {
  const level: LevelData = {
    title: 'empty-move',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 1, 1, false),
      ...ruleRow(3, 0, ['baba', 'is', 'push']),
      ...ruleRow(7, 2, ['empty', 'is', 'move']),
      ...ruleRow(11, 3, ['empty', 'is', 'right']),
    ],
  }
  // No input needed: the empty cell left of baba pushes it right.
  const result = step(createInitialState(level, 0), 'down')
  assert.equal(findObject(result.state, 'baba')?.x, 2)
})

test('step EMPTY IS MOVE without a direction rule does nothing', () => {
  const level: LevelData = {
    title: 'empty-move-nodir',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 1, 1, false),
      ...ruleRow(3, 0, ['baba', 'is', 'push']),
      ...ruleRow(7, 3, ['empty', 'is', 'move']),
    ],
  }
  const result = step(createInitialState(level, 0), 'down')
  assert.equal(findObject(result.state, 'baba')?.x, 1)
})

// Rule text must sit off the border too — the frame counts every unit.
const innerRow = (
  startId: number,
  x: number,
  y: number,
  words: string[],
): LevelItem[] =>
  words.map((word, index) => createItem(startId + index, word, x + index, y, true))

test('step LEVEL IS WEAK destroys the level on border contact', () => {
  const level: LevelData = {
    title: 'level-weak',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 0, 2, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['level', 'is', 'weak']),
    ],
  }
  const result = step(createInitialState(level, 0), 'left')
  assert.equal(findObject(result.state, 'baba'), undefined)
  assert.equal(result.state.status, 'lose')
})

test('step LEVEL IS WEAK destroys the level while any unit exists', () => {
  // Officially `level is weak` destroys the room the moment any unit on
  // its float layer exists — including the rule text itself — so the
  // unconditional rule always self-destructs (official levels only ever
  // use it conditionally, e.g. `without`).
  const level: LevelData = {
    title: 'level-weak-mid',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['level', 'is', 'weak']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.equal(result.state.status, 'lose')
})

test('step LEVEL IS WEAK WITHOUT stays alive while the unit exists', () => {
  // `level is weak without flag`: flag on the board suppresses the rule
  // (official `testcond` — `without` checks the whole map).
  const level: LevelData = {
    title: 'level-weak-without',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'flag', 5, 3, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['level', 'without', 'flag', 'is', 'weak']),
    ],
  }
  const alive = step(createInitialState(level, 0), 'up')
  assert.notEqual(findObject(alive.state, 'baba'), undefined)
  assert.equal(alive.state.status, 'playing')
})

test('step LEVEL ON IS NOT vetoes the prop across the whole frame', () => {
  // `level on rock is not weak` holds at the rock's edge cell — and the
  // level entity spans the whole frame, so the veto applies to the
  // entity, not just that contact point: the unconditional
  // `level is weak` cannot re-assert itself at rock-free edges.
  // (Rule rows hug the bottom edge so baba's move never shoves a word
  // into the `baba is you` row and rewrites it.)
  const level: LevelData = {
    title: 'level-weak-veto',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'rock', 5, 0, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['level', 'is', 'weak']),
      ...innerRow(12, 1, 5, ['level', 'on', 'rock', 'is', 'not', 'weak']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.notEqual(findObject(result.state, 'baba'), undefined)
  assert.equal(result.state.status, 'playing')
})

test('step LEVEL WITHOUT IS NOT vetoes at every border cell', () => {
  // `level on rock is weak` fires at the rock's edge cell, but
  // `level without flag is not weak` is a board-wide verdict — its veto
  // is not local to the (0,0) contact cell.
  const level: LevelData = {
    title: 'level-weak-without-veto',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'rock', 5, 0, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['level', 'on', 'rock', 'is', 'weak']),
      ...innerRow(13, 1, 5, ['level', 'without', 'flag', 'is', 'not', 'weak']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.notEqual(findObject(result.state, 'baba'), undefined)
  assert.equal(result.state.status, 'playing')
})

test('step LEVEL IS YOU scrolls the room offset without moving units', () => {
  const level: LevelData = {
    title: 'level-you-scroll',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      ...innerRow(3, 1, 1, ['level', 'is', 'you']),
    ],
  }
  const initial = createInitialState(level, 0)
  const result = step(initial, 'right')
  // The room scrolled one cell right; logical positions stay put and
  // mapdir (levelDir) now faces right.
  assert.equal(result.state.levelOffset?.x, 1)
  assert.equal(result.state.levelOffset?.y, 0)
  assert.equal(result.state.levelDir, 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 3)
  // Second scroll wraps the offset around the board width.
  let state = result.state
  for (let i = 0; i < 6; i += 1) state = step(state, 'right').state
  assert.equal(state.levelOffset?.x, 0)
})

test('step LEVEL IS STILL blocks the scroll; MOVE rides the level dir', () => {
  const level: LevelData = {
    title: 'level-still',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      ...innerRow(3, 1, 1, ['level', 'is', 'you']),
      ...innerRow(7, 1, 4, ['level', 'is', 'still']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(result.state.levelOffset, undefined)

  const moving: LevelData = {
    title: 'level-move',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      ...innerRow(3, 1, 1, ['level', 'is', 'move']),
      ...innerRow(7, 1, 4, ['level', 'is', 'left']),
    ],
  }
  // `level is left` faces the room left; `level is move` scrolls along it.
  const rolled = step(createInitialState(moving, 0), 'right')
  assert.equal(rolled.state.levelDir, 'left')
  assert.equal(rolled.state.levelOffset?.x, 6)
})

test('step LEVEL IS DEFEAT kills you units anywhere (global contact)', () => {
  // Officially `level is defeat` is global — the level entity touches
  // every unit on its float layer, not just border ones.
  const level: LevelData = {
    title: 'level-defeat-global',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'keke', 5, 4, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['keke', 'is', 'you']),
      ...innerRow(12, 3, 4, ['level', 'is', 'defeat']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.equal(findObject(result.state, 'baba'), undefined)
  assert.equal(findObject(result.state, 'keke'), undefined)
  assert.equal(result.state.status, 'lose')
})

test('step LEVEL IS YOU + X IS DEFEAT destroys the level', () => {
  // The level-as-you touches every defeat source on the board.
  const level: LevelData = {
    title: 'level-you-defeat',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'skull', 5, 4, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['skull', 'is', 'defeat']),
      ...innerRow(12, 3, 5, ['level', 'is', 'you']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.equal(result.state.status, 'lose')
})

test('step LEVEL IS YOU + X IS WIN wins without contact', () => {
  const level: LevelData = {
    title: 'level-you-win',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'flag', 5, 4, false),
      ...innerRow(3, 1, 1, ['flag', 'is', 'win']),
      ...innerRow(7, 1, 4, ['level', 'is', 'you']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.equal(result.state.status, 'win')
})

test('step LEVEL EAT X swallows every matching unit', () => {
  const level: LevelData = {
    title: 'level-eat',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'rock', 5, 4, false),
      createItem(3, 'rock', 1, 4, false),
      ...innerRow(4, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(8, 1, 4, ['level', 'eat', 'rock']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.equal(
    result.state.items.filter((i) => i.name === 'rock' && !i.isText).length,
    0,
  )
  assert.notEqual(findObject(result.state, 'baba'), undefined)
  assert.equal(result.state.status, 'playing')
})

test('step X EAT LEVEL destroys the room', () => {
  const level: LevelData = {
    title: 'eat-level',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      ...innerRow(3, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(7, 1, 4, ['baba', 'eat', 'level']),
    ],
  }
  const result = step(createInitialState(level, 0), 'up')
  assert.equal(result.state.status, 'lose')
})

test('step LEVEL IS SHIFT moves every unit along levelDir', () => {
  const level: LevelData = {
    title: 'level-shift',
    width: 7,
    height: 6,
    items: [
      createItem(1, 'baba', 3, 3, false),
      createItem(2, 'rock', 5, 4, false),
      ...innerRow(4, 1, 1, ['baba', 'is', 'you']),
      ...innerRow(8, 1, 4, ['level', 'is', 'shift']),
    ],
  }
  // No input: the default mapdir is down, so both units slide down.
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'baba')?.y, 4)
  assert.equal(findObject(result.state, 'rock')?.y, 5)
})
