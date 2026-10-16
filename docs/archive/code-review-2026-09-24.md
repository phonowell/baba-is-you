# Historical review: 2026-09-24

Historical evidence only. Findings and source line numbers describe that review,
not current defects. The disposition notes follow the original report; one
engine-dependent WORD convergence question remained deferred. Current behavior
is defined by source and tests.

# Project Code Review Suspicions (2026-09-24)

Target: current `HEAD` and local source. This document lists plausible defects found by OCR-guided inventory, cross-module reading, and repository-wide searches. A suspicion is not a claim that the scenario occurs in the shipped levels. Items with direct observations are marked **observed**; all others remain **code-based**.

## High

1. **Solver merges states with different futures** (`src/logic/solve.ts:193-261`, `:300`). `stateKey()` omits unit `id`, `followed`, and persistent `emptyConverted`, although `CHILL`, `FOLLOW`, and empty conversion read them. **Observed:** two otherwise identical `FOLLOW` states had equal keys and different next directions. BFS can prune a winning branch or incorrectly return `exhausted`.

2. **Conditional `WIN` rules may win without satisfying their condition** (`src/logic/step/win.ts:77-97`). Under `LEVEL IS YOU`, the scan checks an item's name against every positive `X IS WIN/END/DONE` rule but does not check the rule condition or the item's resolved property. `BABA ON ROCK IS WIN` can therefore count an unrelated baba elsewhere on the board. **Code-based.**

3. **Solver can declare a changing board static** (`src/logic/solve.ts:95-123`, `:558-562`, `:604-610`). Activity detection omits `MAKE`, `WRITE`, and ordinary noun transforms. With no initial `YOU`, these rules can create one on a wait, yet `isStaticBoard()` stops expansion. Even with a `YOU`, the wait action can be skipped despite `MAKE/WRITE` changing the board. **Code-based.**

4. **Search depth caps can produce incorrect outcomes** (`src/logic/solve.ts:575-579`, `:619-638`, `:715-743`, `:1088-1093`). Nodes at `maxDepth` are still expanded and a winning child at `maxDepth + 1` is returned. Ranked and macro searches skip over-depth nodes, then return `exhausted` when the frontier drains, even though deeper states were never explored. **Code-based.**

5. **A semantic state change can be reported as an unchanged step** (`src/logic/step.ts:35-77`, `:525-530`). `sameItems()` ignores IDs, `followed`, float latches, back anchors, and per-turn flags. In particular, `FOLLOW` can acquire a lock without changing position, direction, or props; `step()` then reports `changed: false`, so the Web reducer discards that successor. **Code-based.**

6. **A destroyed `OPEN` or `SHUT` unit can still destroy its counterpart** (`src/logic/step/interactions.ts:18-42`, `:238-273`). Earlier interaction passes add unit IDs to `removed`, but `applyOpenShut()` builds and pairs its arrays without filtering those IDs. A weak or melted `OPEN` can therefore pair with and remove a still-live `SHUT` in the same cell. **Code-based.**

7. **Conditional `EAT LEVEL` rules may destroy the room when inactive** (`src/logic/step/interactions.ts:390-410`). The room-destruction branch checks subject/object words and whether a matching unit exists, but does not call `matchesRuleSubject()` or otherwise evaluate rule conditions. An `X ON Y EAT LEVEL` rule can act whenever any X exists, even without X on Y. **Code-based.**

8. **Conditional `DEFEAT` rules may destroy `LEVEL IS YOU` without matching** (`src/logic/step/interactions.ts:359-388`). The level-destruction scan checks an item's noun against `X IS DEFEAT`, but never checks that the rule's condition matches that item. A conditional defeat rule may therefore clear the board while its condition is false. **Code-based.**

9. **`EMPTY` conditions ignore negated object parameters** (`src/logic/empty.ts:125-255`, `src/logic/rule-match.ts:351-368`). The empty-cell matcher never reads `condition.objectNegated`, while the unit matcher applies it to every object test. Rules such as `EMPTY NEAR NOT ROCK IS PUSH` can therefore behave like their non-negated form. **Code-based.**

10. **Conditional `GROUP` membership may never take effect** (`src/logic/rule-match.ts:74-107`). `resolveGroupMembers()` skips every `X IS GROUP/GROUP2/GROUP3` rule with a condition. Subsequent `GROUP IS ...` rules therefore cannot match an X whose membership is conditional, even when X satisfies that condition. **Code-based.**

11. **Recollecting rules drops the current turn's condition context** (`src/logic/step.ts:225-245`, `:345-363`). The step starts with `idle` and `turn`, but `synchronizeStageFrame()` passes neither when a changed stage recollects or rebinds rules. After movement, transform, or creation triggers that path, `IDLE` reads false and `OFTEN/SELDOM` use the default turn for the rest of the same step. **Code-based.**

12. **Destroyed units' `HAS` conditions cannot see property rules** (`src/logic/step/shared.ts:471-495`, `src/logic/rule-match.ts:294-308`, `:383-411`). `appendHasSpawns()` creates a match context whose `rules` array contains only `HAS` rules. A `HAS` rule conditioned on `FEELING` or `POWERED` then cannot find the `IS` property rule that supplies the condition, so a valid drop may be suppressed. **Code-based.**

13. **Losing the last `EMPTY IS YOU` cell may not mark defeat** (`src/logic/step.ts:421-445`). The lose check tests the previous `state.items` against the *new* board's `emptyPropsByCell`; empty control exists only in the per-cell map, not in `state.items`. If a turn fills or disables every previously controlled empty cell, the test can see no prior `YOU` and leave the status at `playing`. **Code-based.**

