import assert from 'node:assert/strict'
import test from 'node:test'

import { createInitialState } from './state.js'
import { step } from './step.js'
import { createItem, findObject, ruleRow } from './step-official-vocabulary-fixtures.js'

import type { LevelData } from './types.js'

test('step WORD object contributes its noun to rule text', () => {
  // A word-baba standing before `is win` forms `baba is win`.
  const level: LevelData = {
    title: 'word-object',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'is', 1, 0, true),
      createItem(3, 'win', 2, 0, true),
      createItem(9, 'keke', 0, 1, false),
      ...ruleRow(4, 2, ['baba', 'is', 'word']),
      ...ruleRow(10, 1, ['keke', 'is', 'you']).map((item) => ({
        ...item,
        y: 1,
        x: item.x + 2,
      })),
    ],
  }
  const state = createInitialState(level, 0)
  const result = step(state, 'right')
  // keke (you) moves right onto... actually assert the rule formed: baba
  // gained `win` — stepping keke onto baba's row is complex; instead check
  // that baba now holds win and the level completes when keke shares the
  // cell? Simpler: baba is win + baba is word — baba itself is not you, so
  // assert the rule list contains `baba is win`.
  const formed = result.state.rules.some(
    (rule) =>
      rule.subject === 'baba' && rule.kind === 'is-property' && rule.object === 'win',
  )
  assert.equal(formed, true)
})

test('step STILL object cannot be pushed', () => {
  const level: LevelData = {
    title: 'still-block',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['rock', 'is', 'push', 'and', 'still']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 0)
  assert.equal(findObject(result.state, 'rock')?.x, 1)
})

test('step SAFE object survives sink', () => {
  const level: LevelData = {
    title: 'safe-sink',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'water', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['water', 'is', 'sink', 'and', 'safe']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  // baba sank into the water and is gone; the safe water survives.
  assert.equal(findObject(result.state, 'water')?.x, 1)
  assert.equal(findObject(result.state, 'baba'), undefined)
  assert.equal(result.state.status, 'lose')
})

test('step BROKEN object does not move under you', () => {
  const level: LevelData = {
    title: 'broken-you',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(9, 'keke', 0, 2, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you', 'and', 'broken']),
      ...ruleRow(20, 2, ['keke', 'is', 'you']).map((item) => ({
        ...item,
        x: item.x + 2,
      })),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 0)
  assert.equal(findObject(result.state, 'keke')?.x, 1)
})

test('step 3D and YOU2 objects move like you', () => {
  const level: LevelData = {
    title: 'you-layers',
    width: 7,
    height: 4,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'keke', 0, 1, false),
      ...ruleRow(3, 2, ['baba', 'is', '3d']),
      ...ruleRow(10, 3, ['keke', 'is', 'you2']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)
  assert.equal(findObject(result.state, 'keke')?.x, 1)
})

test('step BONUS is picked up on you-touch without winning', () => {
  const level: LevelData = {
    title: 'bonus-pickup',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'star', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['star', 'is', 'bonus']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(result.state.status, 'playing')
  assert.equal(findObject(result.state, 'baba')?.x, 1)
  assert.equal(findObject(result.state, 'star'), undefined)
})

test('step BONUS deletes a you unit that is itself bonus', () => {
  // Official `findtype(b, x, y, 0)` does not exclude the scanning unit:
  // a `you`+`bonus` unit finds itself, floating(self, self) passes, and
  // it is removed by its own pickup.
  const level: LevelData = {
    title: 'bonus-self-pickup',
    width: 6,
    height: 4,
    items: [
      createItem(1, 'baba', 0, 0, false),
      ...ruleRow(3, 2, ['baba', 'is', 'you']),
      ...ruleRow(10, 3, ['baba', 'is', 'bonus']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba'), undefined)
})

test('step END and DONE complete the level on you-touch', () => {
  const endLevel: LevelData = {
    title: 'end-touch',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'flag', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['flag', 'is', 'end']),
    ],
  }
  assert.equal(step(createInitialState(endLevel, 0), 'right').state.status, 'win')

  const doneLevel: LevelData = {
    title: 'done-touch',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'flag', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['flag', 'is', 'done']),
    ],
  }
  assert.equal(
    step(createInitialState(doneLevel, 0), 'right').state.status,
    'win',
  )
})

test('step PHANTOM object lets you walk through', () => {
  const level: LevelData = {
    title: 'phantom-passthrough',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'wall', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['wall', 'is', 'stop', 'and', 'phantom']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'baba')?.x, 1)
})

test('step LOCKEDRIGHT blocks movement right but not other directions', () => {
  const level: LevelData = {
    title: 'locked-right',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 2, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you', 'and', 'lockedright']),
    ],
  }
  const right = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(right.state, 'baba')?.x, 2)
  const left = step(createInitialState(level, 0), 'left')
  assert.equal(findObject(left.state, 'baba')?.x, 1)
})

