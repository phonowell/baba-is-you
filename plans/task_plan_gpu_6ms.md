# GPU 6 ms delivery

## Goal, scope and status

Target: whole-composer GPU **p95 ≤ 6 ms** on Apple M4. Report p50/p95/p99,
> 6 ms and > 16.67 ms shares, sample/error counts and actual drawing size.
CPU callback time, draw count and geometry count are separate evidence.
**Complete for the defined warmed Museum replay:** p95 **4.375 ms**, p99
**6.343 ms**; **7/462** frames exceed 6 ms. This is not an every-frame guarantee
or acceptance for cold entry, every level, other hardware or display latency.

The selected performance preset deliberately removes screen-space AO and HDR
MSAA, uses final FXAA, five bloom mip levels and a default internal DPR cap of
**0.85**, including Retina displays. CSS layout and HTML UI keep their original
resolution. DPR 1 drawing area falls 27.75%; text/edges can soften, contact
shading flattens and the broadest bloom halo narrows. Real PCF cast shadows,
blob shadows, voxel geometry and HDR grading remain. This is an explicit visual
tradeoff, not equivalent rendering or a full-DPR 6 ms result.

## Ownership and final sequence

| Stage | Owner | Status |
| --- | --- | --- |
| Hardware scope audit, isolation and bounded candidate timing | Measurement | Complete; evidence below |
| Production preset, lifecycle seams and risk tests | Rendering | Complete; source frozen |
| Independent review, dependency retirement and standard build | Delivery | Complete |
| Two tail windows, complete 42-input replay and standard smoke/lifetime | Measurement | Complete; scoped p95 budget passed |
| Independent final visual review, evidence and handoff | Coordinator / delivery | Complete; quality and unmeasured scopes stated |

Shared checkout changes and the original promo video remain. No worktree,
stash, destructive reset/restore/clean, unrelated upgrade or competing
build/test/browser load was used. Only measurement owns browser operations.

## Measurement contract and limits

- Reference browser reports Edge 155.0.4283.45 / ANGLE Metal Apple M4. Queries
  directly wrap `composer.render()`, including clear/upload and final draws.
  Call this whole-composer GPU elapsed with query-induced submission
  boundaries, not exclusive GPU busy time, CPU wall time, FPS or display latency.