14. **Conditional `MIMIC NOT` can suppress an unrelated active mimic** (`src/logic/rules.ts:476-491`). `protectedPairs` records every negated mimic by subject/object only, discarding its condition. A `A ON ROCK MIMIC NOT B` rule can block `A MIMIC B` even when no A is on ROCK. **Code-based.**

15. **Combining two conditional `MIMIC` rules drops one condition** (`src/logic/rules.ts:492-507`). A copied rule takes `rule.condition ?? mimic.condition`. When both the source rule and the mimic rule have conditions, only the source condition survives, so the copy may fire where the mimic condition is false. **Code-based.**

16. **A conditional identity rule can suppress every transform of its noun** (`src/logic/rules-override.ts:47-69`). `X IS X` adds X to `unchangingSubjects` without checking its condition, then marks every other `X IS Y` transform overridden. `X ON ROCK IS X` may therefore prevent X elsewhere from transforming. **Code-based.**

17. **Conditional negation of `GROUP` may leave stale group membership** (`src/logic/rule-match.ts:87-105`, `src/logic/resolve.ts:139-158`). With unconditional `X IS GROUP` and conditional `X ON ROCK IS NOT GROUP`, property resolution can remove `group` from an X on ROCK. The group-member map is built from the positive rule alone and can still let `GROUP IS YOU` match that X. **Code-based.**

18. **Negated subjects may match a `LEVEL` icon that should be nameless** (`src/logic/rule-match.ts:46-53`, `:595-611`). `isLevelIcon()` forces the initial match false, but `subjectNegated` then flips false to true for every non-text item. A physical `level` icon created by `X IS LEVEL` can therefore receive properties or effects from `NOT BABA IS ...`, despite the matcher comment saying it should match no subject, even a negated one. **Code-based; requires a level icon and negated-subject rule.**

19. **The solver prunes defeat states that gameplay allows to recover** (`src/logic/solve.ts:628-629`, `:724-725`, `:1094-1123`, `src/web/app-model.ts:305-315`). Every search strategy discards `lose` successors or skips their expansion, while the Web reducer deliberately keeps accepting turns after a loss because autonomous changes or late wins can recover the board. A solution requiring turns after the defeat flag can therefore be reported as `exhausted` or missed entirely. **Code-based.**

20. **`EMPTY IS SWAP` can report a swap without applying it** (`src/logic/step/phases-movement.ts:646-661`). `byId` stores the original `fearItems` objects, then `next` clones them. The swap loop changes the originals but returns `next`, whose coordinates remain unchanged. It also mutates its input board despite the immutable step contract. **Code-based.**

21. **`BOOM` can destroy units outside its blast area across a row boundary** (`src/logic/step/interactions.ts:205-219`, `src/logic/helpers.ts:3-4`). Blast coordinates are converted directly to a linear cell key with no bounds check. A source on the left or right edge can query a key belonging to the previous or next row and mark a non-neighboring unit removed. **Code-based.**

## Medium

1. **Solution icon clicks do nothing** (`src/web/app-events.ts:60-63`, `src/web/app-game-view.ts:60-80`). The click delegate requires an `HTMLElement`, while the inline icon is an SVG path. **Observed:** a path click left the confirmation closed; a button click opened it.

2. **An old replay load can take over a later visit** (`src/web/app.ts:227-237`). The asynchronous completion compares only the golden name. Leaving and re-entering the same level before the load resolves can satisfy that check and start playback without confirmation in the new visit. **Code-based.**

3. **Replay load errors are invisible to the user** (`src/web/app.ts:227-237`). A failed or malformed golden payload is caught and ignored after the confirmation closes. The Solution command then appears to do nothing, with no error state or retry cue. **Code-based.**

4. **Golden binding may pair a solution with a different board** (`src/web/app-golden-binding.ts:53-77`). A unique normalized title and size win before layout comparison; an explicit `levelIndex` overrides even that. After a level edit, a stale recording can remain bound, and the replay opens its recorded layout rather than the board the player was solving. **Code-based.**

5. **Rule text can invert a negated condition** (`src/view/render-helpers.ts:13-19`). The renderer ignores `condition.objectNegated` and prints `condition.negated` after the condition word. `ON NOT ROCK` and `NOT ON ROCK` can therefore be omitted or displayed as each other, misleading the active-rules UI. **Code-based.**

6. **Official import collapses stacked identical units** (`src/tools/import-official-levels-convert.ts:51-79`). Coordinates are stored in a `Set` keyed by entity statement. Two same-kind units at one cell on separate input layers become one generated item, although entity multiplicity can affect rules and movement. **Code-based; depends on source data.**

7. **Official import silently drops differently sized layers** (`src/tools/import-official-levels-binary.ts:165-172`). The shared traversal skips a layer when its dimensions differ from the first, and the converter and verifier both use that traversal. This can omit entities while verification still reports a consistent import. **Code-based; depends on source data.**

8. **Regex-based pack rewriting can misread JavaScript strings as imports** (`src/web/pack-format.ts:47-53`, `:76-114`). Dependency scanning and rewriting operate on source text without parsing JavaScript syntax. A chunk containing a string literal such as `import("./example.js")` can be treated as a dependency or rewritten inside the string, causing a missing payload or altered runtime text. **Code-based; depends on bundled source content.**

9. **Macro search can discard distinct states at the same cell** (`src/logic/solve.ts:959-1011`). Its flood records only one parent and one state per cell, although reaching that cell by another route can change facing, rules, turn-sensitive effects, or movable objects. `macro` can miss a solution and still return `exhausted`. **Code-based; depends on dynamic board behavior.**

