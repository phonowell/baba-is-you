# CPU / GPU performance acceptance

## Goal and acceptance

Measure representative gameplay CPU and renderer work on fixed inputs, optimize
observed bottlenecks, and preserve gameplay, visual quality and resource lifetime.
Report CPU wall time, GPU elapsed queries and submission/upload proxies separately;
headless software rendering cannot establish hardware GPU performance.

The workspace already contains the documentation simplification, CPU indexing /
clone reductions, instance batching and test diagnostic optimization from the
previous pass. Preserve those changes and the untracked promotional video.

## Ownership and sequence

| Stage | Owner | Status / next action |
| --- | --- | --- |
| Fixed scenarios, inputs, environment and baseline | CPU / GPU audit agents | Baselines captured; measurements use exclusive windows |
| Evidence-led CPU / geometry optimization | CPU audit agent | Rule profile complete; benchmark CLI flush fix awaiting recheck; own same-color coplanar voxel meshing |
| GPU / renderer measurement and optimization | GPU audit agent | Actual GPU query / GL lifetime baseline captured; pass breakdown and targeted resource fix in progress |
| After measurements and lifetime checks | CPU / GPU audit agents | Captured; intro stays tier 0, MUSEUM late stalls change tier and invalidate full-window GPU comparison |
| Independent diff review, unified check / build | Acceptance agent | Diff review, check, benchmark CLI and standard build passed; final artifact handed to GPU owner |
| Short current guidance and bounded conclusion | Acceptance agent / coordinator | Current guidance updated; report verified geometry / release gains and unresolved GPU tails separately |

## Validation requirements

- Preserve every golden input and per-step state hash assertion.
- Changed rule behavior: full tests and type checking through `pnpm check`.
- Renderer runtime changes: RAF stops, resources release, size changes synchronize,
  and disposed runtimes reject later work.
- Build the final local HTML when needed for browser acceptance; no deployment.
- Test speed was already optimized before this round. Run one final full check
  after changes settle, plus necessary focused regression tests during work.
- Record p50 / p95 / p99 only where the sample population supports the claim;
  include run count, warmup, fixed inputs and measurement scope.

## Evidence and continuation

- Environment: Apple M4, macOS 27.0.1, Node.js 26.8.1 (owner-reported; browser
  backend and GPU query support still to be recorded).
- CPU protocol: all 333 existing goldens, original input / undo order, initial
  state and parsing excluded, only synchronous `step()` calls timed; one complete
  corpus warmup followed by three measured replays per level. Percentiles refer
  to individual `step()` samples, not display frames or input latency.
- The first CPU attempt overlapped a requested browser build and is discarded.
  The official baseline starts after `pnpm build:fast` completes; no browser,
  build or test workload overlaps timed measurement windows.
- Browser artifact preparation: `pnpm build:fast` passed, producing the current
  `release-local/baba-is-you.html` (629 KiB). This is a debug artifact, not a
  deployment build or a final acceptance substitute.
- Official CPU baseline: 89,649 timed `step()` calls, p50 **0.232334 ms**, p95
  **0.840458 ms**, p99 **1.402125 ms**, max **28.583750 ms**, sum **28.714 s**.
  The maximum is an isolated sample in PRIORITY LANE, not an established engine
  bottleneck. Stable tail candidates are JAYWALKERS UNITED (p95 2.604 ms) and
  ULTIMATE MAZE (p95 2.512 ms). Raw local evidence: `/tmp/baba-cpu-baseline.json`.
  The CPU owner is adding a reproducible golden mode to the existing benchmark.
- Independent review identified a renderer resource risk for GPU-owner validation:
  growing a batch replaces geometry attributes; Three.js only removes the current
  attributes on geometry disposal, so previously uploaded replaced attributes can
  outlive a batch. Scope is owned plate/frame/shadow geometry, not shared cached
  card geometry. Browser baseline is measuring actual GL resource lifetime before
  a targeted fix; no performance benefit is claimed yet.
- CPU profile follow-up: 15 replays each of four tail / dense scenes, 6,615
  instrumented `step()` samples. The original PRIORITY LANE maximum did not
  reproduce (max 2.717 ms). New JAYWALKERS / METEOR maxima overlap major GC events;
  this does not explain the original outlier or establish a new rule bottleneck.
  Profile instrumentation changes timing, so its percentiles are not an after
  comparison. Evidence: `/tmp/baba-cpu-profile-summary.json`,
  `/tmp/baba-cpu-gc-events.json`, `/tmp/baba-cpu-audit.cpuprofile`.
