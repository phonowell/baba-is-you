# Historical performance evidence — September 2026

These measurements describe earlier code and local hardware. Level indices,
test totals, and timings are historical; they are not a current baseline.

## Decisions retained

- The AssemblyScript/WASM port was removed on 2026-09-25: after JavaScript
  optimizations it remained 3–6× slower, while duplicating the engine and its
  equivalence checks. The maintained implementation is `src/logic` TypeScript.
- Useful changes survived in TypeScript: dense cell indexing, ID-based item
  comparison, and a persistent working board for gravity. A carried rider must
  update the working grid; removed IDs must leave its lookup tables.
- The fourth CPU pass removed repeated WITHOUT scans, shared empty-property
  results within a match context, indexed rules by subject, and deferred full
  campaign parsing. One M4 profile put BABA INVADERS at about 5→2.5 ms/step;
  this used temporary instrumentation, not today's reproducible benchmark.

## Renderer evidence retained

The earlier headless Edge/M4 checks used a 1280×800 viewport at scale 1 unless
noted. They verified mechanisms, not universal performance targets:

| Scenario | Historical observation | Limit |
| --- | --- | --- |
| Menu prewarm then enter | Long tasks dropped from four 99–158 ms tasks to none; a mount+sync frame gap remained about 167 ms | Different task/frame metrics; this does not prove instant entry |
| Settled board | About 2.6 renders/s from idle timers | No persistent idle RAF; timer renders still cost energy |
| 2560×1440, scale 2 | Tier fell 0→3, DPR 1.4→0.85, gap p90 returned to 16.8 ms | GPU pressure simulation on that machine; quality does not recover automatically |
| Level 0 after merged voxel frames | 72 draws/render, repeated twice | Earlier 276-draw baseline used a larger board; do not subtract them |

Lifecycle, instancing, dirty uploads, atlas allocation, quality cooldown and
prewarm behavior were covered by renderer tests. Current policy and test seams
live in [rendering-3d.md](../rendering-3d.md). Use a fresh baseline for new work.
