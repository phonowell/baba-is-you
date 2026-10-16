import assert from 'node:assert/strict'
import test from 'node:test'
import type { TestContext } from 'node:test'

import {
  DirectionalLight,
  FogExp2,
  HalfFloatType,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector2,
} from 'three'
import type { ShaderMaterial, WebGLRenderer } from 'three'
import { EffectComposer } from 'postprocessing'

import { CLAY_PRESET } from './clay-config.js'
import { createBoard3dPostPasses } from './board-3d-renderer-scene.js'
import { createBoard3dRendererViewController } from './board-3d-renderer-view.js'

const createViewport = (context: TestContext, deviceRatio: number) => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const viewportWindow = { devicePixelRatio: deviceRatio }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: viewportWindow })
  context.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  let ratio = 1
  let width = 1
  let height = 1
  const styleUpdates: (boolean | undefined)[] = []
  // Fake only the renderer's viewport/GL-capability boundary. The real
  // composer and effects must propagate drawing-buffer sizes themselves.
  const renderer = {
    outputColorSpace: SRGBColorSpace,
    getContext: () => ({ getContextAttributes: () => ({ alpha: false }) }),
    getSize: (size: Vector2) => size.set(width, height),
    getDrawingBufferSize: (size: Vector2) =>
      size.set(Math.floor(width * ratio), Math.floor(height * ratio)),
    setPixelRatio: (next: number) => { ratio = next },
    setSize: (nextWidth: number, nextHeight: number, updateStyle?: boolean) => {
      width = nextWidth
      height = nextHeight
      styleUpdates.push(updateStyle)
    },
  } as unknown as WebGLRenderer
  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType })
  const camera = new PerspectiveCamera()
  const { passes, bloomEffect, hueSaturationEffect, vignetteEffect } =
    createBoard3dPostPasses(camera, CLAY_PRESET)
  for (const pass of passes) composer.addPass(pass)
  context.after(() => composer.dispose())
  const view = createBoard3dRendererViewController({
    preset: CLAY_PRESET,
    camera,
    fog: new FogExp2(CLAY_PRESET.sceneBackground, CLAY_PRESET.fog.density),
    renderer,
    composer,
    bloomEffect,
    hueSaturationEffect,
    vignetteEffect,
    leftLight: new DirectionalLight(),
    rightLight: new DirectionalLight(),
    updateLightShadowCamera: () => {},
  })
  const container = { clientWidth: 1000, clientHeight: 700 }
  const update = () => view.updateViewport(container as HTMLElement, 33, 18)
  const texels = () => {
    const material = passes[1].fullscreenMaterial as ShaderMaterial
    return material.uniforms.resolution?.value.toArray()
  }
  return { view, update, texels, viewportWindow, container, composer, styleUpdates }
}

test('viewport keeps CSS dimensions while composer and FXAA follow the internal pixel budget', (context) => {
  const { update, texels, container, composer, styleUpdates } = createViewport(context, 2)
  assert.equal(update(), true)
  assert.deepEqual(texels(), [850, 595])
  assert.equal(composer.inputBuffer.width, 850)
  assert.equal(composer.inputBuffer.height, 595)
  assert.deepEqual([container.clientWidth, container.clientHeight], [1000, 700])
  assert.equal(update(), false)
  container.clientWidth = 1200
  container.clientHeight = 800
  assert.equal(update(), true)
  assert.deepEqual(texels(), [1020, 680])
  assert.ok(styleUpdates.every((updateStyle) => updateStyle === false))
})

test('quality ceilings stay monotone without confusing the cap with a lower device DPR', (context) => {
  const { view, update, texels, viewportWindow } = createViewport(context, 0.5)
  assert.equal(update(), true)
  assert.deepEqual(texels(), [500, 350])
  assert.equal(view.setPixelRatioCap(0.75), false)
  viewportWindow.devicePixelRatio = 2
  assert.equal(update(), true)
  assert.deepEqual(texels(), [750, 525])
  assert.equal(view.setPixelRatioCap(1.2), false)
  assert.deepEqual(texels(), [750, 525])
  assert.equal(view.setPixelRatioCap(0.65), true)
  assert.deepEqual(texels(), [650, 455])
})
