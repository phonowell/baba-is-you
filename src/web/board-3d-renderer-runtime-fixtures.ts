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
  const dataset: DOMStringMap = {}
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
    dataset,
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

export const createRuntime = (overrides: {
  nodes?: Map<number, EntityNode>
  applyNodePoseStep?: RuntimeArgs['applyNodePoseStep']
  syncNodes?: RuntimeArgs['syncNodes']
  rebuildGround?: RuntimeArgs['rebuildGround']
  disposeResources?: RuntimeArgs['disposeResources']
  composerRender?: () => void
  viewUpdateViewport?: RuntimeArgs['viewController']['updateViewport']
  entityGroup?: RuntimeArgs['entityGroup']
  effects?: RuntimeArgs['effects']
  hover?: RuntimeArgs['hover']
  pickCell?: RuntimeArgs['pickCell']
  requestFrame?: RuntimeArgs['requestFrame']
  cancelFrame?: RuntimeArgs['cancelFrame']
  advanceSpriteFrames?: RuntimeArgs['advanceSpriteFrames']
  scheduleTimer?: RuntimeArgs['scheduleTimer']
  cancelTimer?: RuntimeArgs['cancelTimer']
  syncBatches?: RuntimeArgs['syncBatches']
  quality?: RuntimeArgs['quality']
  prewarmScene?: RuntimeArgs['prewarmScene']
  observeResize?: RuntimeArgs['observeResize']
  shadowMap?: { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean }
}) => {
  const scheduledCallbacks: FrameRequestCallback[] = []
  const scheduledTimers: Array<() => void> = []
  const rendererDomElement = {
    parentElement: null as HTMLElement | null,
    remove: () => {
      rendererDomElement.parentElement = null
    },
  }
  const renderer = {
    domElement: rendererDomElement,
    shadowMap: overrides.shadowMap ?? {
      enabled: true,
      autoUpdate: false,
      needsUpdate: false,
    },
  } as unknown as Parameters<typeof createBoard3dRendererRuntime>[0]['renderer']
  const composer = {
    render: overrides.composerRender ?? (() => undefined),
  } as unknown as Parameters<typeof createBoard3dRendererRuntime>[0]['composer']
  const world = {} as Parameters<typeof createBoard3dRendererRuntime>[0]['world']
  const entityGroup = overrides.entityGroup ?? new Group()
  const viewController = {
    updateViewport: overrides.viewUpdateViewport ?? (() => false),
    updateCamera: () => undefined,
    setPixelRatioCap: () => false,
    applyReadabilityGuard: () => undefined,
    setFxMood: () => undefined,
  }

  const args: RuntimeArgs = {
    renderer,
    composer,
    world,
    entityGroup,
    viewController,
    nodes: overrides.nodes ?? new Map<number, EntityNode>(),
    getVisual: () => ({}) as never,
    createNode: () => createNode(),
    camera: new PerspectiveCamera(),
    disposeResources:
      overrides.disposeResources ??
      ((groundVisuals) => groundVisuals),
  }

  if (overrides.rebuildGround) args.rebuildGround = overrides.rebuildGround
  if (overrides.applyNodePoseStep)
    args.applyNodePoseStep = overrides.applyNodePoseStep
  if (overrides.syncNodes) args.syncNodes = overrides.syncNodes
  if (overrides.effects) args.effects = overrides.effects
  if (overrides.hover) args.hover = overrides.hover
  if (overrides.pickCell) args.pickCell = overrides.pickCell
  args.requestFrame =
    overrides.requestFrame ??
    ((callback: FrameRequestCallback) => {
      scheduledCallbacks.push(callback)
      return scheduledCallbacks.length
    })
  args.cancelFrame = overrides.cancelFrame ?? (() => undefined)
  if (overrides.advanceSpriteFrames)
    args.advanceSpriteFrames = overrides.advanceSpriteFrames
  args.scheduleTimer =
    overrides.scheduleTimer ??
    ((callback: () => void) => {
      scheduledTimers.push(callback)
      return scheduledTimers.length
    })
  args.cancelTimer = overrides.cancelTimer ?? (() => undefined)
  if (overrides.syncBatches) args.syncBatches = overrides.syncBatches
  if (overrides.quality !== undefined) args.quality = overrides.quality
  if (overrides.prewarmScene !== undefined)
    args.prewarmScene = overrides.prewarmScene
  if (overrides.observeResize !== undefined)
    args.observeResize = overrides.observeResize

  return createBoard3dRendererRuntime(args)
}
