# oh-my-pipeline Wave 2b — Implementation Plan

Implements both specs:
- `2026-07-19-oh-my-pipeline-wave2b-i-fidelity-fixes-design.md` (tasks 1-4)
- `2026-07-19-oh-my-pipeline-wave2b-ii-real-time-and-output-design.md` (tasks 5-6)

Each task: RED test(s) first, minimal GREEN implementation, then run the full suite (`npx vitest run`), typecheck (`npx svelte-check --tsconfig ./tsconfig.json`), and the level-registration/solvability harness (`src/levels/index.test.ts`, part of the full suite) before moving to the next task. Commit after each task with a conventional-commit message.

## Task 1 — Fix `handleTrigger`'s blocked-message wording

- RED: new test in `simulator.test.ts` asserting the blocked-trigger error output says `waiting-approval`, not `pending`.
- GREEN: edit `simulator.ts:111`.
- Verify: full suite green, typecheck green.

## Task 2 — Standardize "Error: " prefix on all error outputs

- RED: tests asserting `result.output.startsWith('Error: ')` for the 5 previously-unprefixed paths (trigger-blocked, trigger-already-done, logs/retry/skip missing-stage-arg).
- GREEN: add the prefix at each of the 5 sites (`simulator.ts:111, 118, 130, 139, 187`).
- Verify: full suite green, typecheck green. Double check no test elsewhere asserted the old unprefixed text (confirmed none do during audit; re-confirm by running the suite).

## Task 3 — Cross-stage dependency-graph validation

- RED: new tests in `levelValidation.test.ts` for:
  - duplicate stage names rejected
  - `dependsOn` referencing a nonexistent stage rejected
  - `dependsOn` self-reference rejected
  - `requiresArtifacts` referencing an artifact no stage `producesArtifact` rejected
  - a cyclic effective-dependency graph (explicit + implicit-previous-stage fallback) rejected
  - all of the above: a valid graph with none of these problems still passes with zero errors
