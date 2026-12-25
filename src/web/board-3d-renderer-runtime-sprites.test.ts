import assert from 'node:assert/strict'
import test from 'node:test'

import { createContainer, createNode, createRuntime } from './board-3d-renderer-runtime-fixtures.js'

import type { EntityNode } from './board-3d-node-types.js'

test('board-3d runtime drives sprite frames on the slow timer without holding RAF', () => {
  const callbacks: FrameRequestCallback[] = []
  const timers: Array<() => void> = []
  const renders: number[] = []
  const advances: number[] = []
  const runtime = createRuntime({
    composerRender: () => {
      renders.push(1)
    },
    applyNodePoseStep: () => ({
      animating: false,
      finishedLeaving: false,
    }),
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
    advanceSpriteFrames: (frameIx) => {
      advances.push(frameIx)
      return 2
    },
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: () => undefined,
  })
  const container = createContainer()

  runtime.mount(container)
  assert.equal(timers.length, 1)
  assert.equal(callbacks.length, 1)

  const mountTick = callbacks.shift()
  assert.ok(mountTick)
  mountTick(16)
  assert.equal(renders.length, 1)
  assert.equal(callbacks.length, 0)

  const realNow = performance.now
  performance.now = () => 0
  try {
    timers[0]!()
  } finally {
    performance.now = realNow
  }

  assert.equal(advances.length, 1)
  assert.equal(callbacks.length, 1)
  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)
  assert.equal(renders.length, 2)
  assert.equal(callbacks.length, 0)
})

test('board-3d runtime poses idle-stretch nodes on the slow timer without sprite frames', () => {
  const callbacks: FrameRequestCallback[] = []
  const timers: Array<() => void> = []
  const node = createNode()
  node.idleStretch = true
  const nodes = new Map<number, EntityNode>([[1, node]])
  const runtime = createRuntime({
    nodes,
    applyNodePoseStep: () => ({
      animating: false,
      finishedLeaving: false,
    }),
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
    advanceSpriteFrames: () => 0,
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: () => undefined,
  })
  const container = createContainer()

  runtime.mount(container)
  const mountTick = callbacks.shift()
  assert.ok(mountTick)
  mountTick(16)
  assert.equal(callbacks.length, 0)

  const realNow = performance.now
  performance.now = () => 0
  try {
    timers[0]!()
  } finally {
    performance.now = realNow
  }

  assert.equal(callbacks.length, 1)
})

