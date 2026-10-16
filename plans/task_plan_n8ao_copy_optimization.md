# N8AO copy optimization

Historical validation record. The [6 ms renderer work](./task_plan_gpu_6ms.md)
replaced this AO pipeline with FXAA and retired its dependency, declaration and
three dependency-specific tests. The exact source/dist patch is preserved in
[the archive](../docs/archive/n8ao@2.0.1.patch), SHA-256
`1a2720d54aee4dd7ca6ddbb6cac77ec1834ade71fc3a240627d5898c84931421`.
References below to package registration, test files and release hashes describe
the completed historical state; they are not current installation instructions.

## Goal and acceptance

Remove redundant full-screen N8AO work while preserving the current AO samples,
denoising, transparency, MSAA, color handling and demand-driven rendering. A
smaller pass count is engineering evidence; only controlled hardware GPU timing
can establish a frame-time gain. The inherited 8 ms p95 / 12 ms p99 goals remain
unmet until measured otherwise.

## Sequence and ownership

| Stage | Owner | Status |
| --- | --- | --- |
| Audit dependency branches, target aliasing and color semantics | Copy audit | Complete; no blocking finding in candidate |
| Establish original artifact and hardware measurement window | Measurement | Complete; A/A stability gate rejected |
| Select minimal reproducible package patch | Delivery / coordinator | Candidate applied; coordinator approved scope |
| Add focused dependency regression coverage | Delivery | Three real-dependency tests pass; type check passes |
| Compare exact old/new artifacts and visual output | Measurement | Complete; pixel/draw and independent standard-browser checks pass |
| Final check, standard build and bounded conclusion | Delivery | Complete; local copy removal verified, smoothness unproven |

## Constraints and current findings

- Work in the shared checkout, preserving prior uncommitted work and the
  original promo video. No worktree, stash, resets or broad dependency upgrade.
- `n8ao@2.0.1` resolves through `dist/N8AO.js`; source-only edits do not affect
  the application. Use a small pnpm patch with its lockfile identity so clean
  dependency installation can reproduce it.
- Keep the accumulation copy: the current preset uses half resolution, and its
  alpha write also affects the existing upsampling normal interpretation. Direct
  access to blurred AO changes that behavior; emulating it would add complexity.
- Validate real dependency behavior with an instrumented renderer, then use the
  existing full suite for runtime stop, resize, release and post-dispose guards.
- No checks, build or screenshot readback during hardware timing. Measurement
  owns browser operations and accepts explicit artifact/hash handoffs.

## Candidate and reproducibility

The patch changes only `N8AOPostPass` source and its actual distributed entry.
Composition writes directly to compatible offscreen targets. Screen, alias,
size/format/color-space/internal-format/viewport mismatch, scissor and stencil
cases retain the existing internal-target-plus-copy path. The direct draw uses
the old copy material's depth test/function, restoring composition state in a
`finally` block; both materials already disable depth writing and share default
color-write/blending state. No target allocation, resizing or disposal changes.

`pnpm-workspace.yaml` registers `patches/n8ao@2.0.1.patch`; lockfile changes are
limited to its hash and references. No dependency version or package.json change.
An original package extracted with `pnpm patch --ignore-existing` accepted the
patch cleanly; patched source and dist bytes match the installed package. Dist
SHA-256: `42e7b7299d28ec8abd3c3a58ed3b1dd771c052db1878fab737645b5a923d8a1c`.

Three regression tests invoke the actual installed pass with an instrumented
renderer: direct HDR/MSAA routing and half-resolution accumulation/history;
ten incompatible target/screen/stencil cases; depth-state restoration on draw
failure. Final `pnpm check` passes: **968 tests**, **0 failed/skipped**, test
duration **14.012 s**; lint/type check pass. The existing **333 goldens** and
their per-input state hashes remain unchanged and pass in this suite.

