import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createState,
  createContainer,
  createNode,
  createRuntime,
} from './board-3d-renderer-runtime-fixtures.js'

import type { InstancedMesh } from 'three'
import type { EntityNode } from './board-3d-node-types.js'

type FxCalls = {
  spawnPuff: unknown[][]
  despawnPoof: unknown[][]
  ruleSparkle: unknown[][]
  rulePuff: unknown[][]
  playWin: number
  playLose: number
  neutralMood: number
  clear: number
  dispose: number
}

const createEffectsStub = (updateResult = false) => {
  const calls: FxCalls = {
    spawnPuff: [],
    despawnPoof: [],
    ruleSparkle: [],
    rulePuff: [],
    playWin: 0,
    playLose: 0,
    neutralMood: 0,
    clear: 0,
    dispose: 0,
  }
  const effects = {
    spawnPuff: (...args: unknown[]) => {
      calls.spawnPuff.push(args)
    },
    despawnPoof: (...args: unknown[]) => {
      calls.despawnPoof.push(args)
    },
    ruleSparkle: (...args: unknown[]) => {
      calls.ruleSparkle.push(args)
    },
    rulePuff: (...args: unknown[]) => {
      calls.rulePuff.push(args)
    },
    playWin: () => {
      calls.playWin += 1
    },
    playLose: () => {
      calls.playLose += 1
    },
    neutralMood: () => {
      calls.neutralMood += 1
    },
    update: () => updateResult,
    warmupMesh: {} as InstancedMesh,
    clear: () => {
      calls.clear += 1
    },
    dispose: () => {
      calls.dispose += 1
    },
  }
  return { effects, calls }
}

