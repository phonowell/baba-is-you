# Documentation map

Read [AGENTS.md](../AGENTS.md) for execution constraints, then only the page
that owns your task. Source and tests define current behavior; these pages
explain boundaries, ordering, and operational decisions.

| Question / task | Read | Code entry / fact owner |
| --- | --- | --- |
| Run or play locally | [README](../README.md) | `package.json` |
| Change rules, movement, conditions or turn order | [Logic](./logic-architecture.md) | `src/logic/step.ts`, `step/phase-list.ts`, `types.ts` |
| Change commands, menus, state or replay UI | [Web app](./web-architecture.md) | `src/web/app.ts`, `src/view/input.ts` |
| Change 3D visuals, resources or GPU work | [3D renderer](./rendering-3d.md) | `src/web/board-3d-renderer-runtime.ts` |
| Import levels/sprites or maintain golden data | [Level data & goldens](./level-data.md) | `src/tools/import-official-levels.ts`, `src/logic/goldens.test.ts` |
| Run or improve the level solver | [Solver handoff](./solver-handoff.md) | `src/logic/solve.ts`, `src/tools/solve-levels.ts` |
| Build, package or deploy | [Deploy](./deploy.md) | `scripts/build-single-html.ts`, `src/tools/deploy-worker.ts` |
| Capture the promotional video | [Promo workflow](../scripts/promo/README.md) | `scripts/promo/paths.ts`, `scenario.json` |

## Checks and inspection

`pnpm check` runs lint, type checking, and tests. `pnpm build` produces the
local HTML; command definitions belong to `package.json`. For CPU comparisons,
`pnpm bench [runs]` runs the existing fixed-input benchmark.
`pnpm --silent bench --goldens 3` emits JSON percentiles for the recorded winning
inputs, after one corpus warmup; it times synchronous `step()` only, excluding
parsing, undo and hash verification. `pnpm check` still verifies every golden
hash. Compare the same inputs, run count and machine conditions, with no build,
test or browser workload competing for the measurement window.

Browser checks use the project's isolated driver, not the everyday browser:

```sh
rtk pnpm cdp '' probe
rtk pnpm cdp '' key:enter probe
```

`scripts/cdp.ts` appends the query string to the local page and defines operations (`eval:`, `evalf:`,
`wait:`, `click`, `key:`, `shot:`, `throttle:`, `metrics:`).
`window.__babaProbe()` exposes app/renderer readiness, turn and quality state.
Use assertions/probes first; screenshots answer visual questions.

## Ownership and lifetime

- One fact, one owner: vocabulary in `types.ts`; input verbs in `view/input.ts`;
  turn order in `phase-list.ts`; rendering policy in the renderer page;
  golden format/binding in the data page; packaging in the deploy page.
  Other pages link there instead of maintaining parallel descriptions.
- Technical pages use English; operations/handoffs may use Chinese. Update the
  owning page when behavior or boundaries change, not every page in the tree.
- `plans/` holds live goals, acceptance and the next useful action, not logs of
  completed rounds. Close completed plans; Git history retains superseded work.
- [Historical evidence](./archive/README.md) is isolated from current guidance.
  Local `data/` and `tools-out/` are ignored scratch, not shipped dependencies.
  Third-party `.agents/skills/` packages are read only when a task invokes them.