Standard `pnpm build` passes. `release-local/baba-is-you.html` is **611,549 bytes**,
SHA-256 `e2ae13a3824287b9ea5d70c1c08329222cce07a9bbfad046cbd606423419ea20`;
renderer chunk `board-3d-lazy-OZCRNOV3.js`. Browser validation owns the load window
after this build; no test or build runs concurrently with it.

## Measurement gate and remaining validation

Reference hardware is Apple M4, ANGLE Metal. The last bounded original-code A/A
windows at fixed visible tier 0 / DPR 1 produced p95 **21.18 / 12.40 / 11.08 ms**
with **131 / 132 / 132** valid frames. Max/min **1.91** exceeds the predeclared
**1.20** gate. Disjoint, pending and errors were zero; this still rejects a
performance A/B inference. Earlier headless/headed trials changed multiple
conditions and cannot identify the cause. Raw evidence and method are in
`tools-out/gpu-copy-measurement-notes.md` and `tools-out/gpu-copy-aa-bounded.json`.

Static pixel validation uses the exact standard build's code in an ignored
diagnostic HTML with scene/quality references injected after unpacking; the
standard HTML itself is unchanged. The same installed artifact can
select the fallback by supplying `true` for the fifth `stencilTest` argument,
without changing renderer stencil state. Pixel A/A must first establish stable
noise; the predefined A/B limit is maximum channel difference 1/255 and at most
0.1% changed pixels. Timing and screenshot/readback stay separate.

## Final evidence and bounded outcome

- **Local copy removal verified; smoothness unproven.** The coordinator approved
  retaining this patch after independent review and the checks below. AO quality,
  transparency, 4× MSAA, accumulation/history and render scheduling are unchanged.
- Static entry frames for **BABA IS YOU** (level 0/menu 0) and **WELCOME TO THE
  MUSEUM!** (level 430/menu 241) used **1272×716**, DPR 1, tier 0, AO samples 8,
  denoise samples 8 / iterations 2, half resolution, accumulation off and automatic
  transparency enabled. Composer input/output remained HalfFloat RGBA HDR with
  4× MSAA. These are two static scenes, not exhaustive dynamic or display-mode
  coverage.
- Both scenes passed fallback A1/A2, direct B, fallback A3 and default-direct
  comparisons: all **910,752 RGBA pixels were byte-identical**, maximum channel
  difference **0**. Intro draw count **67→66**, Museum **53→52**; final copy
  **1→0**, composition remained **1**. GL and app errors were zero. No total
  allocation reduction is claimed: snapshots after visiting fallback were
  unchanged at 44 textures / 32 framebuffers / 6 renderbuffers. Evidence:
  `tools-out/gpu-copy-pixels.json`, `.txt`, and `gpu-copy-artifact.json`.
- An independent load of the unmodified standard HTML reached ready state;
  resize **1272×716→1000×700** synchronized canvas sizing. Disposal removed the
  probe and all canvases; subsequent Enter left both absent. Evidence:
  `tools-out/gpu-copy-standard-lifetime.txt`. Existing runtime tests also cover
  RAF stop, resource release and rejection of later work after disposal.
- A bounded **30-pair** local GPU query found fallback/direct p50
  **11.252 / 11.222 ms**. Estimated paired mean difference **1.213 ms** had
  bootstrap 95% interval **[-0.204, 2.729] ms**, crossing zero; only **16/30**
  pairs favored direct. The small-sample p95 values **17.495 / 13.200 ms** do not
  support a tail-performance claim. Evidence: `tools-out/gpu-copy-local-timer.json`.
  No further performance A/B runs are justified after the original A/A gate
  failed. The 8 ms p95 / 12 ms p99 smoothness targets remain unestablished.
- Final whitespace/diff check passes; all four local links in the renderer page
  resolve. Prior workspace changes and the original promo video remain present.

The next performance investigation needs a stable hardware baseline or a trace
explaining identical-work timing drift. This patch removes known redundant work;
it does not establish faster whole-game GPU frames.
