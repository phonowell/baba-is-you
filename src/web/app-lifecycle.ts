import type { AppPointerHandlers } from './app-pointer.js'

type AppLifecycleDeps = {
  root: HTMLElement
  handleRootClick: (event: MouseEvent) => void
  // Menu cell hover: pointerover (not pointermove — the swipe pipeline
  // already owns that channel) so each cell entry selects it once.
  handleRootPointerOver?: (event: PointerEvent) => void
  handleWindowKeydown: (event: KeyboardEvent) => void
  pointerHandlers?: AppPointerHandlers | null
  draw: () => void
  disposeBoard3d: () => void
  onDispose?: () => void
}

export const registerAppLifecycle = (
  deps: AppLifecycleDeps,
  target: Window = window,
): (() => void) => {
  const {
    root,
    handleRootClick,
    handleRootPointerOver = null,
    handleWindowKeydown,
    pointerHandlers = null,
    draw,
    disposeBoard3d,
    onDispose,
  } = deps

  const listeners = new AbortController()
  const { signal } = listeners
  let resizeTimer = 0
  const handleWindowResize = (): void => {
    target.clearTimeout(resizeTimer)
    resizeTimer = target.setTimeout(draw, 60)
  }

  const disposeApp = (): void => {
    if (signal.aborted) return
    listeners.abort()
    target.clearTimeout(resizeTimer)
    disposeBoard3d()
    onDispose?.()
  }

  root.addEventListener('click', handleRootClick, { signal })
  if (handleRootPointerOver) {
    root.addEventListener('pointerover', handleRootPointerOver, { signal })
  }
  if (pointerHandlers) {
    root.addEventListener('pointerdown', pointerHandlers.onPointerDown, { signal })
    root.addEventListener('pointermove', pointerHandlers.onPointerMove, { signal })
    root.addEventListener('pointerup', pointerHandlers.onPointerUp, { signal })
    root.addEventListener('pointercancel', pointerHandlers.onPointerCancel, { signal })
    root.addEventListener('pointerleave', pointerHandlers.onPointerLeave, { signal })
  }
  // Prevent Android's long-press context menu from interrupting swipes.
  root.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
  target.addEventListener('keydown', handleWindowKeydown, { signal })
  target.addEventListener('resize', handleWindowResize, { signal })
  target.addEventListener('pagehide', (event) => {
    // A cached page resumes with this same app instance.
    if (!event.persisted) disposeApp()
  }, { signal })

  return disposeApp
}