- Scope extension from the coordinator: CPU owner now owns same-color coplanar
  voxel-face merging (`voxel.ts` and its regression tests), GPU owner retains
  buffer lifetime fixes. Final hardware after must follow both implementations,
  unified check and a fresh build, at the same scene and quality tier as baseline.
  Record artifact/source identity; never sample a stale build.
- GPU pass diagnostic baseline: MUSEUM (campaign index 430), turn 12, tier 0,
  DPR 1, canvas 1272×716. Scene submission is about 2.070 million triangles and
  shadow submission about 2.065 million per applicable pass; these are geometry
  proxies that motivate same-color coplanar merging. Fine-grained Metal timer
  queries perturb scheduling and must not be added to infer total frame cost;
  final acceptance compares whole-frame queries. Local diagnostic evidence:
  `tools-out/render-perf-groups-baseline.txt` (ignored scratch).
- Whole-frame GPU baseline uses hardware ANGLE Metal Apple M4 with
  `EXT_disjoint_timer_query_webgl2`, shader prewarm, 3 s entry settling, then
  complete golden sequences at 180 ms/input, followed by 1.2 s settling.
  Viewport 1280×800, canvas 1272×716, DPR 1. Per-frame GPU p50 / p95 / p99:

  | Scene | Golden inputs | Valid GPU samples | GPU ms p50 / p95 / p99 | Tier |
  | --- | ---: | ---: | --- | --- |
  | 0 (intro) | 8 | 131 | 11.44 / 15.44 / 17.36 | 0 |
  | 430 (MUSEUM) | 42 | 498 | 20.56 / 25.37 / 28.24 | 0 |
  | 189 (METEOR STRIKE) | 223 | 2,200 | 11.17 / 17.47 / 22.93 | Mixed; finishes 3 / DPR .85 |

  No disjoint queries; some final pending queries had not become available and
  are excluded. METEOR's mixed-tier result cannot establish an optimization gain.
  Raw evidence: `tools-out/render-perf-baseline.json`. Intro's input-latency tail
  has only 8 inputs and is not a reliable broad percentile claim.
- Baseline repeated intro ↔ MUSEUM three times held GL resources at 454 buffers,
  42 textures, 32 framebuffers, 6 renderbuffers, 25 programs and 114 VAOs.
  Dispose left 10 / 7 / 4 / 0 / 7 / 0 respectively, with no later RAF; these
  nonzero residuals are a baseline to investigate, not complete-release proof.
  Browser resize synchronization and hidden-document view-transition aborts
  require explicit interpretation in after acceptance.
- Geometry A/B: 128 authored base sprites, one warmup and five alternating batches,
  using `voxelVolumeSoup` without Three.js allocation. Triangles **190,968 →
  39,504 (-79.3%)**; generation batch median **31.062 → 48.645 ms** (about
  **+0.137 ms/sprite**). This trades uncached geometry construction CPU for lower
  steady rendering work; it is not a CPU speedup. Evidence:
  `/tmp/baba-voxel-bench.mts`, `/tmp/baba-voxel-bench.json`.
- Independent review found no blocking issue in coplanar grouping, exact colors,
  six direction normals / winding, buffer teardown ownership or benchmark replay
  ordering. Added voxel reference test expands rectangles into colored unit faces
  and compares six-neighbor exterior coverage, including holes / relief / negative
  offsets. Real Three.js target disposal tests cover owned shadow maps.
- Unified `pnpm check` passed: lint, type checking, **964 tests**, **0 skipped**,
  test duration **12.382 s**. All **333 goldens / 30,256 inputs** still retain full
  per-input hash verification. Existing test-speed optimization was preserved.
- Persistent benchmark CLI accepted with `pnpm --silent bench --goldens 1`:
  complete 134,025-byte JSON parses with 333 recordings, 30,256 inputs/run and
  29,883 actual `step()` samples (undo / skip do not call step). This is a CLI
  functionality check, not an after speed claim. Local output:
  `/tmp/baba-cpu-cli-accepted.json`.
