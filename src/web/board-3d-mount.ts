import type { GameState } from '../logic/types.js'
import type { Board3dRendererRuntime } from './board-3d-renderer-runtime.js'

export type Board3dLazyModule = {
  createBoard3dRenderer: () => Board3dRendererRuntime
}

export type LazyBoard3d = {
  // draw 每次重绘都会调它：渲染器未就绪时只记录目标 board，chunk 到达后
  // 一次性 mount + 同步最新 state；就绪后与旧的同步路径完全一致。
  mountAndSync: (board: HTMLElement, state: GameState) => void
  unmount: () => void
  dispose: () => void
  // 已就绪的渲染器（hover/射线拾取用），未加载时为 null。
  renderer: () => Board3dRendererRuntime | null
  // 菜单空闲时预热：建渲染器并跑一帧编译全部 shader——首次进关卡不再
  // 卡 shader 编译风暴。canvas 尚未入 DOM，预热帧不可见。
  preload: () => void
}

type LazyBoard3dOptions = {
  loadModule: () => Promise<Board3dLazyModule>
  // 判定发起挂载的 board 是否仍是当前视图：chunk 到达时用户可能已经
  // 退回菜单或换了关卡，迟到的挂载必须丢弃。
  isCurrentBoard: (board: HTMLElement) => boolean
  // 挂载生效时同步的状态：用最新值而不是发起时的快照，避免竞态丢步。
  latestState: () => GameState
}

export const createLazyBoard3d = (options: LazyBoard3dOptions): LazyBoard3d => {
  const { loadModule, isCurrentBoard, latestState } = options

  let rendererPromise: Promise<Board3dRendererRuntime | null> | null = null
  let renderer: Board3dRendererRuntime | null = null
  let pendingBoard: HTMLElement | null = null
  let disposed = false

  // Mount and menu preload share one creation attempt. A failed import or
  // WebGL setup is retryable. Disposal also invalidates an in-flight import.
  const ensureRenderer = (): Promise<Board3dRendererRuntime | null> =>
    (rendererPromise ??= loadModule()
      .then((mod) => {
        if (disposed) return null
        renderer = mod.createBoard3dRenderer()
        return renderer
      })
      .catch(() => {
        rendererPromise = null
        return null
      }))

  const applyPendingMount = (ready: Board3dRendererRuntime | null): void => {
    const board = pendingBoard
    pendingBoard = null
    if (!ready || disposed || !board || !isCurrentBoard(board)) return
    ready.mount(board)
    ready.sync(latestState())
  }

  return {
    mountAndSync: (board, state) => {
      if (disposed) return
      if (renderer) {
        renderer.mount(board)
        renderer.sync(state)
        return
      }
      if (!pendingBoard) void ensureRenderer().then(applyPendingMount)
      pendingBoard = board
    },
    unmount: () => {
      pendingBoard = null
      renderer?.unmount()
    },
    dispose: () => {
      disposed = true
      pendingBoard = null
      renderer?.dispose()
      renderer = null
      rendererPromise = null
    },
    renderer: () => renderer,
    preload: () => {
      if (disposed) return
      void ensureRenderer().then((ready) => {
        if (!ready || disposed) return
        try {
          ready.prewarm()
        } catch {
          // Warm-up is optional. The first visible render can compile instead.
        }
      })
    },
  }
}
