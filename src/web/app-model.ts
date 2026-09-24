import { decodeReplayInput } from '../logic/replay-input.js'
import { createInitialState } from '../logic/state.js'
import { step } from '../logic/step.js'

import type { Direction, GameState, LevelData } from '../logic/types.js'

export type AppMode = 'menu' | 'game'

// An in-flight golden playback: the recorded input string is consumed one
// code per `replay-step` action by the replay driver. `null` means the
// player holds the controls.
export type ReplayState = {
  name: string
  inputs: string
  cursor: number
}

// View-facing replay progress (status line): which golden, how far in.
export type ReplayProgress = {
  name: string
  cursor: number
  total: number
}

export type WebAppSnapshot = {
  mode: AppMode
  // A slot in the menu's display order — not necessarily the level's
  // campaign index (env.menuOrder translates between the two).
  menuSelectedLevelIndex: number
  levelIndex: number
  state: GameState
  showReferenceDialog: boolean
  // The Solution button's confirmation modal — replay playback rebuilds
  // the board from the golden, so the click asks before it discards the
  // player's progress.
  showReplayConfirm: boolean
  replay: ReplayProgress | null
  // Set when a confirmed Solution load fails or resolves to nothing —
  // the status line carries the notice until the next board lifecycle
  // event or retry clears it.
  replayLoadFailed: boolean
  // Whether a `next` command can run — the last campaign level (or a
  // custom replay board) has none, so the outcome card must not offer a
  // dead Next Level verb.
  hasNextLevel: boolean
  // Undo is only a live verb with history behind it — the view disables
  // the button instead of offering a dead press.
  canUndo: boolean
}

export type WebAppStateData = Omit<
  WebAppSnapshot,
  'replay' | 'canUndo' | 'hasNextLevel'
> & {
  history: GameState[]
  lastGameActionMs: number
  levelCount: number
  replay: ReplayState | null
  // A level loaded outside the campaign list (a golden's recorded layout).
  // Restart rebuilds from it; entering/resetting a campaign level clears it.
  customLevel: LevelData | null
}

export type WebAppAction =
  | { type: 'close-reference-dialog' }
  | { type: 'close-replay-confirm' }
  | { type: 'enter-game'; index: number }
  | { type: 'mark-game-action-handled'; nowMs: number }
  | { type: 'move'; direction: Direction | null }
  | { type: 'open-replay-confirm' }
  | { type: 'replay-load-failed' }
  | { type: 'replay-step' }
  | { type: 'reset-level'; index: number; level?: LevelData }
  | { type: 'return-to-menu' }
  | { type: 'select-menu-level'; index: number }
  | { type: 'start-replay'; name: string; inputs: string; level: LevelData }
  | { type: 'toggle-reference-dialog' }
  | { type: 'undo' }

// Reducer environment: the campaign level list plus the menu's display
// order — a permutation mapping each grid slot to its campaign level
// index. Omitted means the menu shows campaign order verbatim.
export type WebAppEnvironment = {
  levels: LevelData[]
  menuOrder?: readonly number[]
}

const clampLevelIndex = (levelCount: number, index: number): number => {
  if (levelCount <= 0) return 0
  return Math.max(0, Math.min(levelCount - 1, index))
}

// Menu-facing indexes are grid slots; the campaign level behind a slot
// resolves through the display order.
const levelIndexForMenuIndex = (
  env: WebAppEnvironment,
  menuIndex: number,
): number => env.menuOrder?.[menuIndex] ?? menuIndex

// Reverse lookup — returning from a board reselects the slot that shows
// the played level.
const menuIndexForLevelIndex = (
  env: WebAppEnvironment,
  levelIndex: number,
): number => {
  const menuIndex = env.menuOrder?.indexOf(levelIndex) ?? -1
  return menuIndex >= 0 ? menuIndex : levelIndex
}

export const createInitialWebAppState = (
  env: WebAppEnvironment,
): WebAppStateData => {
  const firstLevel = env.levels[0]
  if (!firstLevel) throw new Error('No levels available.')

  return {
    mode: 'menu',
    menuSelectedLevelIndex: 0,
    levelIndex: 0,
    history: [],
    levelCount: env.levels.length,
    state: createInitialState(firstLevel, 0),
    showReferenceDialog: false,
    showReplayConfirm: false,
    replay: null,
    replayLoadFailed: false,
    customLevel: null,
    lastGameActionMs: 0,
  }
}

export const toWebAppSnapshot = (
  stateData: WebAppStateData,
): WebAppSnapshot => ({
  mode: stateData.mode,
  menuSelectedLevelIndex: stateData.menuSelectedLevelIndex,
  levelIndex: stateData.levelIndex,
  state: stateData.state,
  showReferenceDialog: stateData.showReferenceDialog,
  showReplayConfirm: stateData.showReplayConfirm,
  replay: stateData.replay
    ? {
        name: stateData.replay.name,
        cursor: stateData.replay.cursor,
        total: stateData.replay.inputs.length,
      }
    : null,
  replayLoadFailed: stateData.replayLoadFailed,
  hasNextLevel:
    stateData.customLevel === null &&
    stateData.levelIndex < stateData.levelCount - 1,
  canUndo: stateData.history.length > 0,
})

export const hasViewStateChanged = (
  previous: WebAppStateData,
  next: WebAppStateData,
): boolean =>
  previous.mode !== next.mode ||
  previous.menuSelectedLevelIndex !== next.menuSelectedLevelIndex ||
  previous.levelIndex !== next.levelIndex ||
  previous.state !== next.state ||
  previous.showReferenceDialog !== next.showReferenceDialog ||
  previous.showReplayConfirm !== next.showReplayConfirm ||
  previous.replay !== next.replay ||
  previous.replayLoadFailed !== next.replayLoadFailed

