# GPU smoothness acceptance

## Goal and budget

The previous pass reduced submitted geometry but did not improve measured GPU
p95: intro was 15.44 → 15.79 ms. That leaves too little of a 60 Hz frame's
16.67 ms for CPU submission and presentation, and cannot establish smoothness.
This pass targets whole-frame GPU p95 ≤ 8 ms and p99 ≤ 12 ms on the reference
Apple M4, and reports samples over 16.67 ms. These are acceptance targets, not
already achieved results; input/CPU and display latency remain distinct.

## Sequence and ownership

| Stage | Owner | Status |
| --- | --- | --- |
| Fix environment, frame budget and controlled measurement | GPU owner / acceptance | Complete |
| Isolate AO, shadows, bloom and main scene on hardware | GPU owner | Complete; fixed-state diagnosis identified redundant post targets/draws |
| Review shader/dependency work and lifetime risks | Shader audit / acceptance | Complete; no blocking issue in selected changes |
| Implement measured bottleneck fix and focused regression checks | GPU owner / material owner | Complete; simple fusion/single-pass retained, target complexity withdrawn |
| Same-condition alternating A/B and separate visual check | GPU owner | Bounded attempts complete; hardware drift prevents a performance verdict |
| One final full check, standard build and final artifact measurement | Acceptance / GPU owner | Complete; standard artifact functionality/lifetime verified |
| Record bounded conclusion and remaining bottlenecks | Acceptance / coordinator | Complete; smoothness target remains unresolved |

## Measurement contract

- Hardware ANGLE Metal Apple M4 with `EXT_disjoint_timer_query_webgl2`; record
  browser/backend, query support, artifact identity and sample counts.
- Whole-frame query around actual rendered GPU work. Do not add nested or
  fine-grained queries that perturb scheduling and then add their timings.
- Keep tier, DPR, viewport, level/state, inputs, cadence and shader warmup fixed.
  Use one session and alternating A/B windows where feasible. Discard disjoint
  samples; record pending unavailable samples and exclude mixed-tier windows.
- Separate settled warm-scene diagnostic frames from entry, interaction and win
  effects; never infer a whole-game gain from one stationary scene.
- No screenshot readback, build, tests or other benchmark load inside timed
  windows. Visual screenshots and browser tracing are separate diagnostics.
- A diagnostic may explicitly request frames on a fixed warm scene; product idle
  rendering must still stop, and diagnostics must not introduce a permanent RAF.
- Report GPU p50/p95/p99 and >16.67 ms count/share, plus CPU callback tails and
  tier changes. Triangle count, draw calls, upload bytes and resources support
  diagnosis but do not substitute for GPU time or smoothness.

## Correctness and lifetime acceptance

- Preserve all 333 existing goldens and full per-input hash assertions.
- Run one final `pnpm check` after changes settle; existing baseline is 964 tests.
- Build final standard local HTML and measure that exact fresh artifact.
- Runtime changes preserve RAF stop, resize synchronization, owned-resource
  release, and rejection of work after dispose; keep existing lifecycle coverage.
- Keep visual-equivalent optimizations separate from intentional quality changes.
  Do not silently disable effects or compare quality tiers as a speedup.
- Preserve unrelated workspace edits and the original untracked promo video.

## Evidence / next action

The prior [performance acceptance](./task_plan_frame_performance.md) records the
complete baseline, CPU results and geometry/release changes. Its MUSEUM after
window changed to tier 3 and cannot be compared with tier 0. Current next action
is controlled hardware pass isolation before another production optimization.

Static review confirms two useful boundaries before timing results:

- Bloom and the existing grade effects use matching effect attributes, so a
  single `EffectPass` preserves their parameter order and blend sequence. Bloom
  still computes its threshold/blur from the AO output. Fusion avoids an
  intermediate HDR write/read/resolve; validate screen encoding and ownership.
- N8AO auto-detects transparent materials and can render two transparency
  scenes plus depth copies each frame. Its transparent-alpha adjustment changes
  AO composition; disabling it is a visible semantic tradeoff, not an equivalent
  optimization. The previous renderer page's blanket no-rerender wording needs
  correction when the final pipeline is known.
- Three.js draws transparent DoubleSide materials in back/front passes by
  default. Current particle quads are camera-facing and depth-sorted, blob
  shadows share one plane orientation, and the plate texture material covers
  only a flat front lid. `forceSinglePass` can remove the empty-facing draw for
  these specific surfaces without changing transparency/depth rules; do not
  generalize to intersecting or mixed-facing transparent volumes.

## Implementation review

The selected pipeline keeps HalfFloat HDR, authored scene MSAA, AO transparency
handling, bloom, grade and shadow quality. It merges bloom and grade into the
final color pass. A diagnostic single-sample AO output target was implemented
and reviewed but then withdrawn: it added a pass-route contract without a
confirmed natural-play tail benefit. The associated helper and new contract test
were removed; the existing uniform composer MSAA policy remains.

Four existing flat transparent materials use `forceSinglePass`: shared particle
quads, shared blob shadows, atlas plate lids and overflow plate lids. Their
transparency, alpha-test and depth rules are unchanged; voxel and outline
materials retain their existing behavior. Existing particle/shadow batch tests
now also assert the single-pass policy.

## Final validation and artifact

