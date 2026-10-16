import assert from 'node:assert/strict'
import test from 'node:test'

import { DirectionalLight, Group, WebGLRenderTarget } from 'three'

import { disposeBoard3dRendererResources } from './board-3d-renderer-dispose.js'

import type {
  CanvasTexture,
  PlaneGeometry,
  WebGLRenderer,
} from 'three'
import type { EntityNode } from './board-3d-node-types.js'

test('dispose releases owned light shadows, composer and sky texture', () => {
  const disposed: string[] = []
  const ownedLight = new DirectionalLight()
  const otherLight = new DirectionalLight()
  ownedLight.shadow.map = new WebGLRenderTarget(1, 1)
  ownedLight.shadow.mapPass = new WebGLRenderTarget(1, 1)
  otherLight.shadow.map = new WebGLRenderTarget(1, 1)
  ownedLight.shadow.map.addEventListener('dispose', () => disposed.push('shadow'))
  ownedLight.shadow.mapPass.addEventListener('dispose', () => disposed.push('shadow-pass'))
  otherLight.shadow.map.addEventListener('dispose', () => disposed.push('unrelated-shadow'))
  const composer = {
    dispose: () => {
      disposed.push('composer')
    },
  } as unknown as Parameters<
    typeof disposeBoard3dRendererResources
  >[0]['composer']
  const skyTexture = {
    dispose: () => {
      disposed.push('sky')
    },
  } as unknown as CanvasTexture
  const renderer = {
    dispose: () => {
      disposed.push('renderer')
    },
    domElement: { remove: () => undefined },
  } as unknown as WebGLRenderer

  const nextGround = disposeBoard3dRendererResources({
    nodes: new Map<number, EntityNode>(),
    entityGroup: new Group(),
    shadowGeometry: { dispose: () => undefined } as PlaneGeometry,
    disposeMaterials: () => undefined,
    shadowTexture: { dispose: () => undefined } as CanvasTexture,
    world: new Group(),
    groundVisuals: {
      groundMesh: null,
      playAreaFillMesh: null,
      cellGrid: null,
    },
    composer,
    renderer,
    skyTexture,
    lights: [ownedLight],
  })

  assert.deepEqual(disposed, [
    'shadow',
    'shadow-pass',
    'composer',
    'sky',
    'renderer',
  ])
  assert.equal(nextGround.groundMesh, null)
})