- Upstream ANGLE commit `53257efa1ca633667f0ffc845d788dc95ee7b287` documents
  [query-boundary command-buffer flushes](https://github.com/google/angle/blob/53257efa1ca633667f0ffc845d788dc95ee7b287/src/libANGLE/renderer/metal/QueryMtl.mm)
  and [command-buffer GPU elapsed accounting](https://github.com/google/angle/blob/53257efa1ca633667f0ffc845d788dc95ee7b287/src/libANGLE/renderer/metal/mtl_command_buffer.mm).
  The installed browser's exact ANGLE revision is unverified. Earlier first-draw
  hooks had a narrower scope and could perturb clear/draw boundaries; this does
  not retrospectively invalidate every old result or explain all drift.
- Natural timing uses Museum's first 30 inputs as warmup and inputs 30–41 as
  the measured tail, at 180 ms cadence, with visible document and fixed tier 0.
  CSS viewport, device DPR, drawing dimensions, preset and exact artifact are
  recorded. Cold entry, idle work and other levels are separate scopes.
- Require at least 100 valid GPU samples per natural window; reject GL/query
  errors, pending/disjoint queries, hidden pages or mixed tiers. A/A p95
  max/min must be ≤ 1.20 before claiming stable comparative gains.
- Screenshots/readback, builds, tests and other workloads stay outside timed
  windows. A stopped, settled renderer remains demand-driven; diagnostics
  request work explicitly without adding a product RAF loop.
- A 7.04 s, two-window pure-GL control had p95 **5.788 / 5.660 ms**, ratio
  **1.0225**, no errors. A fixed control can be stable; it neither explains
  natural-play drift nor provides a correction factor for game measurements.

Detailed methods, quarantined data and pinned source copies are in ignored
`tools-out/gpu6-measurement-notes.md`; raw artifacts are not shipped dependencies.

## Accepted work and rejected experiments

| Work | Evidence and decision |
| --- | --- |
| No AO + HDR single-sample + FXAA | Retained. Full-DPR Museum A/B/B/A p95 **21.982 / 6.924 / 10.138 / 21.823 ms**. Both B windows improve direction but exceed 6 ms and fail B/B stability; no stable percentage claim. |
| Bloom eight → five mip levels | Retained. 120 fixed-scene adjacent pairs: old−new mean **1.960 ms**, bootstrap 95% interval **[1.424, 2.510] ms**, **91/120** favour five; baseline ratio **1.046** passes. This fixed-scene benefit is not natural 6 ms acceptance. |
| Late ground draw + strict depth | Removed. Pixels were identical in Museum and narrow/maximum-span cases. 120 pairs old/new p95 **4.851 / 5.107 ms**; mean benefit **−0.149 ms**, 95% interval **[−0.381, 0.078] ms**. No gain justifies a new ordering contract. |
| BasicShadowMap | Removed. Natural p95 PCF **6.195 / 8.753 ms**, Basic **22.091 / 6.173 ms**; unstable and no established gain. Keep PCF quality; current PCF constant equals the installed Three.js conversion of the old deprecated PCFSoft constant. |
| Final internal DPR budget | Set to **0.85** with tiers **0.85 / 0.75 / 0.65 at 30 FPS**. Last tier is a fallback, never proof of 6 ms acceptance. Final exact-artifact acceptance is recorded below. |
| Unused post-color depth attachment | Removed after actual GL renderbuffer evidence. Output was 1272×716 DEPTH_COMPONENT24 although no pass reads depth. Scene input retains depth; no timing gain is attributed to this cleanup. |

The dynamically switched target-ablation batch reported GL 1281 and is
quarantined in full. Short synchronizing API probes did not reproduce its
trigger; there is no claim that its cause was fixed. Independent standard
candidate startups and final validation replace that path.

## Full-DPR evidence before the final 0.85 budget

These are Museum natural-tail windows at **1272×716 / device DPR 1 / tier 0**,
with no AO and eight bloom levels in B. They must not be merged with the final
0.85 preset's results.

| Window | n | p50 / p95 / p99 ms | > 6 ms | > 16.67 ms |
| --- | ---: | --- | ---: | ---: |
| Original A1 | 134 | 12.345 / 21.982 / 23.022 | 100% | 11.94% |
| FXAA B1 | 132 | 3.304 / 6.924 / 7.917 | 12.88% | 0% |
| FXAA B2 | 133 | 6.839 / 10.138 / 13.332 | 83.46% | 0.75% |
| Original A2 | 132 | 12.866 / 21.823 / 27.003 | 100% | 19.70% |

All four windows had zero GL/query errors, pending or disjoint queries. A/A
passed; B/B failed the 1.20 gate. Evidence:
`tools-out/gpu6-final-natural-all.json`. Five-mip natural windows later gave
p95 **4.011 / 6.198 ms**, still not accepted and not rounded to 6 ms.

## Visual review and correctness

Independent full-size Intro/Museum and detail inspection found readable split
labels, separate adjacent-object outlines, brick grooves, door insets and cast/blob
shadows. FXAA softens fine strokes/edges and AO removal flattens contacts.
Sprite wobble differs between earlier captures, limiting shape comparison.
Static particles were absent, so moving particles/shimmer are not fully verified.

Bloom eight/five screenshots show slightly tighter broad glow without a new
static legibility issue. In one fixed Museum scene, **2,160 / 910,752 pixels**
changed, maximum channel difference **18/255**. Eight-level A/A was identical;
the five-level measurement route and freshly built real five-level blur were
byte-identical. This is a small measured visual difference, not global pixel
equivalence or a win-effect review. Final 0.85 Intro/Museum screenshots and
detail crops were independently reviewed: small letter strokes, brick grooves
and fine silver-sprite interior details are visibly softer than DPR 1. Split
labels and adjacent-object outlines remain identifiable; cast/blob shadows
remain visible and HTML rule bars/buttons keep their original sharpness.
No static playability blocker was found. Particle motion/shimmer is not fully verified.

The runtime's demand-driven scheduling, shadow dirtiness, unmount/dispose and
post-dispose guards remain. Quality now skips ineffective DPR ceilings and caps
can only decrease, even across low→high device-DPR changes. Real composer/FXAA
viewport tests cover CSS preservation, physical dimensions, effective/ineffective
updates, resize and the cap monotonicity risk.

Final lint, type checking and **968 tests**, including **333 existing goldens**
and their per-input hashes, pass with zero failures/skips. Test duration was
**13.007 s**. Test fixture type errors were repaired before these passes.
Standard `pnpm build` passes. No rule/golden data was changed.

N8AO dependency, registered package patch, declaration and three obsolete
AO-specific tests are retired; no unused alternate pipeline remains. The exact
patch is archived at [docs/archive/n8ao@2.0.1.patch](../docs/archive/n8ao@2.0.1.patch),
SHA-256 `1a2720d54aee4dd7ca6ddbb6cac77ec1834ade71fc3a240627d5898c84931421`.
Its [historical validation](./task_plan_n8ao_copy_optimization.md) remains.
Dependency/lock changes remove only N8AO, with no unrelated version changes.

## Final artifact and accepted scope

`release-local/baba-is-you.html`: **506,833 bytes**, SHA-256
`d2188dd71445a833217d442641e5cd9077c582c455ee238b1ea40e2663b13315`;
lazy renderer `board-3d-lazy-NDZTDH7B.js`. Production source is frozen.

After warming all 42 Museum inputs, restart and measure
the complete 42-input run on the exact final artifact at **tier 0 / DPR cap 0.85 /
1081×608 drawing size**. **462** valid GPU samples give p50 **2.544 ms**,
p95 **4.375 ms**, p99 **6.343 ms**, maximum **9.152 ms**;
**7/462 (1.515%)** exceed 6 ms, **0** exceed 16.67 ms. GL/query errors,
pending and disjoint counts are zero. This passes the p95 budget in this warmed
run, not an every-frame 6 ms guarantee or cold-entry acceptance.

Two independent warm-tail windows at the same final settings each had **133**
valid samples: p95 **2.885 / 2.646 ms**, p99 **3.533 / 3.576 ms**,
maximum **3.642 / 3.696 ms**, no samples above 6 ms and no errors.
Their p95 ratio **1.0905** passes the stability gate. These are supporting tail
windows; the complete 42-input result is the primary final report.

The unmodified standard HTML passed Intro/Museum startup, CSS resize
**1000×700 → 1272×716** with drawing sizes **850×595 → 1081×608**, disposal
and no later work after Enter. No owned CDP/driver processes remain. A read-only
scan found 42 old temporary profile directories whose ownership was unproven;
they were preserved. Prior workspace changes and the original promo video remain.

Final evidence: `tools-out/gpu6-final-summary.json`,
`gpu6-final85-natural.json`, `gpu6-final85-full42.json`,
`gpu6-final85-standard-lifetime.txt`, `gpu6-final-cleanup.json` and standard
`gpu6-final85-{intro,museum}.png` / `-detail.png` screenshots.
Cold startup, an all-level/hardware matrix and comprehensive particle/temporal
visual checks remain outside the accepted warm Museum result.

## Authorized release handoff

User authorized committing, pushing and publishing the accumulated project work.
Delivery owns the single Git/deployment writer; measurement independently checks
the deployed UI, input, 3D startup, error state and disposal after publication.

- Branch/remote: `main` → `origin/main`; fetch confirms no remote-only commits.
- Scope: existing six local commits plus the reviewed documentation, CPU/test,
  resource and GPU changes. Original untracked promo video and ignored diagnostics
  remain local. Existing sprite debug PNGs are retained but excluded from upload
  by `release/.assetsignore`.
- Release verification: existing final lint/type/test/build evidence above remains
  valid. `pnpm deploy` completed its production build and actual publication with
  exit 0. Cloudflare's deployment list confirms the new version receives 100%.
- Staged whitespace verification passes except the three original patch-context
  blank lines in the byte-preserved historical N8AO patch. Its SHA-256 remains
  `1a2720d54aee4dd7ca6ddbb6cac77ec1834ade71fc3a240627d5898c84931421`;
  the archive is intentionally not reformatted.
- Target: Cloudflare Worker `baba`, `https://auvya.com/baba`.

Published code commit: `dd68c9390783dd6a0b39e6d04e61c1aaacbb9867`, pushed
normally to `origin/main` together with the six earlier local commits. Worker
Version ID: `99857860-592c-4425-8089-1f7b2bf71a8c`.
The deployment build uploads four runtime assets; the two retained sprite debug
PNGs are excluded. Fresh live responses match local production files byte-for-byte:

| Asset | Bytes | SHA-256 |
| --- | ---: | --- |
| HTML shell | 31,887 | `918bcce91cf2252387ad5f6bdd0c47d26c7533cacfd64a90360de23afa3814c4` |
| Eager bundle | 231,969 | `3571170bf22dcdb197cb7e026a9fa3b4d002999f15aa6beed37b84a8486ac136` |
| `board-3d-lazy-QLYTNMUT.js` | 173,950 | `348b5e96d44cb35d272d26fd04b8e7716e4a6747ac2a8a26ef2e848e542876f9` |
| Golden payload | 8,714 | `77095f09142c9a72fc404eebdbafdcfd728c3e6887c7f7a3c4d4b1c22ba2191e` |

Deployment artifacts differ from the earlier local HTML by the production host
gate and packaging mode. These hashes prove delivery identity; they are not a
new GPU timing run. Evidence: `tools-out/gpu6-deploy-assets.json` and
`tools-out/gpu6-live-release.json`.

Request-shape observation: `/baba`, `/baba/` and `/baba/?release=dd68c93`
return the expected Worker response. Only bare `/baba?query` reached another
route and returned 404; Python's earlier bare-root request returned 403. Fresh
artifact verification used the matching trailing-slash route and same-origin
asset headers. No production routing was broadened or changed.

Independent production `pnpm cdp` acceptance passes: normal and trailing-slash
entry return 200 with expected CSP, all four browser SHA-256 values match, menu
opens Intro and the next level, right input advances turn 0→1 and undo returns
to 0. Disposing removes the scene and later Enter creates no work. No JavaScript
exception or console error occurred; an external analytics request reported
`net::ERR_CONNECTION_CLOSED` without affecting the game.

An early ready-state screenshot preceded entry settling and showed only floor
and UI. Focused recheck after 1,200 ms shows Baba, flag, wall, rock, word blocks
and shadows; a real move visibly changes position. This closes the screenshot
concern without a source change. Startup was observed at tier 0 / cap 0.85 /
1081×608; the focused visual recheck automatically reached tier 1 / cap 0.75 /
954×537. This smoke is not an online GPU timing remeasurement or a constant-tier
visual acceptance at 0.85.

Evidence: `tools-out/gpu6-online-acceptance.{txt,json}`,
`gpu6-online-intro-settled.png` and `gpu6-online-intro-moved.png`.
The verifier's owned browser processes are zero and its temporary profile is
removed. No code repair or second deployment was needed. The release-evidence
follow-up changes documentation only; the deployed code remains `dd68c93`.
