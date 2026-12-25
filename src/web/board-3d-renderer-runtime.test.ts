import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createState,
  createContainer,
  createNode,
  createRuntime,
} from './board-3d-renderer-runtime-fixtures.js'

import type { EntityNode } from './board-3d-node-types.js'

test('board-3d runtime does not keep RAF alive for idle micro-motion alone', () => {
  const callbacks: FrameRequestCallback[] = []
  const nodes = new Map<number, EntityNode>([[1, createNode()]])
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
    cancelFrame: () => undefined,
  })
  const container = createContainer()

  runtime.mount(container)
  assert.equal(callbacks.length, 1)

  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)

  assert.equal(callbacks.length, 0)
})

test('board-3d runtime keeps RAF alive while a turn tween runs', () => {
  const callbacks: FrameRequestCallback[] = []
  let poseCalls = 0
  const node = createNode()
  node.facingYaw = Math.PI / 2
  node.fromYaw = 0
  node.yawStartMs = 0
  node.yawDurationMs = 140
  const nodes = new Map<number, EntityNode>([[1, node]])
  const runtime = createRuntime({
    nodes,
    applyNodePoseStep: () => {
      poseCalls += 1
      return { animating: true, finishedLeaving: false }
    },
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()

  runtime.mount(container)
  const midTween = callbacks.shift()
  assert.ok(midTween)
  midTween(50)

  // Mid-tween the node is not settled: it gets posed and RAF continues.
  assert.equal(poseCalls, 1)
  assert.equal(callbacks.length, 1)

  const settledTick = callbacks.shift()
  assert.ok(settledTick)
  settledTick(200)

  // Once the turn finishes the node settles: pose skipped, RAF released.
  assert.equal(poseCalls, 1)
  assert.equal(callbacks.length, 0)
})

test('board-3d runtime cancels RAF on unmount', () => {
  const callbacks: FrameRequestCallback[] = []
  const cancelled: number[] = []
  const runtime = createRuntime({
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
    cancelFrame: (id) => {
      cancelled.push(id)
    },
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.unmount()

  assert.deepEqual(cancelled, [1])
})

test('board-3d runtime rebuilds ground only when board size changes', () => {
  const rebuilds: Array<[number, number]> = []
  const runtime = createRuntime({
    syncNodes: () => undefined,
    rebuildGround: (_world, width, height, visuals) => {
      rebuilds.push([width, height])
      return visuals
    },
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.sync(createState(3, 2))
  runtime.sync(createState(3, 2))
  runtime.sync(createState(4, 2))

  assert.deepEqual(rebuilds, [
    [3, 2],
    [4, 2],
  ])
})

test('board-3d runtime skips re-syncing an identical state object', () => {
  let syncCalls = 0
  const runtime = createRuntime({
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    syncNodes: () => {
      syncCalls += 1
    },
  })
  const container = createContainer()
  const state = createState(3, 2)

  runtime.mount(container)
  runtime.sync(state)
  runtime.sync(state)
  runtime.sync(createState(3, 2))

  assert.equal(syncCalls, 2)
})

test('board-3d runtime dispose clears resources once and blocks further work', () => {
  let disposeCalls = 0
  const rebuilds: Array<[number, number]> = []
  const runtime = createRuntime({
    syncNodes: () => undefined,
    rebuildGround: (_world, width, height, visuals) => {
      rebuilds.push([width, height])
      return visuals
    },
    disposeResources: () => {
      disposeCalls += 1
      return {
        groundMesh: null,
        playAreaFillMesh: null,
        cellGrid: null,
      }
    },
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.sync(createState(2, 2))
  runtime.dispose()
  runtime.sync(createState(3, 3))
  runtime.mount(container)

  assert.equal(disposeCalls, 1)
  assert.deepEqual(rebuilds, [[2, 2]])
})

test('board-3d runtime double dispose stays idempotent', () => {
  let disposeCalls = 0
  const runtime = createRuntime({
    disposeResources: () => {
      disposeCalls += 1
      return {
        groundMesh: null,
        playAreaFillMesh: null,
        cellGrid: null,
      }
    },
  })

  runtime.dispose()
  runtime.dispose()

  assert.equal(disposeCalls, 1)
})

test('board-3d runtime remount moves canvas ownership to the new container', () => {
  const callbacks: FrameRequestCallback[] = []
  const firstContainer = createContainer()
  const secondContainer = createContainer()
  let firstAppendCount = 0
  let secondAppendCount = 0
  firstContainer.appendChild = <T extends Node>(child: T): T => {
    firstAppendCount += 1
    return child
  }
  secondContainer.appendChild = <T extends Node>(child: T): T => {
    secondAppendCount += 1
    return child
  }

  const runtime = createRuntime({
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })

  runtime.mount(firstContainer)
  runtime.mount(secondContainer)

  assert.equal(firstContainer.classList.contains('board-3d'), false)
  assert.equal(secondContainer.classList.contains('board-3d'), true)
  assert.equal(firstContainer.dataset.clayPreset, undefined)
  assert.equal(secondContainer.dataset.clayPreset, 'single')
  assert.equal(firstAppendCount, 1)
  assert.equal(secondAppendCount, 1)
  assert.equal(callbacks.length, 1)
})

test('board-3d runtime remount on same container does not duplicate canvas work', () => {
  const container = createContainer()
  let appendCount = 0
  container.appendChild = <T extends Node>(child: T): T => {
    appendCount += 1
    if (child && typeof child === 'object' && 'parentElement' in child) {
      ;(child as { parentElement: HTMLElement | null }).parentElement =
        container as unknown as HTMLElement
    }
    return child
  }

  const runtime = createRuntime({})

  runtime.mount(container)
  runtime.mount(container)

  assert.equal(appendCount, 1)
  assert.equal(container.classList.contains('board-3d'), true)
  assert.equal(container.dataset.clayPreset, 'single')
})

test('board-3d runtime sync before mount is a no-op', () => {
  let rebuilds = 0
  let syncCalls = 0
  const runtime = createRuntime({
    rebuildGround: (_world, _width, _height, visuals) => {
      rebuilds += 1
      return visuals
    },
    syncNodes: () => {
      syncCalls += 1
    },
  })

  runtime.sync(createState(2, 2))

  assert.equal(rebuilds, 0)
  assert.equal(syncCalls, 0)
})

test('board-3d runtime stops scheduling when mounted container disconnects', () => {
  const callbacks: FrameRequestCallback[] = []
  const renders: number[] = []
  const container = createContainer()
  const runtime = createRuntime({
    composerRender: () => {
      renders.push(1)
    },
    applyNodePoseStep: () => ({
      animating: true,
      finishedLeaving: false,
    }),
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })

  runtime.mount(container)
  assert.equal(callbacks.length, 1)

  container.isConnected = false
  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)

  assert.equal(renders.length, 0)
  assert.equal(callbacks.length, 0)
})

test('board-3d runtime renders the leaving cleanup frame and removes finished nodes', () => {
  const callbacks: FrameRequestCallback[] = []
  const renders: number[] = []
  let cardReleased = 0
  let shadowReleased = 0
  let shadowDisposed = 0
  const node = createNode()
  node.despawnStartMs = 5
  // Off-scene carriers: removal frees the instanced slots and disposes the
  // opacity carrier rather than detaching meshes from the group.
  node.cardSlot = {
    key: 'card',
    casterKey: 'card',
    index: 0,
    release: () => {
      cardReleased += 1
    },
  }
  node.shadowSlot = {
    key: 'shadow',
    casterKey: 'shadow',
    index: 0,
    release: () => {
      shadowReleased += 1
    },
  }
  node.shadowMaterial.dispose = () => {
    shadowDisposed += 1
  }
  const nodes = new Map<number, EntityNode>([[7, node]])
  const runtime = createRuntime({
    nodes,
    composerRender: () => {
      renders.push(1)
    },
    applyNodePoseStep: () => ({
      animating: false,
      finishedLeaving: true,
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
  assert.equal(nodes.size, 0)
  assert.equal(cardReleased, 1)
  assert.equal(shadowReleased, 1)
  assert.equal(shadowDisposed, 1)
  assert.equal(callbacks.length, 0)
})