10. **Macro paths may use a state from an unprocessed input** (`src/logic/solve.ts:1003-1008`). `arrive()` always keeps `step(...).state` even when `result.changed` is false; the Web reducer and replay tooling discard such a state. A later macro move can therefore be searched from a state that the returned input sequence will not reproduce. **Code-based.**

11. **Modal dialogs do not manage keyboard focus** (`src/web/app-game-view.ts:196`, `:292`, `:416-421`). The dialogs set `aria-modal` and toggle visibility, but no focus move, focus trap, or inert background is wired. Tab can reach controls behind the open dialog, and assistive technology may still encounter them. **Code-based.**

12. **A gamepad can act through a dialog opened in the same frame** (`src/web/app-gamepad.ts:231-275`). `dialogOpen` is sampled before Select toggles the reference dialog. If Select arrives with a movement or action button, processing continues under the stale `false` value and can advance the board behind the new dialog. **Code-based.**

13. **Conditional `LEVEL EAT X` rules may consume units when inactive** (`src/logic/step/interactions.ts:423-440`). The level-eat loop matches only the rule's object word, with no test of the rule's condition against the virtual level. A conditional level-eat rule can therefore delete X even when its condition does not hold. **Code-based.**

14. **`EMPTY POWERED` rules are always treated as unpowered** (`src/logic/empty.ts:90-116`, `src/logic/rule-match.ts:383-411`). The empty-cell matcher leaves every `powered*` condition false, while the unit matcher derives `POWERED` from board-wide `X IS POWER*` rules. A powered board may therefore activate unit rules but never equivalent `EMPTY POWERED ...` rules. **Code-based.**

15. **Empty conversion conditions lose `IDLE` and turn-dependent rolls** (`src/logic/resolve-transforms.ts:350-373`). The transform pass builds a fresh empty match context without passing the current runtime's `idle` or `turn`. `EMPTY IDLE IS X` and `EMPTY OFTEN/SELDOM IS X` may use different verdicts from other rules evaluated in the same turn. **Code-based.**

16. **`HAS` drops lose `IDLE` and turn-dependent rolls** (`src/logic/step/shared.ts:471-495`). Its fresh match context omits `idle` and `turn`, so a conditional `X IDLE HAS Y` cannot activate on a wait and `OFTEN/SELDOM` rolls are seeded as turn zero. This is independent of the missing property-rule context above. **Code-based.**

17. **Recursive condition checks can contaminate sibling branches** (`src/logic/rule-match.ts:294-308`, `:397-409`, `:615-620`). `matchesRuleSubject()` adds a rule to a shared `visited` set but never removes it after a failed nested `FEELING` or `POWERED` check. A later candidate in the same search can be skipped as already visited even though it belongs to a different branch. **Code-based.**

18. **The last level offers a dead “Next Level” command** (`src/web/app-game-view.ts:389-410`, `src/web/app-commands.ts:83-89`). The win card always shows and enables Next Level, while the command mapper returns no action when the current index is the final level. The card hides its Menu action on a win, leaving its main action inert. **Code-based.**

19. **`WORD` stabilization can silently stop with a mismatched parse** (`src/logic/rule-runtime.ts:157-215`). The collection loop returns the current runtime after 50 passes even when `wordIds` still differs from `parsedWordIds`. If a word-dependent rule cycle fails to stabilize, rules and the units carrying `WORD` can disagree instead of reporting an unresolved rule state. **Code-based; requires a cycling rule layout.**

20. **Conditional `EMPTY IS <direction>` does not steer empty movement** (`src/logic/step/phases-movement.ts:506-521`, `:544-551`). The per-cell property map can contain a direction granted by `EMPTY NEAR X IS RIGHT`, but the movement code derives `dirProp` only from unconditional direction rules. An empty cell with `MOVE` and only a conditional facing direction can therefore fail to move or use the wrong shared direction. **Code-based.**

21. **Conditional `EMPTY FOLLOW X` is excluded from steering** (`src/logic/step/phases-movement.ts:522-541`). The empty-follow rule list explicitly filters out every rule with a condition. Even when an empty cell satisfies a `NEAR`/`WITHOUT`/`IDLE` condition, its `FOLLOW` direction is ignored. **Code-based.**

22. **`FEAR/FOLLOW GROUP` cannot find group members** (`src/logic/step/phases-movement.ts:55-70`, `:110-121`). Verb target matching handles `ALL` and `TEXT` but compares every other object word to the item's literal name. `GROUP`, `GROUP2`, and `GROUP3` therefore cannot select their member units as targets. **Code-based.**

23. **Multiple `NUDGE` directions use property order instead of take order** (`src/logic/step/phases-movement.ts:347-360`, `:409-432`, `src/logic/resolve.ts:158-162`). The movement phase chooses the first `nudge*` property, while property resolution alphabetically sorts props. A unit with multiple nudge directions may take the alphabetically first direction rather than the phase's declared `nudgeright`, `nudgeup`, `nudgeleft`, `nudgedown` priority. **Code-based.**

24. **A partial object override can lose the canonical text type** (`src/tools/import-official-levels-tile-map.ts:42-53`). When `[tiles]` supplies `objectNNN_name` but omits `objectNNN_unittype`, `normalizeRawName()` receives `false` instead of the canonical slot's text type. A text-slot rename without a matching type override can import as a physical object, changing rule parsing and push behavior. **Code-based; depends on source data.**

25. **Official level admission can exclude boards whose words are built from letter units** (`src/tools/import-official-levels.ts:248-259`, `src/logic/level-admission.ts:14-30`). `levelHasWinCondition()` expressly recognizes letter-spelled `WIN/END/DONE`, but the separate `missing-you_text-win_text` filter still requires a literal `YOU` or `WIN` tile. An otherwise referenced level that forms its control and victory rules from type-5 letters can be dropped before import. **Code-based; depends on source data.**

