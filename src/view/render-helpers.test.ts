import assert from 'node:assert/strict'
import test from 'node:test'

import { parseLevel } from '../logic/parse-level.js'
import { createInitialState } from '../logic/state.js'

import { renderRules } from './render-helpers.js'

const rulesFor = (text: string) =>
  createInitialState(
    parseLevel(`title T; size 6x4; baba 0,0; rock 1,0; flag 2,0; ${text}`),
    0,
  ).rules

test('renderRules keeps whole-condition and object negation on opposite sides', () => {
  const rules = [
    ...rulesFor('Baba 0,2; On 1,2; Not 2,2; Rock 3,2; Is 4,2; Win 5,2'),
    ...rulesFor('Baba 0,3; Not 1,3; On 2,3; Rock 3,3; Is 4,3; Win 5,3'),
  ]
  const lines = renderRules([...rules])
  assert.ok(lines.includes('BABA ON NOT ROCK IS WIN'))
  assert.ok(lines.includes('BABA NOT ON ROCK IS WIN'))
})

test('renderRules renders negated facing and prefix conditions', () => {
  const lines = renderRules([
    ...rulesFor('Baba 0,2; Not 1,2; Facing 2,2; Left 3,2; Is 4,2; Win 5,2'),
    ...rulesFor('Not 0,3; Idle 1,3; Baba 2,3; Is 3,3; Win 4,3'),
  ])
  assert.ok(lines.includes('BABA NOT FACING LEFT IS WIN'))
  assert.ok(lines.includes('BABA NOT IDLE IS WIN'))
})

test('renderRules expands composite and conditions from mimic copies', () => {
  const lines = renderRules([
    {
      subject: 'baba' as never,
      object: 'win' as never,
      kind: 'is-property',
      condition: {
        kind: 'and',
        conditions: [
          { kind: 'on', object: 'rock' as never },
          { kind: 'near', object: 'flag' as never, negated: true },
        ],
      },
    },
  ])
  assert.deepEqual(lines, ['BABA (ON ROCK AND NOT NEAR FLAG) IS WIN'])
})
