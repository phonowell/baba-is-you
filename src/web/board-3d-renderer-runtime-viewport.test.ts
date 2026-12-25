import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createState,
  createContainer,
  createNode,
  createRuntime,
} from './board-3d-renderer-runtime-fixtures.js'

import type { EntityNode } from './board-3d-node-types.js'
import type { RuntimeArgs } from './board-3d-renderer-runtime-fixtures.js'

type HoverStub = {
  calls: { setCell: Array<[number, number]>; clears: number; disposes: number }
  hover: NonNullable<RuntimeArgs['hover']>
}

const createHoverStub = (): HoverStub => {
  const calls: HoverStub['calls'] = { setCell: [], clears: 0, disposes: 0 }
  return {
    calls,
    hover: {
      setCell: (x, y) => {
        calls.setCell.push([x, y])
      },
      clear: () => {
        calls.clears += 1
      },
      dispose: () => {
        calls.disposes += 1
      },
    },
  }
}

const HOVER_RECT = { left: 0, top: 0, width: 640, height: 480 }

test('board-3d runtime marks the picked cell and renders one frame', () => {
  const { calls, hover } = createHoverStub()
  const callbacks: FrameRequestCallback[] = []
  const runtime = createRuntime({
    hover,
    pickCell: () => ({ x: 2, y: 3 }),
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
    syncNodes: () => undefined,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.sync(createState(5, 5))
  // Drain the mount frame so the next schedule is observable.
  callbacks.shift()?.(16)
  assert.equal(callbacks.length, 0)

  const cell = runtime.setHoverAtPoint(100, 80, HOVER_RECT)
  assert.deepEqual(cell, { x: 2, y: 3 })
  assert.deepEqual(calls.setCell, [[2, 3]])
  assert.equal(callbacks.length, 1)

  // Same cell again — no second visual update, no extra frame.
  callbacks.shift()?.(32)
  runtime.setHoverAtPoint(101, 81, HOVER_RECT)
  assert.deepEqual(calls.setCell, [[2, 3]])
  assert.equal(callbacks.length, 0)
})

test('board-3d runtime clears hover on miss, clear, unmount and board resize', () => {
  const { calls, hover } = createHoverStub()
  let picked: { x: number; y: number } | null = { x: 1, y: 1 }
  const runtime = createRuntime({
    hover,
    pickCell: () => picked,
    syncNodes: () => undefined,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
  })
  const container = createContainer()

  // Before mount there is no board to hover.
  assert.equal(runtime.setHoverAtPoint(1, 1, HOVER_RECT), null)
  assert.equal(calls.setCell.length, 0)

  runtime.mount(container)
  runtime.sync(createState(4, 4))
  // The first sync rebuilds the ground and clears any stale marker.
  let clears = calls.clears
  runtime.setHoverAtPoint(10, 10, HOVER_RECT)
  assert.equal(calls.setCell.length, 1)

  // A miss hides the marker; repeating a miss stays deduped.
  picked = null
  assert.equal(runtime.setHoverAtPoint(999, 999, HOVER_RECT), null)
  assert.equal(calls.clears, clears + 1)
  runtime.clearHover()
  assert.equal(calls.clears, clears + 1)

  picked = { x: 0, y: 0 }
  runtime.setHoverAtPoint(10, 10, HOVER_RECT)
  runtime.unmount()
  assert.equal(calls.clears, clears + 2)

  runtime.mount(container)
  runtime.sync(createState(4, 4))
  runtime.setHoverAtPoint(10, 10, HOVER_RECT)
  clears = calls.clears
  runtime.sync(createState(6, 4))
  assert.equal(calls.clears, clears + 1)
})

test('board-3d runtime dispose releases the hover visual once', () => {
  const { calls, hover } = createHoverStub()
  const runtime = createRuntime({
    hover,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.sync(createState(3, 3))
  runtime.setHoverAtPoint(5, 5, HOVER_RECT)
  runtime.dispose()
  runtime.dispose()

  assert.equal(calls.disposes, 1)
  // After dispose the surface is dead — no picks, no clears.
  assert.equal(runtime.setHoverAtPoint(5, 5, HOVER_RECT), null)
})

test('board-3d runtime refreshes the shadow map only on frames that need it', () => {
  const callbacks: FrameRequestCallback[] = []
  const renders: number[] = []
  const shadowMap = { enabled: true, autoUpdate: false, needsUpdate: false }
  const nodes = new Map<number, EntityNode>([[1, createNode()]])
  const runtime = createRuntime({
    nodes,
    shadowMap,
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
  })
  const container = createContainer()
  runtime.mount(container)

  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)
  assert.equal(renders.length, 1)
  // First rendered frame seeds the map once, then consumes the dirty flag.
  assert.equal(shadowMap.needsUpdate, true)

  shadowMap.needsUpdate = false
  tick(32)
  // Settled board: nothing rendered, nothing re-baked.
  assert.equal(renders.length, 1)
  assert.equal(shadowMap.needsUpdate, false)
})

test('board-3d runtime carries a pending shadow refresh across skipped frames', () => {
  const callbacks: FrameRequestCallback[] = []
  const renders: number[] = []
  const shadowMap = { enabled: true, autoUpdate: false, needsUpdate: false }
  let structureChanged = false
  const nodes = new Map<number, EntityNode>([[1, createNode()]])
  const runtime = createRuntime({
    nodes,
    shadowMap,
    composerRender: () => {
      renders.push(1)
    },
    applyNodePoseStep: () => ({
      animating: false,
      finishedLeaving: false,
    }),
    syncBatches: () => structureChanged,
    syncNodes: () => undefined,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()
  runtime.mount(container)

  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)
  assert.equal(shadowMap.needsUpdate, true)
  shadowMap.needsUpdate = false

  // Batch churn without a rendered frame: the dirty flag must survive.
  structureChanged = true
  tick(32)
  assert.equal(renders.length, 1)
  assert.equal(shadowMap.needsUpdate, false)

  structureChanged = false
  runtime.sync(createState(4, 4))
  const nextTick = callbacks.shift()
  assert.ok(nextTick)
  nextTick(48)
  assert.equal(renders.length, 2)
  assert.equal(shadowMap.needsUpdate, true)
})

test('board-3d runtime observes resize and re-reads the viewport once per event', () => {
  const callbacks: FrameRequestCallback[] = []
  const observed: HTMLElement[] = []
  const stops: number[] = []
  const resizeCbs: Array<() => void> = []
  let viewportReads = 0
  const runtime = createRuntime({
    observeResize: (el, cb) => {
      observed.push(el)
      resizeCbs.push(cb)
      return () => {
        stops.push(1)
      }
    },
    viewUpdateViewport: () => {
      viewportReads += 1
      return true
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()
  runtime.mount(container)
  assert.equal(observed.length, 1)
  assert.equal(viewportReads, 1)

  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)
  // Observer-driven: no per-tick layout read while quiet.
  assert.equal(viewportReads, 1)

  resizeCbs[0]?.()
  const resizeTick = callbacks.shift()
  assert.ok(resizeTick)
  resizeTick(32)
  assert.equal(viewportReads, 2)

  runtime.unmount()
  assert.equal(stops.length, 1)

  // Remount replaces the observer rather than piling a second one up.
  runtime.mount(container)
  assert.equal(observed.length, 2)
  runtime.unmount()
  assert.equal(stops.length, 2)
})

test('board-3d runtime falls back to per-tick viewport reads without an observer', () => {
  const callbacks: FrameRequestCallback[] = []
  let viewportReads = 0
  const runtime = createRuntime({
    observeResize: () => null,
    viewUpdateViewport: () => {
      viewportReads += 1
      return false
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()
  runtime.mount(container)

  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)
  tick(32)
  assert.equal(viewportReads, 3)
})

test('board-3d runtime renders at 60fps until the low-tier 30fps cap applies', () => {
  const callbacks: FrameRequestCallback[] = []
  const renderedAt: number[] = []
  const samples: number[] = []
  const node = createNode()
  node.moving = true
  let animating = true
  let renderIntervalMs = 1000 / 60
  let now = 0
  const runtime = createRuntime({
    nodes: new Map([[1, node]]),
    composerRender: () => renderedAt.push(now),
    applyNodePoseStep: () => ({ animating, finishedLeaving: false }),
    syncNodes: () => undefined,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    quality: {
      renderIntervalMs: () => renderIntervalMs,
      observeFrame: (gapMs) => {
        samples.push(gapMs)
        return false
      },
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  runtime.mount(createContainer())

  const frame = (timeMs: number): void => {
    const callback = callbacks.shift()
    assert.ok(callback)
    now = timeMs
    callback(timeMs)
  }
  frame(0)
  frame(16)
  frame(33)
  assert.deepEqual(renderedAt, [0, 16, 33])
  assert.deepEqual(samples, [16, 17])

  renderIntervalMs = 1000 / 30
  frame(40)
  frame(56)
  frame(73)
  assert.deepEqual(renderedAt, [0, 16, 33, 40, 73])

  runtime.sync(createState(4, 4))
  frame(80)
  frame(96)
  frame(113)
  assert.deepEqual(renderedAt, [0, 16, 33, 40, 73, 80, 113])

  animating = false
  frame(120)
  assert.deepEqual(renderedAt, [0, 16, 33, 40, 73, 80, 113, 120])
  assert.equal(callbacks.length, 0)
  runtime.dispose()
})

test('board-3d runtime feeds the quality ladder only consecutive animating gaps', () => {
  const callbacks: FrameRequestCallback[] = []
  const timers: Array<() => void> = []
  const samples: number[] = []
  const node = createNode()
  const nodes = new Map<number, EntityNode>([[1, node]])
  // The pose gate skips settled nodes before the step runs — a moving
  // node is what actually keeps the frame loop (and sampling) alive.
  let animating = true
  node.moving = true
  const runtime = createRuntime({
    nodes,
    quality: {
      observeFrame: (gapMs) => {
        samples.push(gapMs)
        return false
      },
    },
    applyNodePoseStep: () => ({
      animating,
      finishedLeaving: false,
    }),
    syncNodes: () => undefined,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    advanceSpriteFrames: () => 0,
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()
  runtime.mount(container)

  const nextTick = (): FrameRequestCallback => {
    const tick = callbacks.shift()
    assert.ok(tick)
    return tick
  }
  nextTick()(0)
  // The first animating tick has no predecessor — nothing to measure.
  nextTick()(33)
  nextTick()(66)
  assert.deepEqual(samples, [33, 33])

  // A >100ms hole is a stall (tab switch, GC), not pacing — dropped.
  nextTick()(200)
  assert.equal(samples.length, 2)

  // Animation ends: the RAF chain stops and sampling closes with it.
  animating = false
  node.moving = false
  nextTick()(300)
  assert.equal(samples.length, 2)
  assert.equal(callbacks.length, 0)

  // An idle-timer re-pose tick is a one-shot, not a pacing sample.
  node.idleStretch = true
  timers[0]?.()
  nextTick()(316)
  assert.equal(samples.length, 2)

  // When animation resumes, the pairing restarts — the gap across the
  // idle stretch is never sampled.
  animating = true
  node.idleStretch = false
  node.moving = true
  runtime.sync(createState(4, 4))
  nextTick()(332)
  assert.equal(samples.length, 2)
  nextTick()(348)
  assert.deepEqual(samples, [33, 33, 16])
})

test('board-3d runtime skips the shadow bake for idle-only re-poses', () => {
  const callbacks: FrameRequestCallback[] = []
  const timers: Array<() => void> = []
  const renders: number[] = []
  const shadowMap = { enabled: true, autoUpdate: false, needsUpdate: false }
  const node = createNode()
  const nodes = new Map<number, EntityNode>([[1, node]])
  const runtime = createRuntime({
    nodes,
    shadowMap,
    composerRender: () => {
      renders.push(1)
    },
    applyNodePoseStep: () => ({
      animating: false,
      finishedLeaving: false,
    }),
    syncBatches: () => false,
    syncNodes: () => undefined,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    advanceSpriteFrames: () => 0,
    scheduleTimer: (callback) => {
      timers.push(callback)
      return timers.length
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()
  runtime.mount(container)

  const nextTick = (): FrameRequestCallback => {
    const tick = callbacks.shift()
    assert.ok(tick)
    return tick
  }
  nextTick()(16)
  assert.equal(renders.length, 1)
  // First rendered frame seeds the map once, then consumes the dirty flag.
  assert.equal(shadowMap.needsUpdate, true)
  shadowMap.needsUpdate = false

  // Idle stretch re-poses the node on the slow timer — the silhouette
  // wobble is sub-texel, so the caster pass must not re-bake.
  node.idleStretch = true
  timers[0]?.()
  nextTick()(32)
  assert.equal(renders.length, 2)
  assert.equal(shadowMap.needsUpdate, false)

  // A real move (the caster translates) still re-bakes the next frame.
  // idleStretch stays on so the slow timer keeps re-posing this node.
  node.moving = true
  timers[0]?.()
  nextTick()(48)
  assert.equal(renders.length, 3)
  assert.equal(shadowMap.needsUpdate, true)
})

test('board-3d runtime prewarm renders once, primes shadows, and is dispose-safe', () => {
  const renders: number[] = []
  const wrapped: number[] = []
  const shadowMap = { enabled: true, autoUpdate: false, needsUpdate: false }
  const runtime = createRuntime({
    shadowMap,
    composerRender: () => {
      renders.push(1)
    },
    prewarmScene: (render) => {
      wrapped.push(1)
      render()
    },
  })
  runtime.prewarm()
  runtime.prewarm()
  assert.equal(wrapped.length, 1)
  assert.equal(renders.length, 1)
  assert.equal(shadowMap.needsUpdate, true)

  runtime.dispose()

  // A runtime disposed before warm-up never renders at all.
  const dead = createRuntime({
    composerRender: () => {
      renders.push(1)
    },
  })
  dead.dispose()
  dead.prewarm()
  assert.equal(renders.length, 1)
})
