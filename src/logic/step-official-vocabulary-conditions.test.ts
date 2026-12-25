import assert from 'node:assert/strict'
import test from 'node:test'

import { createInitialState } from './state.js'
import { step } from './step.js'
import { createItem, findObject, ruleRow } from './step-official-vocabulary-fixtures.js'

import type { LevelData } from './types.js'

test('step NEXTTO matches orthogonal neighbours only', () => {
  // baba has a diagonal rock and no orthogonal one — nextto must not fire.
  const diagonal: LevelData = {
    title: 'nextto-diagonal',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 1, 0, false),
      createItem(2, 'rock', 2, 1, false),
      ...ruleRow(3, 2, ['baba', 'nextto', 'rock', 'is', 'you']),
    ],
  }
  let result = step(createInitialState(diagonal, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)

  const orthogonal: LevelData = {
    title: 'nextto-orthogonal',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 1, 0, false),
      createItem(2, 'rock', 2, 0, false),
      ...ruleRow(3, 2, ['baba', 'nextto', 'rock', 'is', 'you']),
    ],
  }
  result = step(createInitialState(orthogonal, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 2)
})

test('step WITHOUT fires only while the target is absent', () => {
  const withTarget: LevelData = {
    title: 'without-present',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 1, 0, false),
      createItem(2, 'rock', 4, 0, false),
      ...ruleRow(3, 2, ['baba', 'without', 'rock', 'is', 'you']),
    ],
  }
  let result = step(createInitialState(withTarget, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)

  const absent: LevelData = {
    title: 'without-absent',
    width: 6,
    height: 2,
    items: [
      createItem(1, 'baba', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'without', 'rock', 'is', 'you']),
    ],
  }
  result = step(createInitialState(absent, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 2)
})