export const reduceWebAppState = (
  stateData: WebAppStateData,
  action: WebAppAction,
  env: WebAppEnvironment,
): WebAppStateData => {
  const firstLevel = env.levels[0]
  if (!firstLevel) throw new Error('No levels available.')

  switch (action.type) {
    case 'select-menu-level': {
      if (stateData.mode !== 'menu') return stateData
      const nextIndex = clampLevelIndex(stateData.levelCount, action.index)
      if (nextIndex === stateData.menuSelectedLevelIndex) return stateData
      return {
        ...stateData,
        menuSelectedLevelIndex: nextIndex,
      }
    }
    case 'close-reference-dialog':
      if (!stateData.showReferenceDialog) return stateData
      return {
        ...stateData,
        showReferenceDialog: false,
      }
    case 'toggle-reference-dialog':
      return {
        ...stateData,
        showReferenceDialog: !stateData.showReferenceDialog,
        // One modal at a time — the confirm cannot stack under it.
        showReplayConfirm: false,
      }
    case 'open-replay-confirm':
      if (stateData.mode !== 'game' || stateData.showReplayConfirm) {
        return stateData
      }
      return {
        ...stateData,
        showReferenceDialog: false,
        showReplayConfirm: true,
        // A fresh ask is a retry — drop the last load's failure notice.
        replayLoadFailed: false,
      }
    case 'replay-load-failed':
      if (stateData.mode !== 'game' || stateData.replay) return stateData
      return {
        ...stateData,
        replayLoadFailed: true,
      }
    case 'close-replay-confirm':
      if (!stateData.showReplayConfirm) return stateData
      return {
        ...stateData,
        showReplayConfirm: false,
      }
    case 'enter-game': {
      // `action.index` is a menu grid slot — resolve the campaign level
      // behind it before resetting.
      const resetState = reduceWebAppState(
        stateData,
        {
          type: 'reset-level',
          index: levelIndexForMenuIndex(
            env,
            clampLevelIndex(stateData.levelCount, action.index),
          ),
        },
        env,
      )
      return {
        ...resetState,
        mode: 'game',
      }
    }
    case 'return-to-menu':
      if (stateData.mode !== 'game') return stateData
      return {
        ...stateData,
        mode: 'menu',
        menuSelectedLevelIndex: menuIndexForLevelIndex(
          env,
          stateData.levelIndex,
        ),
        history: [],
        showReferenceDialog: false,
        showReplayConfirm: false,
        replay: null,
        replayLoadFailed: false,
        customLevel: null,
      }
    case 'reset-level': {
      // `action.level` restarts a custom (golden-replayed) level in place;
      // without it the campaign list is the source and any custom level —
      // plus a lingering replay — is cleared.
      const custom = action.level ?? null
      const nextIndex = custom
        ? stateData.levelIndex
        : clampLevelIndex(env.levels.length, action.index)
      return {
        ...stateData,
        levelIndex: nextIndex,
        history: [],
        showReferenceDialog: false,
        showReplayConfirm: false,
        replay: null,
        replayLoadFailed: false,
        customLevel: custom,
        state: createInitialState(
          custom ?? env.levels[nextIndex] ?? firstLevel,
          nextIndex,
        ),
      }
    }
    case 'start-replay': {
      // Load the golden's own recorded level as the live board; leaving it
      // returns to the menu.
      return {
        ...stateData,
        mode: 'game',
        history: [],
        showReferenceDialog: false,
        showReplayConfirm: false,
        replayLoadFailed: false,
        customLevel: action.level,
        state: createInitialState(action.level, stateData.levelIndex),
        replay: {
          name: action.name,
          inputs: action.inputs,
          cursor: 0,
        },
      }
    }
    case 'replay-step': {
      const replay = stateData.replay
      if (stateData.mode !== 'game' || !replay) return stateData
      const code = replay.inputs[replay.cursor]
      if (code === undefined) {
        // Playback consumed the whole recording — controls return to the
        // player on the finished (recorded) state.
        return { ...stateData, replay: null }
      }
      const advanced: WebAppStateData = {
        ...stateData,
        replay: { ...replay, cursor: replay.cursor + 1 },
      }
      const decoded = decodeReplayInput(code)
      if (decoded.kind === 'skip') return advanced
      if (decoded.kind === 'undo') {
        const previous = stateData.history.at(-1)
        if (!previous) return advanced
        return {
          ...advanced,
          history: stateData.history.slice(0, -1),
          state: previous,
        }
      }
      const result = step(stateData.state, decoded.direction)
      if (!result.changed) return advanced
      return {
        ...advanced,
        history: [...stateData.history, stateData.state],
        state: result.state,
      }
    }
    case 'move': {
      if (stateData.mode !== 'game') return stateData
      if (stateData.replay) return stateData
      // A lost board still accepts turns: the world keeps simulating
      // (move/shift run without a `you`), and a respawned `you` or a
      // late win flips the status back — official levels like 82
      // (Baba Fields) rely on waiting past the defeat flag. Only a won
      // board is sealed.
      if (stateData.state.status === 'win') return stateData

      const result = step(stateData.state, action.direction)
      if (!result.changed) return stateData

      return {
        ...stateData,
        history: [...stateData.history, stateData.state],
        state: result.state,
      }
    }
    case 'undo': {
      if (stateData.replay) return stateData
      const previous = stateData.history.at(-1)
      if (!previous) return stateData
      return {
        ...stateData,
        history: stateData.history.slice(0, -1),
        state: previous,
      }
    }
    case 'mark-game-action-handled':
      return {
        ...stateData,
        lastGameActionMs: action.nowMs,
      }
  }
}