test('board-3d runtime keeps RAF alive while board effects animate', () => {
  const callbacks: FrameRequestCallback[] = []
  const { effects } = createEffectsStub(true)
  const runtime = createRuntime({
    effects,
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
  assert.equal(callbacks.length, 1)

  const tick = callbacks.shift()
  assert.ok(tick)
  tick(16)

  assert.equal(callbacks.length, 1)
})

test('board-3d runtime fires win/lose effects only on status transitions', () => {
  const { effects, calls } = createEffectsStub()
  const runtime = createRuntime({
    effects,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    syncNodes: () => undefined,
  })
  const container = createContainer()
  const playing = createState(3, 2)

  runtime.mount(container)
  runtime.sync(playing)
  assert.equal(calls.playWin, 0)
  assert.equal(calls.neutralMood, 0)

  runtime.sync({ ...playing, status: 'win' })
  assert.equal(calls.playWin, 1)
  runtime.sync({ ...playing, status: 'win' })
  assert.equal(calls.playWin, 1)

  runtime.sync({ ...playing, status: 'lose' })
  assert.equal(calls.playLose, 1)

  runtime.sync({ ...playing, status: 'win' })
  assert.equal(calls.playWin, 2)

  runtime.sync({ ...playing, status: 'playing' })
  assert.equal(calls.neutralMood, 1)
})

test('board-3d runtime staggers hop pulses across nodes on win', () => {
  const { effects } = createEffectsStub()
  const near = createNode()
  const far = createNode()
  near.toX = 0
  near.toY = 0
  far.toX = 6
  far.toY = 0
  const nodes = new Map<number, EntityNode>([
    [1, near],
    [2, far],
  ])
  const playing = createState(7, 3, [
    { id: 1, name: 'baba', x: 3, y: 1, isText: false, props: ['you'] },
    { id: 2, name: 'rock', x: 5, y: 1, isText: false, props: ['push'] },
  ])
  const runtime = createRuntime({
    effects,
    nodes,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    syncNodes: () => undefined,
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.sync(playing)
  runtime.sync({ ...playing, status: 'win' })

  assert.equal(near.pulseKind, 'hop')
  assert.equal(far.pulseKind, 'hop')
  assert.ok(near.pulseStartMs !== null && far.pulseStartMs !== null)
  assert.ok((far.pulseStartMs ?? 0) > (near.pulseStartMs ?? 0))
})

test('board-3d runtime slump-pulses nodes on lose', () => {
  const { effects } = createEffectsStub()
  const node = createNode()
  const nodes = new Map<number, EntityNode>([[1, node]])
  const playing = createState(3, 2)
  const runtime = createRuntime({
    effects,
    nodes,
    rebuildGround: (_world, _width, _height, visuals) => visuals,
    syncNodes: () => undefined,
  })
  const container = createContainer()

  runtime.mount(container)
  runtime.sync(playing)
  runtime.sync({ ...playing, status: 'lose' })

  assert.equal(node.pulseKind, 'slump')
  assert.ok(node.pulseStartMs !== null)
})

test('board-3d runtime fires a spawn puff once when the spawn starts', () => {
  const callbacks: FrameRequestCallback[] = []
  const { effects, calls } = createEffectsStub()
  const node = createNode()
  node.spawnStartMs = 100
  node.spawnFxDone = false
  const nodes = new Map<number, EntityNode>([[1, node]])
  const runtime = createRuntime({
    effects,
    nodes,
    applyNodePoseStep: () => ({
      animating: true,
      finishedLeaving: false,
    }),
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()

  runtime.mount(container)
  const tick1 = callbacks.shift()
  assert.ok(tick1)
  tick1(50)
  assert.equal(calls.spawnPuff.length, 0)

  const tick2 = callbacks.shift()
  assert.ok(tick2)
  tick2(120)
  assert.equal(calls.spawnPuff.length, 1)

  const tick3 = callbacks.shift()
  assert.ok(tick3)
  tick3(160)
  assert.equal(calls.spawnPuff.length, 1)
})

test('board-3d runtime fires a despawn poof once while leaving', () => {
  const callbacks: FrameRequestCallback[] = []
  const { effects, calls } = createEffectsStub()
  const node = createNode()
  node.despawnStartMs = 5
  node.despawnFxDone = false
  const nodes = new Map<number, EntityNode>([[1, node]])
  const runtime = createRuntime({
    effects,
    nodes,
    applyNodePoseStep: () => ({
      animating: true,
      finishedLeaving: false,
    }),
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()

  runtime.mount(container)
  const tick1 = callbacks.shift()
  assert.ok(tick1)
  tick1(16)
  assert.equal(calls.despawnPoof.length, 1)

  const tick2 = callbacks.shift()
  assert.ok(tick2)
  tick2(32)
  assert.equal(calls.despawnPoof.length, 1)
})

test('board-3d runtime fires rule sparkles and motes once per armed pulse', () => {
  const callbacks: FrameRequestCallback[] = []
  const { effects, calls } = createEffectsStub()
  const onNode = createNode()
  onNode.pulseStartMs = 100
  onNode.pulseKind = 'rule-on'
  onNode.ruleFxDone = false
  const offNode = createNode()
  offNode.pulseStartMs = 140
  offNode.pulseKind = 'rule-off'
  offNode.ruleFxDone = false
  const nodes = new Map<number, EntityNode>([
    [1, onNode],
    [2, offNode],
  ])
  const runtime = createRuntime({
    effects,
    nodes,
    applyNodePoseStep: () => ({
      animating: true,
      finishedLeaving: false,
    }),
    requestFrame: (callback) => {
      callbacks.push(callback)
      return callbacks.length
    },
  })
  const container = createContainer()

  runtime.mount(container)
  const tick1 = callbacks.shift()
  assert.ok(tick1)
  tick1(50)
  assert.equal(calls.ruleSparkle.length, 0)
  assert.equal(calls.rulePuff.length, 0)

  // The sparkle fires at its stagger slot; the mote waits for its own.
  const tick2 = callbacks.shift()
  assert.ok(tick2)
  tick2(120)
  assert.equal(calls.ruleSparkle.length, 1)
  assert.equal(calls.rulePuff.length, 0)

  const tick3 = callbacks.shift()
  assert.ok(tick3)
  tick3(160)
  assert.equal(calls.ruleSparkle.length, 1)
  assert.equal(calls.rulePuff.length, 1)

  const tick4 = callbacks.shift()
  assert.ok(tick4)
  tick4(200)
  assert.equal(calls.ruleSparkle.length, 1)
  assert.equal(calls.rulePuff.length, 1)
})

test('board-3d runtime clears board effects on unmount and disposes with the renderer', () => {
  const { effects, calls } = createEffectsStub()
  const runtime = createRuntime({ effects })
  const container = createContainer()

  runtime.mount(container)
  runtime.unmount()
  assert.equal(calls.clear, 1)

  runtime.mount(container)
  runtime.dispose()
  assert.equal(calls.dispose, 1)
})