- GREEN: implement `collectDependencyGraphErrors` (duplicate names, dangling/self dependsOn, dangling requiresArtifacts) and a cycle check using the same "sweep until no progress" fixed-point idiom `advance()` already uses (not a DFS), wired into `collectLevelErrors` right after the existing per-stage stage loop.
- Verify: full suite green (this includes `src/levels/index.test.ts`'s `registerAllLevels()` call — the real empirical proof no shipped level trips the new checks), typecheck green.

## Task 4 — Reorder `advance()`: approval gate before failure/artifact checks

- RED: new tests in `simulator.test.ts` (new `describe` near the existing N-of-M approvals block):
  - a stage with both `requiresApproval: true` and `willFailOnce: true` reaches `waiting-approval` first (not `failed`) on first `trigger`
  - after full approval, that same stage still fails on the approved run (willFailOnce still applies, just after the gate)
  - a stage with both `requiresApproval: true` and an unmet `requiresArtifacts` reaches `waiting-approval` first
  - existing cached-bypasses-willFailOnce test still passes unchanged (cached still short-circuits before both)
- GREEN: reorder the branches in `advance()` (`simulator.ts:66-100`) to cached → requiresApproval → missingArtifacts → willFailOnce → success.
- Verify: full suite green (including all existing N-of-M/fan-out/fan-in tests, unaffected by construction), typecheck green, all 17 levels still register/solve.

## Task 5 — Real simulated clock + per-stage timing

- RED, in stages (keep each a small, separately-verifiable increment):
  1. `resources.ts` type test (compile-level, via existing test files using `Stage`/`PipelineState`): add `time?: number` to `PipelineState`, `startedAt?: number`/`duration?: number` to `Stage`. No new file — just extend the type; TDD here is "existing tests still typecheck and pass," plus new assertions below drive the behavior.
  2. `simulator.test.ts`: a mutating verb (`trigger`) advances `state.time` by 30 from 0; a read-only verb (`status`, `logs`, `artifacts`) does not advance it at all.
  3. `simulator.test.ts`: a stage that resolves to `success` within a single `trigger` call gets `duration === 0`.
  4. `simulator.test.ts`: a `cached` stage gets `duration === 0` (same mechanism as #3, asserted separately since the spec calls this out explicitly as a must-not-regress case).
  5. `simulator.test.ts`: a stage that fails then is `retry`'d successfully on a later command shows `duration === 30` (one intervening tick), and its `startedAt` differs from the failed attempt's (retry clears prior timing).
  6. `simulator.test.ts`: a stage requiring 2 approvals across 2 separate `approve` calls, then resolving to `success`, shows a `duration` reflecting the ticks elapsed since it first entered `waiting-approval` (not reset to 0 at the approval moment).
  7. `simulator.test.ts`: `skip` leaves `startedAt`/`duration` both `undefined`.
  8. `simulator.test.ts`: `cancel` freezes `duration` for a stage that had already started (`waiting-approval`), and leaves timing fields unset for a stage that never started (plain `pending`, blocked on a dependency).
- GREEN, matching each RED above:
  1. Extend `resources.ts`.
  2. Add `MUTATING_VERBS` set and the single gated tick at the top of `applyCommand` (`state.time = (state.time ?? 0) + (MUTATING_VERBS.has(cmd.verb) ? 30 : 0)`, threaded through to whichever state object continues down the dispatch — decide during implementation whether this is cleanest as a pre-step in `applyCommand` that rewrites `state` before the switch, given `applyCommand` currently takes `state` as-is and dispatches immediately).
  3. In `advance()`: stamp `startedAt` (if unset) the moment a pending+deps-satisfied stage is examined, using the (already-ticked) `state.time`; stamp `duration` at the same tick value when a stage resolves to `success`/`failed` in that same pass (naturally `0` when both happen in the same call).
  4. (Covered by the same code path as #3 — cached branch also stamps `startedAt`+`duration`.)
  5. `handleRetry`'s reset also clears `startedAt: undefined, duration: undefined`.
  6. No change needed beyond #3's stamping rule if `startedAt` is preserved (not cleared) by `handleApprove`'s partial and final branches — verify by tracing, not assuming.
  7. No change needed — `handleSkip` doesn't touch timing fields at all (verify by tracing/testing, not modifying code that shouldn't need to change).
  8. `handleCancel` stamps `duration` for any cancelled stage that already has `startedAt` set, using the freshly-ticked `state.time`.
- Verify: full suite green, typecheck green, all 17 levels still register/solve (their `maxCommands` budgets are about command count, not simulated time, so unaffected — confirm empirically).

## Task 6 — `pipeline status` table redesign

- RED: replace/extend the existing `formatStatus`-related tests in `simulator.test.ts`:
  - update the exact-string test at `simulator.test.ts:413-417` ("is unchanged for a plain waiting-approval stage") to assert the new table shape instead of the old `'deploy      waiting-approval'` literal (this is the one pre-existing test this task is expected to change, per the spec's cosmetic-output-change allowance)
  - the "1/3 approvals" suffix test (`simulator.test.ts:404-411`) becomes an APPROVALS-column assertion
  - new assertions: DEPENDS ON column shows comma-joined effective dependency names (or `-`); ARTIFACT column shows `producesArtifact` (or `-`); CACHE column shows `hit` (or `-`); STAGE column appends `(optional)` when set; DURATION column matches Task 5's stamped/live values including the live-growing `waiting-approval` case
  - the loose `toContain('build')`/`toContain('pending')` test (`simulator.test.ts:76-84`) needs no change (still true of a table row) — confirm it still passes rather than assuming
- GREEN: rewrite `formatStatus` in `simulator.ts` to emit a header row plus one padded row per stage with the seven columns from the spec, using a `formatDuration` helper.
- Verify: full suite green, typecheck green, all 17 levels still register/solve. Manually eyeball the rendered table for at least 2-3 real shipped levels (e.g. `advanced-08`, `advanced-09`) via a quick scratch script or test, to confirm real-world readability, not just unit-level column assertions.

## Final verification (after all 6 tasks)

1. `npx vitest run` — full suite green.
2. `npx svelte-check --tsconfig ./tsconfig.json` — 0 errors, 0 warnings.
3. Re-run `src/levels/index.test.ts` specifically and confirm: 17 levels registered, 4/4/9 category split unchanged, every scripted solution still satisfies its objectives unchanged, every solution still fits its `maxCommands` unchanged.
4. Self-review the full diff (`git diff` against the last pushed commit) against both specs' scope and out-of-scope sections — confirm nothing crept in beyond what was designed.
5. Commit (if not already committed per-task) and push directly to `origin/master`.
