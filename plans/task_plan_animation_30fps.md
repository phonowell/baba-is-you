# Animation render cap

- [x] Inspect runtime scheduling, quality sampling, and animation durations.
- [x] Cap active animation renders at 30 FPS while preserving immediate updates.
- [x] Cover the cap and terminal frame in runtime tests; update rendering docs.
- [x] Run project checks and review the diff.

## Revision: 60 FPS default, 30 FPS on the lowest quality tier

- [x] Inspect the adaptive quality tiers and their runtime interface.
- [x] Move the 30 FPS cap to the lowest tier and restore a 60 FPS default.
- [x] Update runtime and quality tests, then run checks and a browser smoke test.

## Revision: balanced quality tiers

- [x] Identify tier drops that had no effect at DPR=1.
- [x] Spread AO and MSAA reductions across tiers 1 and 2.
- [x] Verify checks, build, and browser behavior.