26. **An unexpectedly detached 3D canvas can leave background work running** (`src/web/board-3d-renderer-runtime.ts:332-342`, `:483-485`, `:521-567`). When a frame detects a disconnected container it clears `container` and stops RAF, but does not stop the sprite interval or disconnect the `ResizeObserver`; later timer fires continue and the observer retains the detached element until an explicit `unmount()` or remount. **Code-based; depends on host removal without lifecycle cleanup.**

27. **Dense stacked letters can suppress an entire line of valid words** (`src/logic/letter-words.ts:167-207`). The parser multiplies every cell's letter-choice count for a maximal row or column and skips the whole run above 4096 combinations. A few heavily stacked cells can therefore disable even short, unambiguous words elsewhere in that same run, changing active rules solely because unrelated letters were added. **Code-based; requires a dense letter run.**

28. **`MORE` copies can inherit the source unit's per-unit memory** (`src/logic/step/phases.ts:84-96`, `src/logic/step/phases-movement.ts:129-192`, `:787-806`). The new copy spreads all source fields and removes only `floatLatch`, retaining `followed`, `prevX/prevY`, `teleported`, and `originName`. A newly made follower may lock onto the source's target, or a `BACK` copy may rewind to its parent's old cell rather than its own origin. **Code-based.**

29. **`LEVEL IS TELE` can place units outside a one-cell-wide or one-cell-high board** (`src/logic/step/teleport.ts:65-78`). The destination starts at coordinate 1 even when width or height equals 1; the corresponding RNG range is clamped to one but the base coordinate is not. A valid 1xN or Nx1 level can therefore receive out-of-bounds item positions after teleportation. **Code-based; depends on narrow levels.**

30. **Different letter spellings of the same word can lose a valid scan span** (`src/logic/letter-words.ts:128-148`, `src/logic/rules.ts:229-250`). Spelled words are deduped by direction, word, and start cell, omitting end cell/span. A one-cell `SHARP` letter stacked with `S`, followed by `HARP`, can spell `sharp` in one or five cells; only the first variant survives, so a neighboring operator can be parsed at the wrong boundary or missed. **Code-based; requires stacked letter alternatives.**

31. **Stacked `AND` connectors may undercount rule instances** (`src/logic/rules-parse-terms.ts:42-45`, `:143-178`, `src/logic/rule-runtime.ts:157-165`). Each chain takes only the first `AND` term found at a cell, whereas ordinary stacked subject/object terms retain their distinct source variants. Two separate `AND` cards bridging the same words may collapse into one sentence instance, affecting multiplicity-sensitive rules such as `BOOM` or `SHIFT`. **Code-based; depends on stacked connectors.**

32. **`WITHOUT NOT EMPTY` cannot ignore the subject's own occupied cell** (`src/logic/rule-match.ts:252-270`). For the special `EMPTY` parameter, the negated-object branch requires `context.byCell.size === 0`, which cannot hold while evaluating a real item already indexed in `byCell`. An otherwise solitary unit can never satisfy `X WITHOUT NOT EMPTY`, unlike the generic `WITHOUT` path, which excludes the subject itself from the matching set. **Code-based.**

33. **`FEAR` can read a different cell across the board edge** (`src/logic/step/phases-movement.ts:227-240`). The four adjacent positions are encoded with `keyFor()` before any bounds check. At the left edge, `x = -1` maps to the previous row's last cell; at the right edge, `x = width` maps to the next row's first cell. A feared target there may make the unit flee from a target that is not adjacent, while `FEAR EMPTY` can also treat a space outside the board as an empty neighbor. **Code-based.**

34. **Negated-subject `EAT` rules do not participate in movement collisions** (`src/logic/step/move-core.ts:118-145`, `src/logic/step/move-batch-runtime.ts:276`, `src/logic/step/move-single-runtime.ts:290`). Both movement-time eat predicates explicitly skip `subjectNegated`, although `matchesRuleSubject()` can evaluate such rules. If `NOT BABA EAT ROCK` should let a non-Baba enter a `STOP/PUSH ROCK`, the movement verdict treats the rock as an obstacle; the later interaction pass cannot undo that blocked movement. **Code-based; rule semantics should be compared with the official engine.**

35. **Conditional `LEVEL IS <direction>` may not steer room movement** (`src/logic/step/shared.ts:240-266`). `resolveLevelProps()` can activate a conditional direction at the level's nominal cell, but the direction-setting loop excludes every rule with `condition`. A room under `LEVEL NEAR ROCK IS RIGHT` plus `LEVEL IS MOVE` may continue scrolling in its previous direction even while the conditional `RIGHT` is active. **Code-based.**

36. **`LEVEL IS SHIFT` can discard a facing change on a blocked rider** (`src/logic/step/phases-movement.ts:971-989`). The level-shift sweep changes each qualifying clone's `dir` before skipping `SLEEP`/`STILL` riders. When none can be queued, the no-movers return hands back the original `items`, despite `facingChanged` being true, so the turn reports a direction change that does not survive. **Code-based.**

37. **A unit with both `FEAR` and self-movement can lose its fear move** (`src/logic/step/phases-movement.ts:421-483`, `:628-640`, `src/logic/step/move-batch-runtime.ts:120-121`, `:309-310`). The self-mover entry precedes the fear entry, while batch arrows are keyed by ID and ignore the second entry. For `FEAR` amount one, there is no later extra fear step, so a unit with `MOVE` and `FEAR` may take only its self-move direction. **Code-based; combined-rule timing should be compared with the official engine.**

