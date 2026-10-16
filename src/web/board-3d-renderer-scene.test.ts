import assert from 'node:assert/strict'
import test from 'node:test'

import { PerspectiveCamera } from 'three'
import type { ShaderMaterial } from 'three'
import type { Effect } from 'postprocessing'

import { CLAY_PRESET } from './clay-config.js'
import { createBoard3dPostPasses } from './board-3d-renderer-scene.js'

test('fused color pass preserves bloom before grading and owns every mood effect once', () => {
  const { passes, bloomEffect, hueSaturationEffect, vignetteEffect } =
    createBoard3dPostPasses(new PerspectiveCamera(), CLAY_PRESET)
  const [colorPass, antialiasPass] = passes
  // Test-only inspection locks the dependency's private stable sort/ownership
  // contract without exposing effect internals through the renderer's API.
  const effects = (colorPass as unknown as { effects: Effect[] }).effects
  assert.deepEqual(effects.map((effect) => effect.name), [
    'BloomEffect',
    'BrightnessContrastEffect',
    'HueSaturationEffect',
    'ToneMappingEffect',
    'VignetteEffect',
  ])
  assert.equal(effects[0], bloomEffect)
  assert.equal(effects[2], hueSaturationEffect)
  assert.equal(effects[4], vignetteEffect)
  // The composer stably sorts by attributes. A future convolution effect
  // must not silently move bloom across tone mapping when passes are fused.
  assert.ok(effects.every((effect) => effect.getAttributes() === 0))
  const released: string[] = []
  for (const effect of effects) {
    const dispose = effect.dispose.bind(effect)
    effect.dispose = () => { released.push(effect.name); dispose() }
  }
  colorPass.dispose()
  antialiasPass.dispose()
  assert.deepEqual(released, effects.map((effect) => effect.name))
})

test('FXAA filters the graded image at drawing-buffer resolution without a depth dependency', () => {
  const { passes } = createBoard3dPostPasses(new PerspectiveCamera(), CLAY_PRESET)
  const [colorPass, antialiasPass] = passes
  // Inspect real dependency effects to catch accidentally merging FXAA into
  // grading, where neighbouring samples would still read ungraded scene color.
  const effects = (antialiasPass as unknown as { effects: Effect[] }).effects
  assert.deepEqual(effects.map((effect) => effect.name), ['FXAAEffect'])
  for (const pass of passes) {
    pass.recompile()
    assert.equal(pass.needsDepthTexture, false)
  }
  const material = antialiasPass.fullscreenMaterial as ShaderMaterial
  for (const [width, height] of [[1272, 716], [2000, 1400], [1000, 700]] as const) {
    antialiasPass.setSize(width, height)
    assert.deepEqual(material.uniforms.resolution?.value.toArray(), [width, height])
    assert.deepEqual(material.uniforms.texelSize?.value.toArray(), [1 / width, 1 / height])
  }
  let releases = 0
  const fxaa = effects[0]
  assert.ok(fxaa)
  const dispose = fxaa.dispose.bind(fxaa)
  fxaa.dispose = () => { releases += 1; dispose() }
  colorPass.dispose()
  assert.equal(releases, 0)
  antialiasPass.dispose()
  assert.equal(releases, 1)
})
