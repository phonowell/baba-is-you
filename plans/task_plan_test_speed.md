# Test execution speed

## Goal and acceptance

Reduce avoidable test work before running the suite, while retaining every
existing assertion, golden replay, file isolation, default runner concurrency,
source maps and failure exit status. Keep the entry point simple.

The preceding round recorded `pnpm check` passing 962 tests, including all 333
golden replays. These are historical results, not this round's timing baseline.
At the user's request, no tests were executed before the optimization below.

## Status

| Work | Status | Evidence / next action |
| --- | --- | --- |
| Inspect runner and expensive test setup statically | Complete | Node v26.8.1; tsx v4.23.13; 333 goldens / 30,256 inputs / 331 unique sources; parse caching would save little |
| Remove avoidable successful-assertion work | Complete | Two per-pixel checks now build diagnostics only on invalid data; complete traversal and predicates retained |
| Validate final suite and existing goldens | Complete | `pnpm check`: lint/type-check pass; 962 tests / 13 suites, 0 failures/skips; all 333 golden replays pass |
| Assess speed evidence and limits | Complete | 176,256 successful checks avoid diagnostic allocation/calls; current suite 9.549 s, full check 14.14 s; no comparable old timing, so no suite speedup claim |

## Scope decision

Keep `tsx --test` and its current glob, file isolation, source maps and failure
propagation. Direct `node --import tsx` removes a supervisor but would drop
tsx's loader fallback for early Node 20; a compatibility wrapper is not worth
the startup savings. The exploratory entry-point edit was fully withdrawn
before executing tests.

The selected optimization targets eager per-pixel diagnostic strings and
`JSON.stringify` in successful checks. It preserves the full sprite/frame
scan and fails on the same invalid values. All 333 goldens still execute their
30,256 inputs and compare per-step hashes; no replay sampling or caching.

The current end-to-end duration is recorded below; without a comparable prior
timing, do not claim a suite-wide speedup.
The current shell's pnpm shim requires a per-command PATH prefix with
`/Users/mimiko/.n/bin`; no global environment changes are needed.

## Validation evidence

- Optimization landed before the first test execution of this round.
- Static corpus count: 128 sprites, 142,272 frame characters and 33,984 volume
  characters, 176,256 total. Every character is still validated; successful
  characters no longer call `assert.ok` or construct its message/JSON string.
- Command: `rtk proxy env PATH=/Users/mimiko/.n/bin:$PATH /usr/bin/time -p pnpm check`.
  Unfiltered output was captured in `/tmp/baba-check-test-speed.log`.
- Exit 0: lint, type checking, 962 tests / 13 suites pass; 0 failed, cancelled,
  skipped or todo. Node's test duration: 9,549.149 ms. Full check wall time:
  14.14 s (user 29.00 s, sys 2.69 s).
- All 333 `golden replay` cases pass; their summed case duration is 9,322.133 ms.
  This sum is not a separate wall-clock measurement and includes concurrent
  runner contention. The 30,256 recorded inputs and per-step hashes remain.
- The two optimized sprite cases report 3.770 ms (frames) and 0.773 ms
  (volumes) in this full run. These are current observations, not an A/B
  comparison or a promised speedup. No whole-suite repeat was needed.