38. **Different autonomous movement takes share one frozen batch** (`src/logic/step/phases-movement.ts:344-359`, `:421-483`, `:584-586`). The comments specify separate official drains for `MOVE/AUTO/CHILL` and each `NUDGE` direction, but the implementation sorts all entries and sends them to one `moveItemsBatch()` call. Later groups can therefore check collisions against the board before earlier groups' moves are committed, changing pushes, blocks, or swaps. **Code-based; depends on interactions between mover groups.**

39. **`LEVEL IS LOCKED<direction>` does not gate border push or pull** (`src/logic/step/shared.ts:357-418`). `levelPushPullDelta()` checks the player's `locked*` prop but never tests the level's resolved `locked*` prop at either contact cell. A room that refuses an ordinary `LEVEL IS YOU/MOVE` scroll in that direction can still be displaced by `LEVEL IS PUSH/PULL`. **Code-based.**

40. **`LEVEL IS SLEEP` blocks player-driven border push and pull** (`src/logic/step/shared.ts:357-358`, `:271-282`). Border movement returns immediately when the level has `sleep`, while the room's direct `LEVEL IS YOU` scroll explicitly allows a player action through `sleep`. A sleeping pushable room may therefore react differently to two player-driven routes despite the stated sleep semantics. **Code-based; official edge behavior should be checked.**

41. **Border push/pull uses end-of-turn control status to decide who pushed** (`src/logic/step.ts:460-484`, `src/logic/step/shared.ts:367-410`). The detector iterates the final `after` board and requires `isYouLike(item)`, although the input move was collected from the earlier YOU set. A former YOU that loses the property later in the turn can have its border push/pull omitted; a unit that gains YOU after movement can be credited with one it never attempted. **Code-based.**

42. **Conditional `LEVEL IS STILL` at a contact edge may not stop border displacement** (`src/logic/step/shared.ts:357-358`, `:379-414`). The early still check resolves level properties only at `(0,0)`, while `PUSH/PULL` may be granted and evaluated at another border cell. If `LEVEL NEAR ROCK IS STILL` holds only at the contact, the function can still add a push/pull delta because it never checks contact-local `still`. **Code-based.**

43. **Border push/pull ignores the level's float layer** (`src/logic/step/shared.ts:367-414`, `:423-424`). The detector checks the player's position and `YOU` property but never compares the player's latched float with `LEVEL IS FLOAT` at the contact. A grounded unit may push or pull a floating room frame, unlike other level-contact paths that gate on matching float layers. **Code-based; depends on float and border rules.**

44. **A later community solution can overwrite a shorter one in the same import run** (`src/tools/import-solutions.ts:136-155`, `:220-227`, `:257-276`). `covered` is read once before processing entries and never updated after an emitted win. Two solutions for the same uncovered level use the same output filename, so the later file can overwrite the earlier one even when it takes more inputs; the same applies to two improvements shorter than the original incumbent. **Code-based; depends on multiple candidate files per level.**

45. **Improved nested golden files are emitted at the wrong relative path** (`src/tools/import-solutions.ts:264-274`). The replacement name uses `path.basename(replaces.file, '.json')`, dropping any subdirectory under the scanned golden root. Merging the output back into `goldens/` can leave the original nested recording in place and add a second root-level recording instead of replacing it. **Code-based; depends on nested golden paths.**

46. **Solver skip mode trusts a stale indexed golden without replaying it** (`src/tools/solve-levels.ts:472-493`, `src/tools/import-solutions.ts:139-149`). An entry with `levelIndex` is accepted as coverage immediately, and the community importer likewise treats its input length as authoritative. If the level changed or the recording is malformed, an unsolved board can be omitted from a solver sweep or block an otherwise valid import. **Code-based; depends on stale golden data.**

47. **Zero or negative waypoint stride can hang golden re-solving** (`src/tools/solve-levels.ts:183-191`, `:245-249`, `src/tools/cli.ts:13-19`). `numArg()` accepts any finite number, but `resolveGoldens()` increments `i` by `stride` in a loop over replay states. `--waypoint-stride 0` never advances, and a negative value moves away from the limit when the recording has enough states. **Code-based.**

48. **The build can expose an indexed replay that does not win** (`scripts/build-single-html.ts:171-217`, `src/web/app-golden-binding.ts:47-77`). Manifest construction reads the inputs and layout but does not inspect `golden.status` or replay the path before binding it to a campaign level. A stale or newly added losing recording can still mark the menu cell as solved and become the Solution button's replay payload when the build runs without the golden test gate. **Code-based; depends on invalid recording data.**

## Low

1. **Shader prewarm leaves temporary instanced meshes undisposed** (`src/web/board-3d-renderer-factory.ts:179-217`). It renders two new `InstancedMesh` stand-ins, then only removes them from the scene. Their instance attributes may retain GPU allocations until context teardown; `mesh.dispose()` is absent. **Code-based.**

2. **Solution importer retains the first failure as its “closest” result** (`src/tools/import-solutions.ts:280-285`). `Number('5/10')` is `NaN`, so the comparison can never replace the first nonempty `closest` tag. Diagnostics for same-title candidate levels may point at the wrong failure. **Code-based.**

3. **The level-text parser accepts non-finite and out-of-bounds coordinates** (`src/logic/parse-level.ts:58-72`). Only `NaN` is rejected; `Infinity`, fractions, and positions outside `Size` pass through. A malformed imported level can then reach array indexing, rule scans, and rendering with invalid cell positions. **Code-based; static shipped data may not trigger it.**

