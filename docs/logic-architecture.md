# Logic architecture

## Boundary and entry points

`src/logic` owns pure rules and state transitions. It has no IO, DOM or renderer
dependencies. `step(state, direction)` returns a new state; stages copy before
writing. `state.ts` creates the initial rule/property frame; `step.ts` advances
it, while `step/phase-list.ts` alone defines stage order.

| Work | Code owner |
| --- | --- |
| State and level shapes | `game-types.ts` (`GameState`, `Item`, `LevelData`) |
| Grammar and property vocabulary | `types.ts` (exported word collections and guards) |
| Rule scan and sentence variants | `rules.ts`, `rules-parse*.ts`, `rules-subjects.ts` |
| Active/overridden rules and text source marks | `rules-override.ts` |
| Rule indexes and match context | `rule-runtime.ts`, `rule-match.ts` |
| Properties and noun transforms | `resolve.ts`, `resolve-transforms.ts`, `empty.ts` |
| Turn order | `step.ts`, `step/phase-list.ts` |
| Autonomous movement, FOLLOW and FEAR | `step/phases-autonomous.ts` |
| FALL, BACK and SHIFT | `step/phases-movement.ts` |
| Replay format and data binding | [Level data & goldens](./level-data.md) |
| Search and search-specific limits | [Solver handoff](./solver-handoff.md) |

## State that affects the future

Besides item name, position, facing and resolved props, retain identity and
persistent memory: `originName` for REVERT, `prevX/prevY` for BACK, and `followed`
for FOLLOW. `emptyConverted` prevents an emptied cell from spawning repeatedly.
`rulesSourceItems` identifies the board whose text/WORD inputs produced the
stored rules; matching inputs allow rule collection to be reused.

`floatLatch` is sampled at turn entry, so a FLOAT rule formed mid-turn affects
layering next turn. Newly spawned units latch on their first property pass.
The within-turn flags `converted`, `spawned` and `teleported` are cleared at
step entry. They are not interchangeable with persistent memory when comparing,
hashing or cloning states; use the existing helpers and replay assertions.

`turn` seeds CHILL, TELE and OFTEN/SELDOM behavior. Callers commit only an
actually changed result. `levelOffset`/`levelDir` scroll or rotate the rendered
room; they do not move logical cells or rule adjacency.

## Turn order and why it matters

`STEP_STAGES` is the single sequence. Its sync modes follow the table.

| Stage | Gameplay effect | Sync |
| --- | --- | --- |
| `player-move` | YOU-like input, including REVERSE pass | reapply-properties |
| `auto-move` | FOLLOW aims; autonomous, FEAR and empty movers advance | reuse-rules |
| `shift` | Conveyor movement | recollect-rules |
| `direction-faces` | Forced directions and TURN/DETURN | reuse-rules |
| `transform` | Noun conversions, BECOME and empty spawns | recollect-rules |
| `back` | Restore pre-step position before collisions | reuse-rules |
| `more` | Grow copies before destruction | recollect-rules |
| `interactions` | Destruction, lock, EAT and contact effects | recollect-rules |
| `teleport` | Same-name, same-layer TELE pairing | recollect-rules |
| `make` | Create objects after destruction | recollect-rules |
| `write` | Create text after destruction | recollect-rules |
| `bonus` | Post-creation YOU pickup sweep | reuse-rules |
| `gravity` | Fall until blocked at frame end | reapply-properties |

MORE copies immediately meet hazards. MAKE/WRITE products survive on a newly
created hazard until the next destruction pass; BONUS can be collected right
after creation. Gravity runs last: a unit shifted over a ledge falls this turn,
but a faller arriving on DEFEAT meets that contact on the next pass.

- `reuse-rules`: rebuild match context for current positions.
- `reapply-properties`: also recompute props from existing rules.
- `recollect-rules`: rescan text, then reapply props. Identical rule inputs
  short-circuit collection; a prior changed stage can leave rules stale, so the
  next recollection boundary still refreshes even if that stage is unchanged.

Stages must report semantic changes, including FOLLOW direction/lock writes.
The final `changed` compares net persistent state; move-then-return may be a
no-op. Undo depth, command cooldown and redraw depend on this distinction.

