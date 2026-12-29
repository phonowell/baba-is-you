# Solver handoff

## Scope and trusted boundaries

`src/logic/solve.ts` searches through the real pure `step()` engine.
`solve-state.ts` computes search keys.
`solve-frontier.ts` owns node paths, queue ordering and heuristic scores.
`src/tools/solve-levels.ts` owns CLI/IO. Replay format, golden source consistency
and build binding belong to [Level data & goldens](./level-data.md).
Algorithm changes must preserve replayable wins and distinguish budget limits
from search exhaustion. Earlier sweep counts/indices are not a current coverage
report; recompute against the current campaign before resuming.

## Search model

- Strategies: BFS, greedy, A*, weighted A*, beam and macro. `auto` cascades
  BFS → macro → weighted A* → beam under bounded budgets.
- Search nodes share parent/code pointers; the final path is reconstructed on
  success. `stateKey` hashes persistent item identity/state, property order,
  room state, converted-empty memory and relevant turn-dependent behavior.
  Inspect the current key implementation before removing fields; equal visible
  positions do not imply equal futures.
- `prepareStep` shares a non-idle rule frame among directional siblings; waits
  use ordinary `step(state, null)` in all strategies. Conversion or contact can
  change a board before the player gains control, so the engine decides whether
  a wait advances the board. A `changed: false` successor must keep the
  original state, matching gameplay/replay consumption.
- Macro floods reachable approaches and emits push/pull/goal/condition/door/tele
  intents using real intermediate steps. Its depth cap counts decisions while
  returned depth counts input moves. Flood deduplication is an approximation;
  macro/beam failure is not a general unsolvability proof.
- `solveToLayout` drives waypoint re-solving. Layout matches omit some history;
  the final complete input sequence must still replay to a win.

Results are `solved`, `exhausted` or `cutoff` (depth/states/timeout, or beam's
truncated exhaustion). Only a winning replay establishes success. Exhaustion is
relative to this engine and search abstraction, not proof about the official game.

## Commands and safe output

```sh
rtk pnpm exec tsx src/tools/solve-levels.ts --only 'title fragment' \
  --strategy auto --timeout-ms 30000 --max-depth 64 \
  --skip-goldens goldens --emit-goldens tools-out/solve/new \
  --out tools-out/solve/report.json
```

| Option / operation | Purpose |
| --- | --- |
| `--start N --end N`, `--mod k/n`, `--level <file>` | Restrict corpus or choose a fixture; validate indices against current data |
| `--max-states`, `--beam-width`, `--max-depth`, `--timeout-ms` | Explicit search budgets |
| `--resolve-goldens <dir>` | Compress undo detours, solve sparse waypoint segments, replay-verify the splice; fall back when not improved |
| `--seg-timeout-ms`, `--seg-max-states`, `--waypoint-stride` | Segment budgets and positive waypoint stride |
| `--improve-goldens <dir>` | Bounded BFS improvement/optimality check |
| `--skip-goldens <dir>` | Skip coverage only after candidate binding and winning replay verification |

Use one solver process at a time on this machine (previous sweeps overheated it).
Put trial output in ignored `tools-out/`, then promote only replay-verified
records. Wired records receive `levelIndex` only after winning on that campaign
board; unwired records retain their recorded embedded layout. Preserve nested
names and never replace a better record with a worse same-run candidate.

Community import uses `src/tools/import-solutions.ts --solutions <dir>` or
`--solutions-json <file>`, with `--prefer-better`, `--skip-goldens` and
`--emit-goldens`. Titles identify candidates, not proof of board equivalence.

## Official oracle diagnostics

The local game dump is the semantics reference. Earlier headless Lua tooling
lived in ignored `tools-out/oracle/`; these scripts and temporary archive paths
are optional local diagnostics, not clean-checkout requirements. If reconstructing
that oracle, preserve the important fidelity rules:

- Include `letterunits.lua` and per-unit type-5 metadata for letter spelling.
- Removal stubs mark DEAD so old unit-map entries cannot block movement.
- Clear full per-turn native state (`smallclear`), including TELE and movement
  bookkeeping, rather than accidentally testing once-per-session behavior.
- Drive `movecommand` → `block` → `fallblock`, then recollect changed code.
- Compare the same board and inputs in both engines; a recording losing in both
  can be stale, and a shim divergence is not automatically an engine bug.

Past resolved engine gaps are not an active task list. Historical review
reasoning is isolated in [the archive](./archive/README.md).

## Work still worth resuming

1. Recompute corpus coverage and current title/index mapping, then run a second
   cutoff pass with explicit larger budgets. Old unverified targets included
   BABAS ARE YOU, ONE-WAY ENTRANCE, PARADE, THE BOX, WRITTEN INSTRUCTIONS and
   PLANET BABA; check whether a valid current recording already covers each.
2. Recheck the fixture `levels/1-the-lake/2-turns.txt` and stale-layout recordings
   (`1/7-0`, `5/extra-2`, `3/7-0`) before trying to bind them to newer boards.
3. Deliberately harden layout signatures for facing if needed, with a plan for
   old-but-valid embedded layouts; never bulk-drop records merely for drift.
4. WORD-rule convergence in self-sustaining cycles remains an engine-dependent
   question from the old review. Obtain official behavior before changing the
   deterministic fixed-point fallback.

The live [solver plan](../plans/task_plan_solver-sweep.md) holds the next action
and acceptance gates. For CPU work use `pnpm bench` and a fresh profile rather
than the removed sweep logs or old test totals.
