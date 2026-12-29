# Web app architecture

## Boundary and flow

`src/web/app.ts` assembles the browser application. `src/view` owns shared
commands, input mappings and render vocabulary; `logic` owns game rules.
Web modules own DOM, timers, storage/subscriptions and renderer integration.
The only app modes are a flat level `menu` and `game`.

```text
keyboard / pointer / gamepad / HUD
  → src/view input mapping → GameCommand
  → app-controller: cooldown and actual handling
  → app-commands: command → action for the current mode
  → app-store → app-model reducer
  → changed snapshot → app-draw / hover / haptics / replay driver
```

| Responsibility | Owner |
| --- | --- |
| Composition, lazy campaign parse, teardown hook | `app.ts` |
| State/actions and pure reducer | `app-model.ts` |
| Snapshot change notification | `app-store.ts` |
| Command mapping and cooldown honesty | `app-commands.ts`, `app-controller.ts` |
| Keyboard/click, gestures, pad polling, hover | `app-events.ts`, `app-pointer.ts`, `app-gamepad.ts`, `app-hover.ts` |
| Menu/game DOM and update path | `app-draw.ts`, `app-game-view.ts`, `app-view-helpers.ts`, `style.css` (cascade order), `styles/` |
| Golden lookup/loading and playback timer | `app-goldens.ts`, `app-replay.ts` |
| Listener ownership and disposal | `app-lifecycle.ts` |
| Lazy renderer mount | `board-3d-mount.ts`, `board-3d-lazy.ts` |

## State and command honesty

The reducer owns selected campaign index, logical state, undo history, dialogs,
replay state and recorded custom boards. `toWebAppSnapshot` exposes the view
slice; `hasViewStateChanged` controls notifications. An unchanged dispatch
notifies nobody.

`GameCommand` in `src/view/input.ts` is the single verb set. All input sources
and HUD actions reuse it. `mapGameCommandToAction` returns an action only when
meaningful in the current mode: no-history undo, an inert menu wrap, ENTER
inside a running board, or most replay-time commands map to no work.
`handleGameCommand` reports handled only when state actually changed; an invalid
command must not consume cooldown, suppress browser defaults or trigger haptics.

Menu movement translates grid order back to campaign indices. Levels with bound
winning recordings sort first and contribute to the displayed solution count;
the full campaign remains in the grid. `app.ts` parses only titles initially and
lazily fills full `LevelData` slots on first access. Preview painting lives in
`menu-preview.ts`; this menu thumbnail is not a second gameplay renderer.

## Input and dialogs

Keyboard, swipe/tap and standard gamepad mappings live in `src/view/input*.ts`.
Pointer gestures dispatch at most one command per press. Portrait layout rotates
the app; pointer coordinates are transformed back before hit/gesture mapping.

Reference and replay-confirm dialogs block underlying commands, manage focus and
restore it on close. Gamepad dialog state must be read after same-frame toggles.
The Gamepad API needs polling while connected; the loop stops with no pad or on
dispose. Repeat timing and game cooldown are separate gates.

## Drawing and renderer mount

`app-draw.ts` is the draw entry, called by changed store snapshots, initial mount
and debounced resize. Menu selection updates in place to avoid restarting entry
animations and losing scroll. Game DOM rebuilds on board signature changes and
updates cheap fields in place. View transitions honor reduced motion.

`board-3d-mount.ts` imports the 3D stack lazily, guards asynchronous mount work
against unmount/dispose and supports retry after failure. Menu-idle preload can
prepare the renderer before entering a level. Permanent exit cancels the idle
callback or fallback timer. A late module cannot create a renderer after disposal.
Runtime/resource ownership,
render scheduling and visual policy belong to [the renderer page](./rendering-3d.md).

## Replay UI and async work

Golden format, verification and build-time binding belong to
[Level data & goldens](./level-data.md). Runtime `createGoldenStore` reads the
prebuilt index synchronously and loads the shared payload only when requested;
it resolves the requested record instead of parsing all recordings. Failed loads
clear memoized work so retry is possible.

Solution opens a confirmation because playback rebuilds the board. Cancel,
backdrop and Escape dismiss; confirm or Enter starts playback. A pending load
must still belong to the same game visit before it can start. Failure is visible
in the status area. During playback only back-to-menu is accepted.
`app-replay.ts` consumes one replay code per tick; its timer exists only during
playback and stops on completion, exit or dispose.

## App lifetime and packaged entry

`registerAppLifecycle` owns DOM listeners. A cached page keeps its listeners
for back/forward navigation. A non-cached `pagehide` or explicit teardown calls
`disposeApp`, which releases listeners,
subscriptions, gamepad/replay work and the renderer. Re-evaluating the bundle
uses `__baba_is_you_web_dispose__` to tear down the prior instance.
`window.__babaProbe()` exposes observable state for the isolated CDP driver;
see [browser setup](./README.md#browser-setup).

`host-gate.ts` checks deploy hosts before boot; local builds remain unlocked.
The pack loader and local/deploy payload boundaries are documented only in
[Deploy](./deploy.md).