test('step FALLUP rises until blocked', () => {
  const level: LevelData = {
    title: 'fall-up',
    width: 5,
    height: 4,
    items: [
      createItem(1, 'baba', 4, 3, false),
      ...ruleRow(3, 0, ['baba', 'is', 'fallup']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'baba')?.y, 0)
})

test('step AUTO moves without direction input', () => {
  const level: LevelData = {
    title: 'auto-move',
    width: 6,
    height: 2,
    items: [
      createItem(1, 'baba', 0, 0, false, 'right'),
      ...ruleRow(3, 1, ['baba', 'is', 'auto']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'baba')?.x, 1)
})

test('step TURN rotates facing each step', () => {
  const level: LevelData = {
    title: 'turn-rotate',
    width: 6,
    height: 2,
    items: [
      createItem(1, 'baba', 0, 0, false, 'up'),
      ...ruleRow(3, 1, ['baba', 'is', 'turn']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'baba')?.dir, 'right')
})

test('step BOOM destroys its neighbourhood', () => {
  const level: LevelData = {
    title: 'boom',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'skull', 3, 0, false),
      createItem(3, 'rock', 4, 1, false),
      createItem(4, 'wall', 4, 0, false),
      ...ruleRow(5, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['skull', 'is', 'boom']),
      // Officially dim = rule count - 1: a second `skull is boom`
      // instance widens the blast to the 3x3 neighbourhood.
      ...ruleRow(20, 2, ['skull', 'is', 'boom'], 4),
    ],
  }
  // skull is boom — it detonates immediately, taking its neighbours.
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'skull'), undefined)
  assert.equal(findObject(result.state, 'rock'), undefined)
  assert.equal(findObject(result.state, 'wall'), undefined)
  assert.equal(findObject(result.state, 'baba')?.x, 0)
})

test('step GROUP2 membership works like group', () => {
  const level: LevelData = {
    title: 'group2',
    width: 7,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'rock', 4, 0, false),
      ...ruleRow(3, 1, ['rock', 'is', 'group2']),
      ...ruleRow(10, 2, ['baba', 'is', 'you']),
      // baba nextto group2 — rock is a member, but too far to matter;
      // check the noun resolves by making group2 pushable.
      ...ruleRow(20, 2, ['group2', 'is', 'push']).map((item, i) => ({
        ...item,
        id: 30 + i,
        x: item.x + 4,
      })),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  // baba walks right; rock (group2 + push) is pushed when reached — take
  // two more steps.
  const two = step(result.state, 'right')
  const three = step(two.state, 'right')
  const four = step(three.state, 'right')
  assert.equal(findObject(four.state, 'rock')?.x, 5)
  assert.equal(findObject(four.state, 'baba')?.x, 4)
})

test('step MIMIC copies the target subject rules and MIMIC NOT blocks it', () => {
  const level: LevelData = {
    title: 'mimic-copy',
    width: 6,
    height: 4,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'keke', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['flag', 'is', 'push']),
      ...ruleRow(20, 3, ['keke', 'mimic', 'flag']),
    ],
  }
  // `flag is push` copies onto keke — baba pushes it.
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(findObject(result.state, 'keke')?.x, 2)

  const protectedLevel: LevelData = {
    title: 'mimic-protected',
    width: 6,
    height: 4,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'keke', 1, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'you']),
      ...ruleRow(10, 2, ['flag', 'is', 'push']),
      ...ruleRow(20, 3, ['keke', 'mimic', 'not', 'flag']),
    ],
  }
  // Protected keke never gains push — baba steps onto its cell (no
  // push/stop to collide with) and keke stays put.
  const blocked = step(createInitialState(protectedLevel, 0), 'right')
  assert.equal(findObject(blocked.state, 'keke')?.x, 1)
  assert.equal(findObject(blocked.state, 'baba')?.x, 1)
  assert.equal(
    (findObject(blocked.state, 'keke') as { props?: string[] })?.props?.includes(
      'push',
    ),
    false,
  )
})

