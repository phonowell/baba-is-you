import assert from 'node:assert/strict'
import test from 'node:test'

import { registerAppLifecycle } from './app-lifecycle.js'

const createFixture = (useIdle = true) => {
  const idle = new Map<number, IdleRequestCallback>()
  const root = new EventTarget() as HTMLElement
  const timers = new Map<number, TimerHandler>()
  const target = Object.assign(new EventTarget(), {
    ...(useIdle ? {
      requestIdleCallback: (cb: IdleRequestCallback) => idle.set(1, cb).size,
      cancelIdleCallback: (id: number) => idle.delete(id),
    } : {}),
    setTimeout: (callback: TimerHandler) => timers.set(1, callback).size,
    clearTimeout: (id: number) => timers.delete(id),
  }) as unknown as Window
  const mount = () => {
    const calls: string[] = []
    const dispose = registerAppLifecycle({
      root,
      handleRootPointerOver: () => calls.push('hover'),
      pointerHandlers: {
        onPointerDown: () => calls.push('down'),
        onPointerMove: () => calls.push('move'),
        onPointerUp: () => calls.push('up'),
        onPointerCancel: () => calls.push('cancel'),
        onPointerLeave: () => calls.push('leave'),
      },
      handleRootClick: () => calls.push('click'),
      handleWindowKeydown: () => calls.push('key'),
      draw: () => calls.push('draw'),
      preloadBoard3d: () => calls.push('preload'),
      disposeBoard3d: () => calls.push('renderer'),
      onDispose: () => calls.push('app'),
    }, target)
    return { calls, dispose }
  }
  const input = () => {
    root.dispatchEvent(new Event('click'))
    target.dispatchEvent(new Event('keydown'))
  }
  const hide = (persisted: boolean) =>
    target.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }))
  return { mount, root, target, timers, idle, input, hide }
}

test('cancelled navigation and back-forward cache preserve input until permanent page exit', () => {
  const { mount, target, timers, input, hide } = createFixture()
  const app = mount()
  target.dispatchEvent(new Event('beforeunload'))
  input()
  hide(true)
  target.dispatchEvent(new Event('pageshow'))
  input()
  target.dispatchEvent(new Event('resize'))
  assert.equal(timers.size, 1)
  hide(false)
  assert.equal(timers.size, 0)
  input()
  app.dispose()
  assert.deepEqual(app.calls, ['click', 'key', 'click', 'key', 'renderer', 'app'])
})

test('a stale disposer cannot tear down a remounted app', () => {
  const { mount, input, hide } = createFixture()
  const prior = mount()
  prior.dispose()
  const current = mount()
  prior.dispose()
  input()
  assert.deepEqual(current.calls, ['click', 'key'])
  hide(false)
  assert.deepEqual(prior.calls, ['renderer', 'app'])
  assert.deepEqual(current.calls, ['click', 'key', 'renderer', 'app'])
})

test('permanent exit cancels scheduled preload for idle callbacks and fallback timers', () => {
  for (const useIdle of [true, false]) {
    const { mount, root, hide, timers, idle } = createFixture(useIdle)
    const app = mount()
    const scheduled = useIdle ? idle : timers
    hide(true)
    assert.equal(scheduled.size, 1)
    hide(false)
    root.dispatchEvent(new Event('pointerdown'))
    root.dispatchEvent(new Event('pointerover'))
    assert.equal(scheduled.size, 0)
    assert.deepEqual(app.calls, ['renderer', 'app'])
  }
})
