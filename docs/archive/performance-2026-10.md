# October 2026 performance evidence

The two original plans are available in commit `dd68c93` (2026-10-17) under
`plans/task_plan_absorb_lr_ser.md` and `plans/task_plan_test_speed.md`.
These measurements describe that revision.

## CPU and rendering work

Replay checksums matched across 28 levels and 1,328 steps. Two controlled
runs disagreed on the direction of the timing change. The unused index and
unnecessary clones were removed. The experimental WeakMap bucket cache was
withdrawn.

On a 322-entity starting board with no reverse movers, 1,000 calls avoided
322,000 entity clones and 1,000 arrays. After three warmups, seven alternating
samples gave medians of 20.178 ms before and 7.093 ms after for that hotspot.

Releasing the trailing 69 of 70 plate and shadow instances reduced each
submitted count to one. Pose-only uploads fell from 84 to 64 bytes by skipping
atlas cell and tint. Frame-only changes left matrices clean. Hardware GPU
elapsed time was not measured in this comparison.

## Test cost

Node 26.8.1 and tsx 4.23.13 retained per-file isolation and the normal runner.
The sprite checks still visited 142,272 frame and 33,984 volume characters
across 128 sprites. All 176,256 successful checks avoided eager diagnostics.
The 333 golden replays covered 30,256 inputs across 331 distinct sources.

One `pnpm check` run passed 962 tests in 13 suites with no skips. Test time
was 9.549 s and total wall time was 14.14 s. Frame and volume checks took
3.770 ms and 0.773 ms. There was no comparable pre-change run, so the suite
speedup is unknown. The tsx entry point retained its early Node 20 fallback.