test('step BECOME transforms and same-name become never vetoes is-transforms', () => {
  const level: LevelData = {
    title: 'become-transform',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      ...ruleRow(3, 1, ['baba', 'become', 'keke']),
    ],
  }
  const result = step(createInitialState(level, 0), null)
  assert.equal(findObject(result.state, 'baba'), undefined)
  assert.equal(findObject(result.state, 'keke')?.x, 0)

  const noVeto: LevelData = {
    title: 'become-no-veto',
    width: 6,
    height: 4,
    items: [
      createItem(1, 'keke', 0, 0, false),
      ...ruleRow(3, 1, ['keke', 'become', 'keke']),
      ...ruleRow(10, 2, ['keke', 'is', 'rock']),
    ],
  }
  const transformed = step(createInitialState(noVeto, 0), null)
  assert.equal(findObject(transformed.state, 'keke'), undefined)
  assert.equal(findObject(transformed.state, 'rock')?.x, 0)
})

test('step REVERT transforms the entity back to its original kind', () => {
  const level: LevelData = {
    title: 'revert',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      ...ruleRow(3, 1, ['baba', 'is', 'keke']),
      ...ruleRow(10, 2, ['keke', 'is', 'revert']),
    ],
  }
  // The official engine runs conversion() only inside movecommand, so
  // `baba is keke` first fires on step 1 (keke keeps ogname=baba), then
  // `keke is revert` fires on step 2 — the two-rule oscillation.
  const first = step(createInitialState(level, 0), null)
  assert.equal(findObject(first.state, 'keke')?.x, 0)
  assert.equal(findObject(first.state, 'baba'), undefined)
  const second = step(first.state, null)
  assert.equal(findObject(second.state, 'baba')?.x, 0)
  assert.equal(findObject(second.state, 'keke'), undefined)
})

test('step PLAY parses as an inert audio verb and WRITE emits letter text', () => {
  const level: LevelData = {
    title: 'play-write',
    width: 6,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      ...ruleRow(3, 1, ['piano', 'play', 'c']),
      ...ruleRow(10, 2, ['baba', 'write', 'a']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  assert.equal(
    result.state.rules.some(
      (rule) => rule.kind === 'play' && rule.object === 'c',
    ),
    true,
  )
  const letter = result.state.items.find(
    (item) => item.isText && item.name === 'a',
  )
  assert.notEqual(letter, undefined)
})

test('step WORD object stays a soft obstacle — text slides in without pushing it', () => {
  // Officially `x is word` grants the noun role in rules only; it does not
  // make the unit pushable. A pushed text stacks onto the word unit when
  // the word unit itself cannot vacate the cell (Metacognition step 31).
  const level: LevelData = {
    title: 'word-soft',
    width: 6,
    height: 4,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'is', 1, 0, true),
      createItem(3, 'keke', 2, 0, false),
      createItem(4, 'wall', 3, 0, false),
      ...ruleRow(10, 1, ['baba', 'is', 'you']),
      ...ruleRow(20, 2, ['keke', 'is', 'word']),
      ...ruleRow(30, 3, ['wall', 'is', 'stop']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  // baba pushes `is` into keke's cell: keke is soft (word only), so `is`
  // slides in and stacks — nothing is pushed onward.
  const baba = findObject(result.state, 'baba')
  const keke = findObject(result.state, 'keke')
  const isText = result.state.items.find((item) => item.isText && item.name === 'is')
  assert.equal(baba?.x, 1)
  assert.equal(isText?.x, 2)
  assert.equal(keke?.x, 2)
})

test('step WORD object does not block a mover walking onto its cell', () => {
  const level: LevelData = {
    title: 'word-walkable',
    width: 4,
    height: 3,
    items: [
      createItem(1, 'baba', 0, 0, false),
      createItem(2, 'keke', 1, 0, false),
      ...ruleRow(10, 1, ['baba', 'is', 'you']),
      ...ruleRow(20, 2, ['keke', 'is', 'word']),
    ],
  }
  const result = step(createInitialState(level, 0), 'right')
  const baba = findObject(result.state, 'baba')
  const keke = findObject(result.state, 'keke')
  assert.equal(baba?.x, 1)
  assert.equal(keke?.x, 1)
})
