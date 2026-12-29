import { Group, PerspectiveCamera } from 'three'
import { createBoard3dRendererRuntime } from './board-3d-renderer-runtime.js'

import type { GameState } from '../logic/types.js'
import type { EntityNode } from './board-3d-node-types.js'

export type RuntimeArgs = Parameters<typeof createBoard3dRendererRuntime>[0]

type TestContainer = HTMLElement & {
  isConnected: boolean
}

export const createState = (
  width: number,
  height: number,
  items: GameState['items'] = [],
): GameState => ({
  levelIndex: 0,
  title: 'runtime-test',
  width,
  height,
  items,
  rules: [],
  status: 'playing',
  turn: 0,
})

export const createContainer = (): TestContainer => {
  const classSet = new Set<string>()
  const classList = {
    add: (value: string) => {
      classSet.add(value)
    },
    remove: (value: string) => {
      classSet.delete(value)
    },
    contains: (value: string) => classSet.has(value),
    toggle: (value: string, force?: boolean) => {
      if (force === undefined) {
        if (classSet.has(value)) classSet.delete(value)
        else classSet.add(value)
      } else if (force) classSet.add(value)
      else classSet.delete(value)
      return classSet.has(value)
    },
  } as DOMTokenList

  const container = {
    isConnected: true,
    clientWidth: 640,
    clientHeight: 480,
    classList,
    textContent: '',
    appendChild: <T extends Node>(child: T): T => {
      if (child && typeof child === 'object' && 'parentElement' in child) {
        ;(child as { parentElement: HTMLElement | null }).parentElement =
          container as unknown as HTMLElement
      }
      return child
    },
  } as unknown as TestContainer

  return container
}

export const createNode = (): EntityNode =>
  ({
    mesh: {
      position: { x: 0, y: 0, z: 0, set: () => undefined },
      rotation: { z: 0, set: () => undefined },
      scale: { set: () => undefined },
    },
    shadow: {
      position: { set: () => undefined },
      scale: { set: () => undefined },
    },
    shadowMaterial: { opacity: 1, dispose: () => undefined },
    outline: { visible: false },
    idleStretch: false,
    idleFloat: false,
    idlePhaseOffsetMs: 0,
    idleFrameOffset: 0,
    facesCamera: false,
    rotRoll: 0,
    rollStep: 0,
    fromX: 0,
    fromY: 0,
    fromBaseZ: 0,
    fromRoll: 0,
    toX: 0,
    toY: 0,
    toBaseZ: 0,
    toRoll: 0,
    animStartMs: 0,
    animDurationMs: 1,
    moving: false,
    spawnStartMs: null,
    despawnStartMs: null,
    landStartMs: null,
    fxColors: [],
    spawnFxDone: true,
    despawnFxDone: true,
    pulseStartMs: null,
    pulseKind: null,
  }) as unknown as EntityNode

type RuntimeOverrides = Partial<Pick<RuntimeArgs,
  | 'nodes' | 'applyNodePoseStep' | 'syncNodes' | 'rebuildGround'
  | 'disposeResources' | 'entityGroup' | 'effects' | 'hover' | 'pickCell'
  | 'requestFrame' | 'cancelFrame' | 'advanceSpriteFrames' | 'scheduleTimer'
  | 'cancelTimer' | 'syncBatches' | 'prewarmScene' | 'observeResize'
>> & {
  composerRender?: () => void
  viewUpdateViewport?: RuntimeArgs['viewController']['updateViewport']
  quality?: Partial<RuntimeArgs['quality']>
  shadowMap?: { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean }
}

export const createRuntime = ({
  composerRender, viewUpdateViewport, shadowMap, quality, ...overrides
}: RuntimeOverrides) => {
  const rendererDomElement = {
    parentElement: null as HTMLElement | null,
    remove: () => {
      rendererDomElement.parentElement = null
    },
  }
  const renderer = {
    domElement: rendererDomElement,
    shadowMap: shadowMap ?? {
      enabled: true,
      autoUpdate: false,
      needsUpdate: false,
    },
  } as unknown as RuntimeArgs['renderer']
  const composer = {
    render: composerRender ?? (() => undefined),
  } as unknown as RuntimeArgs['composer']
  const world = {} as RuntimeArgs['world']
  const viewController = {
    updateViewport: viewUpdateViewport ?? (() => false),
    updateCamera: () => undefined,
    setPixelRatioCap: () => false,
    applyReadabilityGuard: () => undefined,
    setFxMood: () => undefined,
  }

  const noop = () => undefined
  return createBoard3dRendererRuntime({
    renderer,
    composer,
    world,
    entityGroup: new Group(),
    viewController,
    nodes: new Map(),
    getVisual: () => ({}) as never,
    createNode: () => createNode(),
    camera: new PerspectiveCamera(),
    disposeResources: (groundVisuals) => groundVisuals,
    effects: {
      spawnPuff: noop, despawnPoof: noop, ruleSparkle: noop, rulePuff: noop,
      playWin: noop, playLose: noop, neutralMood: noop, update: () => false,
      clear: noop, dispose: noop,
    },
    hover: { setCell: noop, clear: noop, dispose: noop },
    quality: {
      observeFrame: () => false,
      renderIntervalMs: () => 1000 / 60,
      tier: () => 0,
      ...quality,
    },
    requestFrame: () => 1,
    cancelFrame: noop,
    scheduleTimer: () => 1,
    cancelTimer: noop,
    advanceSpriteFrames: () => 0,
    syncBatches: () => false,
    prewarmScene: (render) => render(),
    ...overrides,
  })
}
