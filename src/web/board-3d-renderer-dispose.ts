import type {
  CanvasTexture,
  DirectionalLight,
  Group,
  PlaneGeometry,
  WebGLRenderer,
} from 'three'
import type { EffectComposer } from 'postprocessing'

import { disposeGroundVisuals } from './board-3d-ground.js'

import type { GroundVisuals } from './board-3d-ground.js'
import type { EntityNode } from './board-3d-node-types.js'

type DisposeBoard3dRendererResourcesArgs = {
  nodes: Map<number, EntityNode>
  entityGroup: Group
  shadowGeometry: PlaneGeometry
  disposeMaterials: () => void
  disposeBatches?: () => void
  shadowTexture: CanvasTexture
  world: Group
  groundVisuals: GroundVisuals
  composer: EffectComposer
  renderer: WebGLRenderer
  skyTexture: CanvasTexture
  lights: readonly DirectionalLight[]
}

export const disposeBoard3dRendererResources = (
  args: DisposeBoard3dRendererResourcesArgs,
): GroundVisuals => {
  const {
    nodes,
    entityGroup,
    shadowGeometry,
    disposeMaterials,
    disposeBatches,
    shadowTexture,
    world,
    groundVisuals,
    composer,
    renderer,
    skyTexture,
    lights,
  } = args

  for (const node of nodes.values()) {
    node.cardSlot?.release()
    node.shadowSlot?.release()
    if (node.outlineAnchor?.parent) entityGroup.remove(node.outlineAnchor)
    node.shadowMaterial.dispose()
  }
  nodes.clear()
  disposeBatches?.()

  shadowGeometry.dispose()
  disposeMaterials()
  shadowTexture.dispose()

  const nextGroundVisuals = disposeGroundVisuals(world, groundVisuals)

  // DirectionalLight owns its shadow render targets; renderer.dispose()
  // does not traverse scene lights to release them.
  for (const light of lights) light.dispose()

  // pmndrs EffectComposer.dispose cascades to every pass, the shared depth
  // target and both frame buffers — no manual per-pass release needed.
  composer.dispose()
  skyTexture.dispose()
  // The toon gradient map is a module-wide singleton shared by every
  // renderer's materials — freeing it here would orphan the texture any
  // other live renderer still references. Context teardown reclaims it.
  renderer.dispose()
  renderer.domElement.remove()

  return nextGroundVisuals
}
