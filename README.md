# Baba Is You

English | [中文](./README.zh-CN.md) | [日本語](./README.ja.md)

A Baba Is You implementation with a pure TypeScript rule engine and a Three.js
frontend. [Play online](https://auvya.com/baba).

## Run locally

Requires Node.js 20+ and pnpm (version pinned in `package.json`).

```sh
pnpm install
pnpm build
```

Open `release-local/baba-is-you.html` directly in a browser; the single file
works offline. `pnpm watch` rebuilds on changes. Run `pnpm check` for
[project checks](./docs/README.md#checks-and-inspection).
The optional official-data import/verification commands
require a local game dump; they are not part of ordinary setup.

## Play

- Menu: WASD/arrows select, PgUp/PgDn page, Enter/Space/N or click enters.
- Game: WASD/arrows move, Space waits, U/Z undoes, R restarts, Q returns to menu;
  N/Enter advances after a win.
- Touch: swipe moves, tap waits. Portrait phones use a rotated landscape layout.
- Standard gamepad: D-pad/left stick moves, A waits/enters, B undoes/backs out,
  X restarts, Start returns, Select opens controls.
- Solution plays a verified recording when one is available, after confirmation.
  During playback Q returns to the menu. Active rules appear below the board.

## Work on the project

Read [AGENTS.md](./AGENTS.md) for contributor constraints. Start behavior changes
with the [specifications](./specs/README.md). The [documentation map](./docs/README.md)
links to implementation guides. Find commands in [package.json](./package.json),
vocabulary declarations in [src/logic/types.ts](./src/logic/types.ts) and the
generated campaign entry in [src/levels.ts](./src/levels.ts).

Deploy output is a hosted shell/bundle with lazy payloads, separate from the
local single file. Build/deploy instructions and boundaries live in
[docs/deploy.md](./docs/deploy.md).