4. **Generated level templates do not escape template-literal delimiters** (`src/tools/import-official-levels.ts:61-64`). `renderLevelsTs()` inserts imported title/body text directly inside backticks. A source title containing a backtick or `${...}` can break or alter generated TypeScript. **Code-based; depends on source data.**

5. **Golden snapshots omit gameplay state used by later turns** (`src/logic/replay.ts:20-31`). Serialized checks cover visible item fields and props, but exclude `followed`, `emptyConverted`, back anchors, IDs, and turn. A regression in one of these fields can pass a replay snapshot until a later input exposes it; an end-of-record latent regression may never be detected. **Code-based test gap.**

6. **Template-literal minification can alter unrelated JavaScript** (`scripts/build-single-html.ts:52-70`, `:303-309`). `minifyInlineLevelTemplates()` searches the emitted JavaScript with a backtick regex and rewrites any body that resembles level text. It does not parse template syntax or escaped backticks, so a future code or data literal meeting that heuristic can be changed during the build. **Code-based; depends on bundled content.**

7. **Concurrent 3D renderers share a texture with per-renderer disposal** (`src/web/board-3d-textures.ts:342-365`, `src/web/board-3d-renderer-dispose.ts:65`). `getToonGradientMap()` caches a module-wide `DataTexture`, while each renderer's disposal releases it. With two live renderers, closing one may force the other to upload the shared texture again; a newly created renderer then gets a different singleton while the survivor still holds the old texture. **Code-based; requires concurrent renderer instances.**

8. **Rule highlighting can mark unused stacked letters as active** (`src/logic/rules.ts:326-338`, `src/logic/letter-words.ts:214-230`). Once a parsed phrase covers a cell, every letter unit in that cell is added to the rule's text IDs, regardless of which stacked letter choice actually spelled the word. A nonparticipating letter can therefore receive an active or overridden rule mark. **Code-based; requires stacked letter alternatives.**

9. **Alt-modified browser shortcuts may become game commands** (`src/view/input-web.ts:36-42`, `:68-74`, `src/web/app-events.ts:216-228`). The keyboard mapper rejects Ctrl and Meta but does not inspect Alt. An `Alt+Left`/`Alt+Right` keydown can map to movement or menu selection, after which the window handler calls `preventDefault()`, potentially suppressing browser back/forward navigation. **Code-based; browser shortcut interception varies by platform.**

10. **Autonomous movement variants may stack differently from `MOVE/FALL`** (`src/view/stack-policy.ts:3-31`). The `moveFall` visual priority recognizes only `move` and `fall`; `auto`, `chill`, directional `nudge*`, and directional `fall*` are absent. Two objects with equivalent self-moving or falling behavior can therefore switch front/back order solely because the property uses a variant spelling. **Code-based visual-consistency concern.**

11. **`--only` can silently exclude a named community solution** (`src/tools/import-solutions.ts:99`, `:200-201`). Candidate titles are stripped to alphanumerics by `normTitle()`, but the user's filter is only lowercased. `--only "Secret Garden"` therefore cannot match a `Secret Garden` candidate because the compared title is `secretgarden`. **Code-based CLI usability concern.**

12. **An invalid solver shard can silently process zero levels** (`src/tools/solve-levels.ts:386-394`, `:520-528`). `--mod k/n` validates integer values and positive `n` but not `0 <= k < n`. A value such as `4/2` satisfies validation and makes every campaign index fail `index % n !== k`, producing a no-work sweep instead of an argument error. **Code-based.**

13. **Directory symlink cycles can hang recursive tool scans** (`src/tools/cli.ts:22-37`). `walkFiles()` follows every directory symlink via `statSync()` and recurses without a visited-realpath set. A self-referential or mutually linked directory under a supplied golden path can cause unbounded recursion or an eventual stack error. **Code-based; requires a cyclic symlink in input directories.**

## Scope

OCR 1.12.9 identified 164 code/configuration candidates in the root-commit-to-`HEAD` range after excluding generated data, snapshots, vendored skills, plans, and tests. Screening coverage: `total_files=164`, `reviewed_files=164` by repository-wide search and checks, `skipped_files=0`, `coverage_rate=100%` for that screening. Detailed manual reading targeted the cited modules and their callers; this is not exhaustive per-file manual certification, and additional issues may remain. `pnpm check` passed (941 tests), and `pnpm build` produced the local HTML. Neither check rules out the items above.

---

# notes_code-review-fix — code-review-2026-09-24 逐条处置

82 条全部核实。✅=已修(附测试) ◐=部分成立(实证缩小范围) ⏸=engine-dependent 暂缓 ✓=核实已正确,无需改动

## High(21)