test('board-3d runtime re-poses float-bob nodes on the slow timer without sprite frames', () => {
  const callbacks: FrameRequestCallback[] = []
  const timers: Array<() => void> = []
  let poseCalls = 0
  const node = createNode()
  node.idleFloat = true
  const nodes = new Map<number, EntityNode>([[1, node]])
  const runtime = createRuntime({
    nodes,
    applyNodePoseStep: () => {
      poseCalls += 1
      return { animating: false, finishedLeaving: false }
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
    advanceSpriteFrames: () => 0,
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: () => undefined,
  })
  const container = createContainer()

  runtime.mount(container)
  const mountTick = callbacks.shift()
  assert.ok(mountTick)
  mountTick(16)
  assert.equal(poseCalls, 1)
  assert.equal(callbacks.length, 0)

  const realNow = performance.now
  try {
    performance.now = () => 0
    timers[0]!()
  } finally {
    performance.now = realNow
  }

  const firstWake = callbacks.shift()
  assert.ok(firstWake)
  firstWake(16)
  assert.equal(poseCalls, 2)

  try {
    // Second fire in a later sprite slot: the first fire always wakes a
    // frame (lastSpriteFrameIx < 0); only the float node keeps the second
    // one alive since nothing else changed.
    performance.now = () => 500
    timers[0]!()
  } finally {
    performance.now = realNow
  }

  assert.equal(callbacks.length, 1)
  const secondWake = callbacks.shift()
  assert.ok(secondWake)
  secondWake(16)
  assert.equal(poseCalls, 3)
  assert.equal(callbacks.length, 0)
})

test('board-3d runtime dedupes sprite timer fires inside the same frame slot', () => {
  const timers: Array<() => void> = []
  const advances: number[] = []
  const runtime = createRuntime({
    applyNodePoseStep: () => ({
      animating: false,
      finishedLeaving: false,
    }),
    advanceSpriteFrames: (frameIx) => {
      advances.push(frameIx)
      return 1
    },
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: () => undefined,
  })
  const container = createContainer()
  runtime.mount(container)

  const realNow = performance.now
  performance.now = () => 0
  try {
    timers[0]!()
    timers[0]!()
    timers[0]!()
  } finally {
    performance.now = realNow
  }

  assert.equal(advances.length, 1)
})

test('board-3d runtime dedupes a consumed frame slot even when nothing changed', () => {
  const timers: Array<() => void> = []
  const advances: number[] = []
  const runtime = createRuntime({
    applyNodePoseStep: () => ({
      animating: false,
      finishedLeaving: false,
    }),
    // A zero-change advance still consumes the frame slot — the dedupe
    // must record it or the next same-slot fire re-runs the whole scan.
    advanceSpriteFrames: (frameIx) => {
      advances.push(frameIx)
      return 0
    },
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: () => undefined,
  })
  const container = createContainer()
  runtime.mount(container)

  const realNow = performance.now
  try {
    performance.now = () => 0
    timers[0]!()
    performance.now = () => 500
    timers[0]!()
    // Second fire inside the same 500ms slot: already consumed, so the
    // advance scan must not run again.
    performance.now = () => 750
    timers[0]!()
    performance.now = () => 1000
    timers[0]!()
    performance.now = () => 1250
    timers[0]!()
  } finally {
    performance.now = realNow
  }

  assert.deepEqual(advances, [0, 1, 2])
})

test('board-3d runtime re-poses idle nodes on every timer fire within a frame slot', () => {
  const callbacks: FrameRequestCallback[] = []
  const timers: Array<() => void> = []
  let poseCalls = 0
  const node = createNode()
  node.idleStretch = true
  const nodes = new Map<number, EntityNode>([[1, node]])
  const runtime = createRuntime({
    nodes,
    applyNodePoseStep: () => {
      poseCalls += 1
      return { animating: false, finishedLeaving: false }
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
    advanceSpriteFrames: () => 0,
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: () => undefined,
  })
  const container = createContainer()
  runtime.mount(container)
  const mountTick = callbacks.shift()
  assert.ok(mountTick)
  mountTick(16)
  assert.equal(poseCalls, 1)

  const realNow = performance.now
  try {
    // Both fires land in the same sprite-frame slot: the sprite dedupe must
    // not swallow the idle re-pose — idle sines need every timer sample.
    performance.now = () => 0
    timers[0]!()
    const firstWake = callbacks.shift()
    assert.ok(firstWake)
    firstWake(0)
    performance.now = () => 100
    timers[0]!()
    const secondWake = callbacks.shift()
    assert.ok(secondWake)
    secondWake(100)
  } finally {
    performance.now = realNow
  }

  assert.equal(poseCalls, 3)
})

test('board-3d runtime cancels the sprite timer on unmount', () => {
  const cancelled: number[] = []
  const runtime = createRuntime({
    advanceSpriteFrames: () => 0,
    scheduleTimer: () => 7,
    cancelTimer: (id) => {
      cancelled.push(id)
    },
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.unmount()

  assert.deepEqual(cancelled, [7])
})

test('board-3d runtime stops the sprite timer and ignores fires after dispose', () => {
  const timers: Array<() => void> = []
  const cancelled: number[] = []
  const advances: number[] = []
  const runtime = createRuntime({
    advanceSpriteFrames: (frameIx) => {
      advances.push(frameIx)
      return 1
    },
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: (id) => {
      cancelled.push(id)
    },
  })
  const container = createContainer()

  runtime.mount(container)
  assert.equal(timers.length, 1)
  runtime.dispose()

  assert.deepEqual(cancelled, [1])
  timers[0]!()
  assert.equal(advances.length, 0)
})

test('board-3d runtime skips the sprite timer when no frame advancer is wired', () => {
  const timers: Array<() => void> = []
  const runtime = createRuntime({
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    cancelTimer: () => undefined,
  })
  const container = createContainer()

  runtime.mount(container)

  assert.equal(timers.length, 0)
})