- Final lint passed. Type checking found the new test accessing a dependency's
  private `effects` member; the test now uses an explained local structural cast
  without expanding production APIs. Type checking and all **965 tests** then
  passed, **0 skipped**, test duration **20.094 s**. All **333 existing goldens**
  and original per-input state-hash checks remain in the suite. This session's
  timing is not a test-speed comparison.
- Final standard `pnpm build` passed; HTML is **611,357 bytes**, lazy renderer
  chunk `board-3d-lazy-AX6PPHLP.js`, mtime `2026-10-16T23:24:30+0800`.
  HTML SHA-256:
  `027939316045505ce9a757d81995397fb0e5f79aad0b8260d8714f922d6f5c5a`.
- Standard HTML opened through the isolated CDP driver: ready/prewarmed at tier
  0, visible, DPR 1. Resize to 1000×700 produced matching drawing/client canvas
  sizes. Existing app disposal removed the probe and canvas; a later Enter did
  not restore either. RAF stop, resource release and disposed-runtime work guards
  also passed the existing runtime/resource tests. No GPU timing was repeated.
- Runtime scheduling and AO defaults are unchanged. Ignored diagnostic
  artifacts did not replace standard release output.

## Measurement evidence and limitations
- The first natural-play AB/BA script is discarded because later windows had
  zero valid GPU samples. The bounded pilot found the document visible and
  canvas connected, but wrapped RAF callbacks and hardware-context captures
  were also zero: installation raced runtime startup, which had already bound
  the original RAF/GL functions. The retry installs wrappers in the ignored
  diagnostic HTML head before startup, with same-board restart and a valid-
  sample pilot. View-transition abort logs occurred too but do not establish
  a mount failure. No production runtime fix is justified by this evidence.
- Valid MUSEUM first-12-input AB/BA then used visible documents, hardware queries,
  natural shadow gating, tier 0 / DPR 1 / 1272×716. Combined after p95 was
  **22.56 / 20.58 ms**, before **20.56 / 17.64 ms**; >16.67 ms shares were
  **27.46% / 11.89%**, before **22.92% / 8.39%**. No disjoint or pending queries.
  This does not establish natural-play improvement despite lower draw counts.
  Raw evidence: `tools-out/gpu-natural-short-ab.json`. The later full-tail
  attempt was hidden with zero samples and is discarded. The owned isolated
  browser also exposed an Edge sync-confirmation page and extension renderer;
  these are environmental confounders, so the visible short run is exploratory
  rather than a stable regression verdict.
- AO-off isolation suggests AO work matters, but disabling AO is not the
  selected visual policy. The sole tested quality candidate was **AO 8 / denoise
  samples 4 / iterations 2**, changing only the blur neighborhood from 8 samples.
  In the actual N8AO GLSL,
  each removed tap avoids two texture reads, world-position reconstruction and
  depth/normal weighting; two blur passes avoid 16 neighborhood reads per
  foreground pixel. Center reads, writes, AO generation and transparent-layer
  passes remain, so this is not a claim of halving AO cost. Potential tradeoff:
  grain and motion shimmer. It was not selected: after removing sync-popup and
  extension interference, the original setting itself drifted from GPU p95
  **13.87 → 88.92 ms** in the same AB/BA session, with tier, viewport and draw
  counts fixed. Candidate windows reached **49.81 / 110.80 ms**. CPU callback
  p95 stayed **1.4–3.1 ms**. These nonstationary GPU results cannot isolate the
  candidate's effect or identify the driver/environment cause. Default remains
  **AO 8 / denoise 8 / iterations 2**. Raw evidence:
  `tools-out/gpu-quality-clean-abba.json`.
- Browser isolation now adds `--disable-sync` and `--disable-extensions` only to
  the spawned process with its fresh temporary profile; `pnpm cdp ... front`
  activates only that owned page. Daily browser state is outside this path.
  Final measurement still checks visibility and owned targets rather than
  assuming the flags eliminate every policy or scheduling influence.
- Read-only system snapshots after all owned temporary-profile processes and
  previously observed child PIDs had exited: at **2026-10-16 23:23:25.331695
  +08:00**, AGX Device/Renderer/Tiler utilization fields were **52/51/52%**,
  in-use memory **973,635,584 bytes**; at **23:24:41.043607 +08:00** they were
  **36/36/36%**, memory **1,067,384,832 bytes**. Commands were
  `ps -axo pid,ppid,etime,command`, `ioreg -r -c AGXAccelerator -a`, and
  `pmset -g therm`. The process check covered `--user-data-dir=…/baba-cdp-*`
  main/renderer/GPU/extension/utility children and exact prior PIDs. `pmset`
  reported no recorded thermal/performance warning. AGX's sampling interval was
  not exposed: these fields do not identify instantaneous external load, an
  application, thermal throttling or the cause of earlier drift. Evidence:
  `tools-out/gpu-system-snapshot.json`. No unrelated process was changed.

## Bounded outcome and next action

The 8 ms p95 / 12 ms p99 GPU targets are **not achieved or established**. Keep
only the simple bloom/grade fusion, scoped flat-material single-pass policy and
isolated-browser tooling fixes. These reduce redundant work but do not establish
a natural-play GPU tail or smoothness improvement. No AO quality reduction or
asymmetric render-target contract remains. Future performance acceptance first
needs a stable hardware timing environment and a trace explaining why identical
work drifts; another synthetic pass gain is not a substitute for that result.