## Rules and conditions

Collection preserves rule instances for multiplicity (two MOVE formations can
move twice), partitions active/vetoed instances, then builds deduped rules,
MIMIC expansion, buckets and a match context. Internal `is-property` and
`is-transform` kinds render as the public IS operator through
`ruleOperatorForKind`; do not invent separate surface vocabulary.

NOT on the subject, NOT on the rule object, and NOT on a condition object are
independent. `X NOT ON Y` negates the condition; `X ON NOT Y` asks for a non-Y
object. Expanded MIMIC rules can carry an internal `and` condition so both
source and copy conditions hold. Identity and negation vetoes must preserve
their condition scope rather than suppressing unrelated units or rules.

A match context owns the cell index and condition caches. GROUP membership
has unconditional name sets plus per-item conditional grants/denials; a
conditional GROUP is not a global noun alias. POWERED/FEELING evaluation uses
a chain-scoped visited set to stop recursive rule cycles. POWERED results are
memoized only at top-level evaluation; negated subjects do not supply power.

`letter-words.ts` owns letter spelling and dictionaries. Letter tiles are not
standalone words: adjacent runs of at least two cells can spell dictionary
substrings with multi-cell spans. PLAY-containing levels use the note dictionary,
which permits single note cells. Keep this source shared with parsing and views.

## Empty, transforms and movement

EMPTY is a per-cell pseudo-unit (`empty.ts`), not a single board-wide entity.
Its property map preserves condition scope; the union is only for existential
checks. EMPTY YOU and EMPTY WIN must coincide on one cell to win.

`resolve-transforms.ts` handles IS/BECOME targets, ALL/TEXT/REVERT/EMPTY,
conditional identity protection, error conversion (`X IS NOT X`) and per-cell
empty spawning. Multi-target conversion preserves rule order: the first variant
keeps the original ID. Engine-converted items cannot immediately convert again.

The movement engines share `step/move-core.ts`:

- `move-single*.ts` handles player/empty movement and gravity, push/pull, bidirectional SWAP
  and move-time EAT/OPEN/SHUT/WEAK. Specials commit only when landing succeeds;
  EAT tests at the destination and a target that moved away can dodge.
  A pass with no eligible real or condition-matching EMPTY mover returns before
  cloning the board; normal and REVERSE passes test their own movers separately.
- `move-batch*.ts` handles simultaneous autonomous and shift movement.
  One ordered commit list preserves push/pull destinations and last-write
  behavior. Visit stamps model which prior commits a check can see; deferral
  and escalation bound blocked-mover retries. This is an iteration-boundary
  approximation of official updates, not a bit-exact native queue simulation.
- Gravity reuses a working board across fall cells. Any coordinate mutation,
  carried rider, spawn or removal must keep its grid and ID indexes consistent.

STILL/LOCKED, SLEEP/BROKEN, PHANTOM, float layers and shift-only dodge rules are
resolved by the existing engines; changing a shared primitive needs both
movement paths checked. HAS drops occur at deletion time, including mid-move
EAT, before later interaction passes. MAKE/WRITE share `spawn-by-rule.ts`.

## Outcomes, LEVEL and determinism

`step/win.ts` tests YOU-like and win-like properties on the same cell/layer;
LEVEL WIN/END/DONE completes immediately. Losing requires prior control;
rooms that never had YOU remain playing, and lose stays sticky until undo or
restart (a later win still takes precedence in the final outcome).

The LEVEL pseudo-entity resolves conditional border/global properties through
`step/shared.ts`. Physical level icons created by transforms are nameless and
rule-inert, including under negated subjects. `LEVEL IS <noun>` represents an
official map exit/icon transform and is intentionally not implemented as a win.

Random behavior is seeded by turn/identity so replay remains deterministic.
`prepareStep(state)` shares a non-idle resolved frame across directional
siblings for search; waits must use `step(state, null)` because IDLE changes
condition evaluation. Measure CPU work with `pnpm bench`; replay tests are the
semantic guard for optimizations.
