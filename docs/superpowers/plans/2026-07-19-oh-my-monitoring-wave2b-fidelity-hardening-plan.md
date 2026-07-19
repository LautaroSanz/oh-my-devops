# Implementation Plan: oh-my-monitoring Wave 2b — Engine Fidelity Hardening

Spec: `docs/superpowers/specs/2026-07-19-oh-my-monitoring-wave2b-fidelity-hardening-design.md`

General rules for every task below:
- Real TDD: write the failing test(s) first, confirm RED, implement the minimal fix, confirm GREEN.
- After every task: run `npm test` (full suite) and `npm run check` (typecheck via svelte-check) —
  both must show 0 failures / 0 errors before moving to the next task.
- After every task: `npx vitest run src/levels/index.test.ts` must still show "registers exactly 18
  levels" and every `solving <id> satisfies all its objectives` test green, unchanged — this is the
  empirical re-verification the spec's risk check calls for, not just an assumption.
- Commit at the end of each task with a conventional-commit message.

## Task 1 — Fix the labeled-metric selector's missing-closing-brace slice bug

**Files:** `src/lib/engine/parser.ts`, `src/lib/engine/parser.test.ts`

1. RED: add a test to `parser.test.ts` — `mon metrics http_error_rate{region=us-east` (no closing
   brace) should parse `labels` as `{ region: 'us-east' }` (full value, not truncated to `us-eas`).
   Also add a control-case test confirming a well-formed selector with a closing brace still parses
   identically to before (guards against a regression in the fix itself).
2. GREEN: in `parseCommand`'s `metrics` case, change
   `selector.slice(braceIdx + 1, selector.indexOf('}'))` to compute the end index as
   `selector.indexOf('}') === -1 ? selector.length : selector.indexOf('}')` before slicing.
3. Verify: `npm test`, `npm run check`, level-solvability replay (Task rules above).
4. Commit: `fix: mon metrics label selector no longer truncates the last char when the closing brace is missing`

## Task 2 — `mon slo create` gets the same duplicate-name and metric-existence guards `mon alert create` has

**Files:** `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`

1. RED: add two tests under the existing `describe('slo', ...)` block in `simulator.test.ts`:
   - `slo create errors when an SLO with the same name already exists` (create once, create again with
     a different metric/target, expect `result.error === true` and the original rule unchanged in
     `result.state.slos`).
   - `slo create errors when the referenced metric does not exist` (no metric in `state.metrics`,
     expect `result.error === true`).
2. GREEN: in `handleSloCreate` (`simulator.ts`), add — in this order, matching `handleAlertCreate`'s
   order — a duplicate-name check (`hasOwn(state.slos, cmd.name)` →
   `` `Error: SLO "${cmd.name}" already exists.` ``) and a metric-existence check
   (`hasOwn(state.metrics, cmd.metric)` → reuse `` `Error: metric not found: ${cmd.metric}` `` verbatim,
   same message `handleAlertCreate`/`handleRecord` already use).
3. Verify: `npm test`, `npm run check`, level-solvability replay. Specifically confirm `advanced-06`
   and `advanced-10`'s scripted solutions still pass unchanged (both call `slo create` after already
   setting up the underlying metric via `metrics set` — this is the exact scenario the spec's risk
   check relies on empirically holding).
4. Commit: `fix: mon slo create rejects duplicate names and unknown metrics, matching mon alert create`

## Task 3 — `mon slo <name>` formats numbers consistently and states OK/BREACHED explicitly

**Files:** `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`

1. RED: add tests to the existing `describe('slo', ...)` block:
   - `slo read formats the current metric value with the same precision as the budget figure` (use a
     metric value with a long decimal, e.g. `99.949999`, assert the output does NOT contain the raw
     unrounded string and DOES contain the value rounded to 2 decimals).
   - `slo read reports OK when the budget is non-negative` and
     `slo read reports BREACHED when the budget is negative` (reuse the two existing budget scenarios
     already in the test file — `0.05` remaining and `-0.4` remaining — adding an assertion on the new
     status word to each rather than introducing new fixtures).
2. GREEN: in `handleSloRead`, format the `current` value with `.toFixed(2)` (same as `budgetRemaining`
   already is) and append `` ` — ${budgetRemaining >= 0 ? 'OK' : 'BREACHED'}` `` to the output string.
3. Verify: `npm test`, `npm run check`, level-solvability replay (confirm `advanced-06`/`advanced-10`
   still pass — neither asserts the exact `slo read` output string, both check `sloBudget`/`commandRan`
   objectives against state, per the spec's risk check).
4. Commit: `feat: mon slo read shows consistent decimal precision and an explicit OK/BREACHED status`

## Task 4 — `mon alert list` gains a header row and a SINCE column

**Files:** `src/lib/engine/simulator.ts`, `src/lib/engine/simulator.test.ts`

1. RED: extend the existing `describe('alert list', ...)` block:
   - `alert list includes a header row naming its columns` (non-empty rule list; assert output contains
     `NAME`, `METRIC`, `THRESHOLD`, `STATUS`, `SINCE`).
   - `alert list shows when a pending rule started, in ticks` (a rule with
     `status: 'pending', pendingSince: 2`; assert output contains `2` alongside `pending`).
   - `alert list shows when a silenced rule's silence expires, in ticks` (a rule with
     `status: 'silenced', silencedUntil: 5`; assert output contains `5` alongside `silenced`).
   - `alert list shows <none> for the SINCE column on rules with no tracked timing` (a plain `firing`
     rule with no `pendingSince`/`silencedUntil`; assert output contains `<none>`).
   - Confirm the existing `lists every existing rule with its status` test still passes with its
     current assertions (`toContain('high_cpu')`/`'cpu_usage'`/`'firing'`) — no rewrite needed there,
     it should stay green through the formatting change since it only uses substring assertions.
2. GREEN: in `handleAlertList`, add a header line before the mapped rows (only in the non-empty
   branch — the existing "no rules" message stays untouched) and add the `SINCE` column per rule per
   the spec's §2a rule (`pending` → `pending since tick N`; `silenced` → `until tick N` or `<none>` if
   `silencedUntil` is absent; everything else → `<none>`). Drop the inline `threshold ${value}` text
   from each data row now that a real `THRESHOLD` header exists.
3. Verify: `npm test`, `npm run check`, level-solvability replay.
4. Commit: `feat: mon alert list gets a header row and surfaces pending/silence timing already tracked in state`

## Task 5 — Final verification and self-review

1. Full suite: `npm test` — confirm 0 failures.
2. Typecheck: `npm run check` — confirm 0 errors/warnings.
3. Level content: `npx vitest run src/levels/index.test.ts` — confirm "registers exactly 18 levels" and
   all 18 `solving <id> satisfies all its objectives` tests pass, unchanged from baseline.
4. Diff every level JSON file against its pre-Wave-2b committed version (`git diff` scoped to
   `src/levels/*.json`) to confirm zero bytes changed — the hard constraint on this wave.
5. Read the full diff of `src/lib/engine/parser.ts` and `src/lib/engine/simulator.ts` once more end to
   end as a self-review pass: confirm every new error message matches an existing sibling's wording
   style (no newly-invented phrasing family), confirm no `Date.now()`/`setTimeout`/wall-clock crept in
   anywhere, confirm the two "risk check" claims in the spec (no shipped level trips the new SLO
   guards; no shipped level trips the parser fix) still hold against the final code, not just the
   version audited at design time.
6. Push to `origin/master`.