- Final standard `pnpm build` passed, producing 611,257 bytes (597 KiB), lazy
  renderer chunk `board-3d-lazy-YYYY6VVQ.js`, mtime `2026-10-16T14:46:28.548Z`.
  HTML SHA-256: `824cb3a62293ef61f13fa882b33807a7f8fb76e264763bffd81aa38c3d256d9a`.
  Aggregate source SHA-256 (256 source/script/config files, sorted relative paths
  and content separated by NUL):
  `6116f1c44986f4af26241eec1a16c5d3ccf0eedcb7595f793304faaeffb56e2e`.
  GPU after must load a new page from this artifact; no source/build/test mutation
  overlaps its timing window. Baseline was the earlier fast build, same runtime
  source before geometry / resource fixes; gzip packaging differs, so entry
  delivery time is not an isolated before/after CPU claim.
- Final hardware after: `tools-out/render-perf-after.json` / `.txt`, same whole
  input windows, no disjoint queries or GL error / context loss. Intro stayed at
  tier 0: GPU p50 **11.440 → 10.558 ms**, p95 **15.444 → 15.785 ms** (131 / 161
  valid samples). This does **not** establish a GPU tail-latency improvement.
  Submitted triangle median **596,521 → 88,639 (-85.1%)**, RAF callback CPU p95
  **1.5 → 1.2 ms** are distinct measurements.
- MUSEUM submitted triangle median **4,140,681 → 557,555 (-86.5%)**, RAF callback
  CPU p95 **2.1 → 1.5 ms**. After's complete play window ends tier 3 / DPR .85;
  its GPU p95 **64.954 ms** cannot be compared as the same tier to baseline
  **25.366 ms**. Three late RAF samples (inputs 34 / 39 / 41, zero based) took
  **86.7 / 108.2 / 232.5 ms**; input handlers stayed ≤4.7 ms, entry RAF ≤8.4 ms.
  Program count stayed 27 across entry/play. No trace yet distinguishes GC,
  driver compilation or measurement scheduling; do not invent the cause or
  claim the tail is fixed. Geometry reduction alone is not proof of GPU speedup.
  A read-only 42-step capacity audit found 362 initial entities, then 360 after
  input 23 with no later spawn/remove; inputs 34 / 39 / 41 have unchanged spec
  counts. Shadow capacity is already 512, and card counts cross no growth
  thresholds during these peaks. This does not support the new grow-time
  disposal branch as their direct trigger, but does not replace a browser trace
  of actual growth / win effects. Evidence: `/tmp/baba-museum-capacity.json`.
- Lifecycle after: three repeated intro ↔ MUSEUM rounds stabilized at 373 buffers,
  44 textures, 32 framebuffers, 6 renderbuffers, 27 programs and 96 VAOs.
  Dispose left **2 buffers / 5 textures / 3 framebuffers / 0 renderbuffers /
  7 programs / 0 VAOs** (baseline 10 / 7 / 4 / 0 / 7 / 0), with no further RAF or
  render work after attempted disposed operations. Baseline had also loaded the
  full METEOR scene; after had only intro / MUSEUM. These resource workloads are
  not paired: **454 → 373 live buffers and 10 → 2 residual buffers are separate
  observations, not measured savings or proof that the fixes release eight
  buffers**. The confirmed gains are the disposal mechanism and its regression
  assertions, not a resource percentage. Remaining GL
  residuals are not yet mapped to exact objects; full GL release is not
  established. N8AO's shallow disposal and shared fullscreen geometry are source
  leads, while Three.js placeholders / project shared textures may also remain;
  do not attribute every residual to one dependency. Browser resize is now
  verified: 1000×700 CSS / client dimensions → 850×595 canvas at DPR .85.
- Independent screenshot inspection found no obvious silhouette, color-boundary,
  hole, relief or shadow regression in MUSEUM at turn 0; idle animation phase
  differs. Images: `tools-out/render-perf-before.png`,
  `tools-out/render-perf-after.png`. This supplements the exterior-face equivalence
  regression; it is not a pixel-identical all-scenes visual proof.
- Final whitespace diff check and local links in the two changed guidance pages
  plus this plan passed (12 local links). Original untracked
  `baba-is-you-promo.mp4` remains untouched.

## Outcome and next useful action

Keep the confirmed buffer / light-target release fixes and visual-equivalent
geometry reduction, with the one-time geometry CPU tradeoff recorded. Whole-game
CPU speedup and hardware GPU p95 improvement remain unproven. Before another
runtime change, capture a trace of the late MUSEUM composer RAF stalls and map
the remaining GL objects to their owners; neither issue has a verified cause yet.
The benchmark and ignored diagnostic scripts / raw paths above make the measured
scope reproducible without adding another product diagnostic subsystem.