test('step ABOVE scans the column below the subject', () => {
  // `baba above flag` means baba sits higher than a flag — the flag is
  // somewhere in the cells below baba.
  const level: LevelData = {
    title: 'above-scan',
    width: 6,
    height: 4,
    items: [
      createItem(1, 'baba', 1, 0, false),
      createItem(2, 'flag', 1, 3, false),
      createItem(9, 'wall', 3, 0, false), // above nothing
      ...ruleRow(3, 2, ['baba', 'above', 'flag', 'is', 'you']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 2)
})

test('step BELOW scans the column above the subject', () => {
  const level: LevelData = {
    title: 'below-scan',
    width: 6,
    height: 4,
    items: [
      createItem(1, 'baba', 1, 3, false),
      createItem(2, 'flag', 1, 0, false),
      ...ruleRow(3, 2, ['baba', 'below', 'flag', 'is', 'you']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 2)
})

test('step SEEING looks along the facing ray until a solid unit blocks sight', () => {
  // baba faces right; a flag three cells away is visible through empty
  // cells, but a stop wall between them hides it.
  const clear: LevelData = {
    title: 'seeing-clear',
    width: 7,
    height: 2,
    items: [
      createItem(1, 'baba', 0, 0, false, 'right'),
      createItem(2, 'flag', 4, 0, false),
      ...ruleRow(3, 1, ['baba', 'seeing', 'flag', 'is', 'you']),
    ],
  }
  let result = step(createInitialState(clear, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)

  const blocked: LevelData = {
    title: 'seeing-blocked',
    width: 8,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false, 'right'),
      createItem(2, 'flag', 4, 0, false),
      createItem(9, 'wall', 2, 0, false),
      ...ruleRow(3, 1, ['baba', 'seeing', 'flag', 'is', 'you']),
      ...ruleRow(20, 2, ['wall', 'is', 'stop']),
    ],
  }
  result = step(createInitialState(blocked, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 0)
})

test('step FACEDBY matches a neighbour looking back at the subject', () => {
  // rock left of baba faces right — it faces baba, so `baba facedby rock`
  // holds; a rock facing away does not count.
  const level: LevelData = {
    title: 'facedby',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 2, 0, false),
      createItem(2, 'rock', 1, 0, false, 'right'),
      createItem(9, 'wall', 4, 0, false),
      createItem(10, 'rock', 5, 0, false, 'right'), // faces away from wall
      ...ruleRow(3, 1, ['baba', 'facedby', 'rock', 'is', 'you']),
      ...ruleRow(20, 2, ['wall', 'facedby', 'rock', 'is', 'win']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 3)
})

test('step FEELING checks whether the subject currently holds the property', () => {
  // `baba feeling push is you` fires only while baba is push.
  const level: LevelData = {
    title: 'feeling',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(9, 'keke', 4, 0, false),
      ...ruleRow(3, 1, ['baba', 'feeling', 'push', 'is', 'you']),
      ...ruleRow(20, 2, ['baba', 'is', 'push']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)
})

test('step POWERED requires a live power source', () => {
  const unpowered: LevelData = {
    title: 'powered-off',
    width: 6,
    height: 2,
    items: [
      createItem(1, 'baba', 0, 0, false),
      ...ruleRow(3, 1, ['powered', 'baba', 'is', 'you']),
    ],
  }
  let result = step(createInitialState(unpowered, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 0)

  const powered: LevelData = {
    title: 'powered-on',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(9, 'cog', 5, 0, false),
      ...ruleRow(3, 1, ['powered', 'baba', 'is', 'you']),
      ...ruleRow(20, 2, ['cog', 'is', 'power']),
    ],
  }
  result = step(createInitialState(powered, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)
})

test('step POWERED skips a self-referencing power rule', () => {
  // `powered bolt is power` is the only power rule: official testcond
  // marks a rule's conds in checkedconds at entry, so the candidate is
  // skipped inside its own powered scan — no unbounded recursion, and a
  // rule cannot source its own power (the [352] ELECTRICITY sweep crash).
  const selfRef: LevelData = {
    title: 'powered-self-ref',
    width: 8,
    height: 4,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'flag', 1, 0, false),
      createItem(9, 'bolt', 5, 0, false),
      ...ruleRow(3, 2, ['baba', 'is', 'you']),
      ...ruleRow(20, 2, ['powered', 'bolt', 'is', 'power'], 4),
      ...ruleRow(30, 3, ['powered', 'flag', 'is', 'win']),
    ],
  }
  const result = step(createInitialState(selfRef, 0), 'right')
  assert.equal(result.state.status, 'playing')
  assert.equal(
    (findObject(result.state, 'bolt') as { props?: string[] })?.props?.includes(
      'power',
    ),
    false,
  )

  // With a real source the chain still resolves: `cog is power` powers
  // the bolt rule, so `powered flag is win` fires.
  const sourced: LevelData = {
    ...selfRef,
    title: 'powered-self-ref-sourced',
    items: [
      ...selfRef.items,
      createItem(8, 'cog', 6, 0, false),
      ...ruleRow(40, 3, ['cog', 'is', 'power'], 5),
    ],
  }
  const won = step(createInitialState(sourced, 0), 'right')
  assert.equal(won.state.status, 'win')
})

test('step IDLE grants the rule only on wait turns', () => {
  const level: LevelData = {
    title: 'idle',
    width: 6,
    height: 3,
    items: [
      createItem(9, 'keke', 3, 0, false),
      createItem(10, 'baba', 0, 2, false),
      ...ruleRow(3, 1, ['idle', 'keke', 'is', 'you']),
      ...ruleRow(20, 2, ['baba', 'is', 'you']).map((item) => ({
        ...item,
        x: item.x + 2,
      })),
    ],
  }
  // keke only holds `you` while the input is a wait: after a directional
  // step it has no `you`, after a wait it does.
  const state = createInitialState(level, 0)
  const afterMove = step(state, 'right')
  const kekeAfterMove = findObject(afterMove.state, 'keke')
  assert.equal(
    (kekeAfterMove as { props?: string[] })?.props?.includes('you'),
    false,
  )
  const afterWait = step(afterMove.state, null)
  const kekeAfterWait = findObject(afterWait.state, 'keke')
  assert.equal(
    (kekeAfterWait as { props?: string[] })?.props?.includes('you'),
    true,
  )
})

test('step OFTEN and SELDOM rolls are deterministic within a turn', () => {
  const level: LevelData = {
    title: 'often-deterministic',
    width: 7,
    height: 2,
    items: [
      createItem(1, 'baba', 0, 0, false),
      ...ruleRow(3, 1, ['often', 'baba', 'is', 'you']),
    ],
  }
  const first = step(createInitialState(level, 0), 'right')
  const second = step(createInitialState(level, 0), 'right')
  assert.deepEqual(
    first.state.items.map((item) => `${item.id}:${item.x},${item.y}`),
    second.state.items.map((item) => `${item.id}:${item.x},${item.y}`),
  )
})