- ✅ H1 solver 合并不同未来的状态 — `stateKey`/`scanItems` 补持久字段(id/prevX,Y/originName/followed/turn/levelDir/emptyConverted);per-turn 死字段(converted/spawned/teleported/floatLatch)实证不入——下步入口被清或重采样,存储值从不被读
- ✅ H2 条件 WIN 不求值 — `win.ts` levelYou 分支经 `ruleContext` 求 `rule.condition`
- ✅ H3 静态板误报 — static 判定计入 make/write 产生的差异
- ✅ H4 深度上限出错误结论 — `searchGuard` 区分 depth/exhausted 结果
- ◐ H5 语义变化报 unchanged — 成立部分已修:`sameItemFields` 补 `id`/`originName`/`prevX,Y`/`followed`;评审主张的 converted/spawned/teleported/floatLatch 经探针证伪(计入产生幽灵 push,`12-crab-storage` undo 回归),加注释+双向回归测试
- ✅ H6 OPEN/SHUT 已毁仍杀对方 — 对手方须仍存在
- ✅ H7 条件 EAT LEVEL — 经 `levelRuleMatches` 按边界 OR 求值
- ✅ H8 条件 DEFEAT 毁 LEVEL IS YOU — 同上
- ✅ H9 EMPTY 条件否定宾语 — `matchesEmptyCondition` 全分支接 `objectNegated`
- ✅ H10 条件 GROUP 成员不生效 — `GroupMembers` 分层(byName + per-item granted/denied)
- ✅ H11 规则重收丢条件上下文 — recollect/rebind 传 `idle`/`turn`
- ✅ H12 HAS 条件看不到属性规则 — `appendHasSpawns`/`appendEmptyHasSpawns` 带完整 rules 上下文
- ✅ H13 EMPTY IS YOU 丢失不报负 — lose 判定在前一步棋盘解 `emptyPropsByCell`
- ✅ H14 条件 MIMIC NOT 误挡 — `protectedPairs` 记录条件,仅同条件否决
- ✅ H15 双条件 MIMIC 丢条件 — `RuleCondition` 加 `and` 复合;复制条件 = 源∧mimic
- ✅ H16 条件恒等规则误压 transform — 仅否决同条件 transform
- ✅ H17 条件 GROUP 否定残留 — 负向规则按条件摘除 per-item 成员资格
- ✅ H18 否定主语命中无名 LEVEL 图标 — `subjectNegated` 不翻转 level 图标的 false
- ✅ H19 solver 剪掉可恢复的 lose — 四个搜索驱动不再丢 lose 后继
- ✅ H20 EMPTY IS SWAP 报而不换 — 移动分批 drain,swap 写入 clone
- ✅ H21 BOOM 跨行越界 — 爆炸格按矩形范围判定

## Medium(48)

- ✅ M1 solution 图标点击无效 — `instanceof HTMLElement` → `Element`(SVG 节点),回归测试
- ✅ M2 旧 replay 抢占新访问 — `playReplay` 用 state 对象身份做访问令牌
- ✅ M3 replay 失败不可见 — `replayLoadFailed` → `statusEl`(aria-live),reducer 生命周期测试
- ✅ M4 golden 绑错板 — 布局签名为绑定前提,title 仅同布局消歧,pin 也要签名一致;测试与文档同步
- ✅ M5 条件否定词渲染颠倒 — 否定前缀在条件词前、`objectNegated` 在宾语前,递归处理 `and`
- ✅ M6 导入折叠同格同种单位 — 坐标计数(Map<coord,Map<name,count>>)而非 Set 去重;回归测试
- ✅ M7 导入丢异尺寸层 — `forEachBoardTile` 逐层按自身尺寸裁边+索引;回归测试
- ✅ M8 正则改写误认字符串 — `maskPackCodeText` 词法掩码(字符串/模板/注释),原码匹配+掩码判起点,位置 splice;注入 loader;测试
- ✅ M9 宏搜索同格丢态 — flood 键扩为 (cell,来向,奇偶)
- ✅ M10 宏路径用未处理输入的态 — `arrive()` 在 `changed=false` 保留前态
- ✅ M11 模态不管焦点 — inert 背景 + 焦点移入/还原
- ✅ M12 同帧手柄穿透对话框 — `dialogOpen` 在 select 后重采样
- ✅ M13 条件 LEVEL EAT X — 同 H7 共享 `levelRuleMatches`
- ✅ M14 EMPTY POWERED 恒否 — empty 侧 powered 走单元侧求值
- ✅ M15 empty 转换丢 IDLE/turn — `resolve-transforms` empty context 传 extras
- ✅ M16 HAS 丢 IDLE/turn — has-spawn 上下文透传 extras(随 H12)
- ✓ M17 递归条件污染兄弟 — `visited.delete` 回溯恢复已在,核实无误,不改
- ✅ M18 末关死 Next — `hasNextLevel` 走 snapshot→viewUpdate→view;customLevel 不跳关
- ⏸ M19 WORD 稳定化静默返回 — 需自激 `is word` 循环布局才可能触发,官方 `code()` 对不收敛情形同样无解;返回末轮 runtime 是确定性取舍,无分叉证据。deferred
- ✅ M20 条件 EMPTY IS <dir> — empty 方向从 per-cell props 读(条件已评估)
- ✅ M21 条件 EMPTY FOLLOW X — follow 规则按 cell 评估条件
- ✅ M22 FEAR/FOLLOW GROUP 找不到成员 — `matchesVerbTarget` 走 `matchesRuleObjectWord`
- ✅ M23 多 NUDGE 顺序 — 按 take 序而非字母序
- ✅ M24 部分覆盖丢 canonical text 型 — `_unittype` 缺省回退 canonical 槽位
- ✅ M25 字母拼词关卡被误拒 — `levelHasWordTile` 共享助手,准入与 capability 复用
- ✅ M26 3D canvas 脱落后台空转 — `releaseContainer` 拆 observer+sprite timer,tick 脱插件与 unmount 共用
- ✅ M27 密集堆叠字母压整行 — `letter-words` 按窗口枚举
- ✅ M28 MORE 副本继承记忆 — 复制剥离 per-unit 记忆字段
- ✅ M29 LEVEL IS TELE 越界 — 窄板钳制
- ✅ M30 同词异拼丢扫描区间 — dedupe 键含 endKey
- ✅ M31 堆叠 AND 少计实例 — 每个 and 卡各产一条链
- ✅ M32 WITHOUT NOT EMPTY 忽略自身格 — rule-match 条件求值排除主语占位
- ✅ M33 FEAR 跨边读错格 — 边缘格修正
- ✅ M34 否定主语 EAT 不参与碰撞 — move-core 接入
- ✅ M35 条件 LEVEL IS <dir> — level 方向经条件求值
- ✅ M36 LEVEL IS SHIFT 丢朝向 — 受阻 rider 保留朝向变更
- ✅ M37 FEAR+自移动丢 fear — 双属性独立处理
- ✅ M38 不同自主移动共享冻结批 — 分批 drain
- ✅ M39-43 LEVEL LOCKED/SLEEP/STILL/float 边框推拉 — `shared.ts` 边框 push/pull 全套条件化
- ✅ M44 同轮较劣解覆盖较优 — emit 后立即刷新 `covered`
- ✅ M45 嵌套 golden 丢子目录 — `path.relative(coverageDir ?? emitDir)` 保留路径+建父目录
- ✅ M46 skip 模式信陈旧索引 — `levelIndex` 快路径也回放验证,失败回落 layout 绑定;import-solutions `covered` 扫描同改
- ✅ M47 waypoint-stride 0/负挂起 — 正整数校验
- ✅ M48 构建暴露输局回放 — `buildGoldenIndex` 绑定点回放验证,golden 必须 win

