# Solver coverage follow-up

Status: open follow-up; no claim that an old background sweep is still running.

## Goal and acceptance

Improve verified campaign/fixture coverage and shorten valid recordings without
changing engine semantics for search convenience. Every promoted golden must
replay to win on its intended board, retain source consistency, and pass
`pnpm check`. Search outcomes and budgets must be recorded in fresh local output.

## Next action

1. Recompute current campaign coverage and title/index mapping; do not resume by
   old numeric campaign indices or trust old `tools-out` files.
2. Use `--skip-goldens goldens` and one solver process to revisit cutoffs under
   explicit larger budgets. Keep trial output outside `goldens/` until verified.
3. Recheck stale fixture layouts and direction-only signature drift before
   wiring/promoting records; retain valid embedded recordings when unwired.
4. Run checks and update only unresolved handoff items with current evidence.

CLI, diagnostic cautions, candidate titles and remaining semantics questions are
owned by [docs/solver-handoff.md](../docs/solver-handoff.md). Completed sweep
rounds and optimization logs are available in Git history, not duplicated here.
