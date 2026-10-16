# Level data & goldens

## Sources and generated boundaries

`src/levels.ts` aggregates generated `src/levels-data/*.ts` campaign packs.
Do not hand-edit packs or mirror their changing level count in documentation.
`LevelData` and metadata belong to `src/logic/game-types.ts`.

| Source | Parser | Purpose |
| --- | --- | --- |
| Campaign pack strings | `src/logic/parse-level.ts` | Shipped playable levels |
| `levels/**/*.txt` | `parse-level.ts` | Ported/handwritten fixtures and recorded boards; supports stacked entities |
| Inline ASCII/layer fixtures | `parse-ascii-level.ts` | Test/tool map art with palette metadata |

Text fixtures use semicolon-separated entity lists, for example
`Title Example; Size 8x6; Baba 1,1; baba 2,2`. Case distinguishes text from
objects; names without case use `!` for text, and `name@right` pins facing.
ASCII fixtures use metadata/legend entries and `---` separated layers; multiple
layers can stack entities. Keep entity multiplicity and initial facing intact.

## Official imports

`pnpm import-levels:official` reads an ignored local `data/baba` game dump and
regenerates campaign packs and their entry. `pnpm verify-levels:official` checks
conversion against that dump; it is optional for ordinary local setup and
requires data not distributed with this repository.

| Import responsibility | `src/tools/` owner |
| --- | --- |
| `.ld` sections and binary `.l` layers | `import-official-levels-parse.ts`, `-binary.ts` |
| Canonical objects and per-level overrides | `-object-table.ts`, `-tile-map.ts`, `-global-reference.ts` |
| Conversion/filtering and verification | `-convert.ts`, `-verify.ts` |
| Public import entry | `import-official-levels.ts` |
| Community level-code mapping | `build-level-code-map.ts` → `level-code-map.json` |
| Official sprite extraction | `import-official-sprites.ts` → `web/pixel-sprites/data/objects-official.ts` |

`leveltype=1` overworld maps participate in verification and reachability, not
playable campaign output; the app uses a flat menu. Admission in
`src/logic/level-admission.ts` filters missing win-condition vocabulary and
unreferenced map rooms. A verified golden on the same layout can exempt a dev
copy from reachability filtering. Titles alone cannot exempt another variant.
Fix import problems at the importer, then regenerate.

Generated official sprites can be replaced by authored sprites of the same name;
registry priority and visual behavior belong to [the renderer](./rendering-3d.md).

## Golden record and verification

`goldens/**/*.json` stores winning replay records:

```text
level: fixture path (or empty with another source)
levelIndex: optional campaign pin
levelData: optional embedded board actually recorded
inputs: u/d/l/r/w/z
initial, hashes[], final, status: state trajectory and outcome
```

`src/logic/replay-input.ts` owns the node-free input codec;
`replay.ts` replays through real `step()`, serializes persistent state and
hashes snapshots. `compressInputs` folds undo detours into the effective path.
Search-generated paths do not emit undo; community recordings can contain it.

`src/logic/goldens.test.ts` replays every record, checks hashes/outcome and checks
its layout against the campaign pin or fixture. Layout signatures in
`src/logic/helpers.ts` retain duplicate entities but ignore facing: a direction-only
board edit remains a known blind spot and requires deliberate replay verification.
Never repair a failed hash by resnapshotting without establishing the intended
semantics and a valid win.

Producers include `scripts/port-rust-goldens.ts`, solver emit/resolve/improve,
`src/tools/import-solutions.ts`, `scripts/resnapshot-goldens.ts` and
`scripts/rerecord-goldens.ts`. Keep an unwired recording's embedded board;
dropping it can silently point its inputs at a newer fixture layout.

## Build-time binding and runtime use

`src/web/app-golden-binding.ts` binds only matching layout signatures. A unique
layout binds directly; a unique title disambiguates duplicate matching layouts.
An explicit `levelIndex` wins only while its recorded layout still matches the
pinned board. A bare title never binds a different board.

`scripts/build-single-html.ts` verifies winning playback, emits the
`baba-golden-index` module (`levelIndex → name`) and a lazy `goldens.json` payload
containing bound records only. Redundant embedded campaign layouts are stripped.
The index drives menu solution ordering/counts and Solution visibility.
Runtime loading, confirmation, failure handling and playback lifetime belong to
[the web app](./web-architecture.md#replay-ui-and-async-work); packaging belongs
to [Deploy](./deploy.md).

Solver commands and unfinished coverage work live in [Solver handoff](./solver-handoff.md).
`data/` and `tools-out/` are ignored local scratch; diagnostic paths there are
optional tools, not maintained or shipped dependencies.