## Low(13)

- ✅ L1 prewarm 临时 InstancedMesh 未 dispose — `dispose()` 释放实例属性(共享几何/材质不释放)
- ✅ L2 closest 首个失败占位 — `Number('5/10')` NaN 守卫修正
- ✅ L3 parse-level 放行越界/非整数 — 非整数 token 跳过,越界按 Size 过滤(修一处既有 fixture 越界 Wall)
- ✅ L4 模板注入关卡文本 — `renderLevelsTs` 转义反引号/`${`
- ✅ L5 golden 快照漏字段 — `serializeState` 按 H5 同一边界扩持久字段;新增 `scripts/rerecord-goldens.ts` 重录 333 个
- ✅ L6 minify 误改无关 JS — 转义感知反引号匹配(shader 同步)
- ✅ L7 共享 toon 纹理被单 renderer 释放 — 模块生命周期持有,注释警告;context 销毁时 GPU 回收
- ✅ L8 堆叠字母全亮 — `SpelledWord.letters` 记录选中字母,marking 只认被选中者;回归测试
- ✅ L9 Alt 快捷键被吞 — `altKey` 字段 + 两 mapper 拒绝;测试
- ✅ L10 move/fall 家族栈优先级 — `STACK_MOVE_FALL_PROPS` 补全 11 个变体
- ✅ L11 `--only` 规格不一致 — 参数过 `normTitle`
- ✅ L12 `--mod` 分片无校验 — `0 <= k < n` 整数校验
- ✅ L13 目录 symlink 环 — `walkFiles` realpath 去重;回归测试

## 验证

- `rtk pnpm check`:957 tests 全绿,lint+type-check 通过
- `rtk pnpm build`:单文件产物正常(595 KiB)
- 333 个 golden 全部重录并通过回放断言

## 同类横扫(复盘后按缺陷类横扫全仓)

横扫中新发现并已修的同类残留:

- ✅ `levelItemSignature` 用 `new Set` 折叠 `name@x,y` —— 堆叠同种单位签名相同,golden 绑定无法区分(M6 同类)。改 multiset 排序拼接;corpus 全绿
- ✅ `convertOneLevel` 输出板尺寸只取第一层 —— M7 放开异尺寸层遍历后,更大层的 tile 坐标会越界并被 L3 静默过滤。改为全层裁切尺寸并集
- ✅ `scanItems`/`stateKey` 漏 `item.props` —— `word` prop 参与下一步规则解析,同位不同 props 的两态被合并(H1 残留)。按存储序折叠 prop 序列
- ✅ `changed` 判定漏 `emptyConverted` —— "empty 生成→同步销毁"净零步会让失标配格丢失(H5 同类)。集合单调递增,大小比较即精确
- ✅ `emitGolden` 不建父目录,improve 路径 `replaceAll('/','-')` 拍平嵌套名(M45 同类,且 `a/b` 与 `a-b` 撞名)。emitGolden 内建 dirname,调用点传嵌套原名
- ✅ solve-levels 三处 golden 读取无畸形守卫 —— `inputs`/`level` 缺失时 resolve/improve/skip 都会崩在中途(M46 同类)。统一 `typeof` 校验,跳过并计数

横扫确认干净的类:

- 事件目标收窄:全部 `instanceof Element`,`closest` 对 SVG 节点安全
- 键盘修饰符:`input-web` 单一映射源,alt/ctrl/meta 全部拒绝;无平行实现
- 规则条件求值:rule-match/resolve/empty/shared/move-core/interactions 全站点核对,条件均经 `matchesRuleSubject`/`matchesEmptyCondition`/`levelRuleMatches` 或按文档化意图跳过(静态组名推导、solver 启发式)
- dispose 覆盖:board-3d 全部 remove 点配套释放自有资源;toonGradientMap 为唯一模块级 GPU 单例,已文档化
- `serializeState`/`sameItemFields`/`itemSignature`/`scanItems` 字段集已对齐(持久字段全集一致,turn 内死字段一致排除)
- `decodeReplayInput` 未知字符→skip:回放必须 win 才绑定,垃圾输入自然被验证拦下,无需改严
- `minifyHtml` 的 `>` 属性值风险:输入全为受控静态标记,无含 `>` 的属性值——潜在脆弱点,非现行 bug,不引 parser
- `compressInputs`/`replayFrom`/`replayLevel` 的 `changed=false` 语义与 M10 修复一致
- 其余 `fs.readdir` 站点均为扁平遍历,无递归环风险
