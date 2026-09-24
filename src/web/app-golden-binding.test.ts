import assert from 'node:assert/strict'
import test from 'node:test'

import { parseLevel } from '../logic/parse-level.js'
import { bindGoldensToLevels } from './app-golden-binding.js'

import type { LevelData } from '../logic/types.js'

const level = (title: string, body: string): LevelData =>
  parseLevel(`title ${title}; size 4x3; ${body}`)

type TestGolden = {
  name: string
  level: LevelData
}

const golden = (name: string, level: LevelData): TestGolden => ({
  name,
  level,
})

const campaign = [
  level('ONE', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1'),
  level('TWO', 'Rock 0,0; Is 1,0; You 2,0; rock 0,1'),
  // Title twins: punctuation is stripped for matching, so both normalize
  // to the same key and only the layout can tell them apart.
  level('BRIDGE?', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1; flag 0,2'),
  level('BRIDGE', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1; rock 0,2'),
]

test('binding refuses a same-title recording whose layout diverged', () => {
  // 'TWO!' normalizes to level 1's title+size, but the extra Wall text
  // makes it a different board — after a level edit a stale recording
  // must not stay bound and offer a foreign solution.
  const recording = golden('g/0-0', level('TWO!', 'Rock 0,0; Is 1,0; You 2,0; rock 0,1; Wall 3,2'))
  const binding = bindGoldensToLevels([recording], campaign)

  assert.equal(binding.forLevelIndex(1), undefined)
  assert.equal(binding.forLevelIndex(0), undefined)
  assert.equal(binding.forLevelIndex(2), undefined)
})

test('binding uses the layout signature to break a title tie', () => {
  // 'BRIDGE' recorded under its twin's exact title: title hits are
  // ambiguous, the item set points at level 3 alone.
  const recording = golden('g/2-0', level('BRIDGE?', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1; rock 0,2'))
  const binding = bindGoldensToLevels([recording], campaign)

  assert.equal(binding.forLevelIndex(3), recording)
  assert.equal(binding.forLevelIndex(2), undefined)
})

test('binding falls back to the layout signature when the title changed entirely', () => {
  const recording = golden('g/3-0', level('RENAMED', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1; flag 0,2'))
  const binding = bindGoldensToLevels([recording], campaign)

  assert.equal(binding.forLevelIndex(2), recording)
})

test('binding leaves a title tie unresolved when the layout matches neither twin', () => {
  const recording = golden('g/4-0', level('BRIDGE', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1; text 0,2'))
  const binding = bindGoldensToLevels([recording], campaign)

  assert.equal(binding.forLevelIndex(2), undefined)
  assert.equal(binding.forLevelIndex(3), undefined)
})

test('a level with several recordings keeps the first golden', () => {
  const first = golden('g/0-0', level('ONE', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1'))
  const second = golden('g/0-1', level('ONE', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1'))
  const binding = bindGoldensToLevels([first, second], campaign)

  assert.equal(binding.forLevelIndex(0), first)
})

test('a golden carrying levelIndex wins its slot only while the layout agrees', () => {
  // The inferred binding lands first (the recorded layout matches level
  // 0 under a changed title); the solver-emitted pin claims index 0
  // because its recorded board is still that level's board.
  const inferred = golden('g/0-0', level('RENAMED', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1'))
  const pinned = {
    ...golden('g/9-9', level('ZERO', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1')),
    levelIndex: 0,
  }
  const binding = bindGoldensToLevels([inferred, pinned], campaign)

  assert.equal(binding.forLevelIndex(0), pinned)

  // A pin whose recorded layout diverged from the pinned level — the
  // board was edited after the solver ran — is stale and must not
  // evict a matching inference.
  const stalePinned = {
    ...golden('g/8-8', level('ZERO', 'keke 0,0')),
    levelIndex: 0,
  }
  const binding2 = bindGoldensToLevels([inferred, stalePinned], campaign)
  assert.equal(binding2.forLevelIndex(0), inferred)
})

test('forLevel resolves a recorded layout by identity or signature', () => {
  const recordedLevel = level('ONE', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1')
  const recording = golden('g/0-0', recordedLevel)
  const binding = bindGoldensToLevels([recording], campaign)

  // The store keeps the golden's own LevelData as customLevel during
  // playback — the same object resolves without any signature work.
  assert.equal(binding.forLevel(recordedLevel), recording)
  // A re-parsed copy of the same board still resolves through the
  // layout signature.
  assert.equal(
    binding.forLevel(level('ONE', 'Baba 0,0; Is 1,0; You 2,0; baba 0,1')),
    recording,
  )
  assert.equal(binding.forLevel(level('OTHER', 'Baba 1,1')), undefined)
})
