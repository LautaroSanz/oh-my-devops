# oh-my-pipeline: Wave 2b-i — Engine Bug Fixes and Cheap Fidelity Wins

## Context

Wave 2a (domain depth: fan-out/fan-in stage dependencies, artifacts, N-of-M approval gates, deterministic caching, optional/skippable stages, `pipeline skip`/`pipeline artifacts` — 4→17 levels) shipped, was reviewed, and pushed. That effort's own SDD progress log (`.superpowers/sdd/progress.md`, final whole-branch review) already flagged several low-severity loose ends without fixing them:

> - Low: `pipeline cancel` on an all-pending pipeline soft-locks the level (no in-game restart button yet, only "← Niveles" re-select).
> - Low: error message style is inconsistent across verbs (some prefixed "Error:", some not); trigger's blocked-message wording says "pending" but the actual guard is failed/waiting-approval.
> - Low: retry only resets the target stage, not "the following ones" as spec text says — functionally equivalent given the stop-on-failure invariant, but spec wording drifted from implementation.

A fresh, full re-read of the entire engine (`src/lib/engine/resources.ts`, `parser.ts`, `simulator.ts`, and `src/lib/game/levelValidation.ts`/`objectives.ts`/`levelManager.ts`) for this Wave 2b audit confirms the first item above is real and finds several more in the same family, plus two genuine edge-case bugs in the fan-out/fan-in and N-of-M approval logic the audit was specifically asked to re-check.

This repo's engine is three small files (~350 lines total) — nothing like oh-my-kube's many-resource-kind surface — so this pass stays a single spec rather than kube's three-way split; scope 2 (real time) and scope 3 (output fidelity) genuinely couple around the same `formatStatus`/`Stage` shape here and are covered together in the sibling spec, `2026-07-19-oh-my-pipeline-wave2b-ii-real-time-and-output-design.md`.

## Scope: six independent fixes

### 1. `handleTrigger`'s blocked message says "pending" when the guard checks "waiting-approval"

`src/lib/engine/simulator.ts:106-113`:
```ts
function handleTrigger(state: PipelineState): CommandResult {
  const blocked = state.stages.some((s) => s.status === 'failed' || s.status === 'waiting-approval')
  if (blocked) {
    return {
      state,
      output: 'Pipeline is waiting on a failed or pending stage. Use retry or approve.',
      error: true,
    }
  }
```
The guard checks `failed` or `waiting-approval`. The message says "pending" — but `pending` is the normal, unremarkable resting state of every stage before it runs; it is never what blocks a trigger. This is a genuine internally-inconsistent message between a code path and its own guard, previously flagged and never fixed.

**Fix:** change the message to say `waiting-approval`, matching the guard: `'Pipeline is waiting on a failed or waiting-approval stage. Use retry or approve.'`

### 2. Inconsistent "Error: " prefixing across error outputs

Also previously flagged, confirmed still true. Every `error: true` result in `simulator.ts` is rendered in red by `Terminal.svelte` regardless of text content, so the "Error: " prefix is purely a text-level consistency question, not a functional one — but right now five error messages omit it while the rest of the module's error paths include it:
- `simulator.ts:111` (trigger, blocked)
- `simulator.ts:118` (trigger, already finished)
- `simulator.ts:130` (logs, missing stage arg)
- `simulator.ts:139` (retry, missing stage arg)
- `simulator.ts:187` (skip, missing stage arg)

**Fix:** prefix all five with `Error: `, matching the majority convention already used by `no such stage:`, `is not in a failed state.`, `is not optional and cannot be skipped.`, etc.

### 3. Fan-out/fan-in edge case: cyclic or dangling `dependsOn` produces a silently-stuck stage forever

`effectiveDependencies`/`dependenciesSatisfied` (`simulator.ts:34-43`) resolve a stage's prerequisite names by looking them up with `stages.find((s) => s.name === depName)?.status === 'success'`. Two structurally-invalid level configurations both currently pass `levelValidation.ts`'s validation untouched and then silently produce a stage that can never resolve, with zero diagnostic to the player:
- A `dependsOn` entry naming a stage that doesn't exist in the level (typo) — `undefined?.status === 'success'` is always `false`, so the dependent stage sits in `pending` forever.
- A cyclic effective-dependency graph — remember that a stage with **no** `dependsOn` implicitly depends on the *previous* array entry (`simulator.ts:34-37`), so a cycle can form from a mix of explicit and implicit edges (e.g. stage A explicitly `dependsOn: ['B']`, and B, declaring no `dependsOn` of its own, implicitly falls back to depending on *its own* previous array entry, which is A) — not just from explicit edges alone.

Manual trace of all 17 shipped levels' `dependsOn`/array-order pairs confirms none currently has a dangling reference, a self-reference, or a cycle — this is a latent robustness gap, not a shipped-content bug, but it is exactly the kind of "phantom/unreachable state" the fan-out/fan-in re-check was meant to find: a level author (or a future level) could ship an unsolvable pipeline with no engine-level signal.

Duplicate stage names are the same family of gap: `findStage`/`replaceStage` (`simulator.ts:10-16`) use `.find`, so a second stage sharing a name is permanently unaddressable by `logs`/`retry`/`skip` — again untouched by current validation, again absent from all 17 shipped levels by inspection.

**Fix:** extend `levelValidation.ts`'s `collectLevelErrors` with cross-stage structural checks over `initialState.stages`, run once the stages array itself is confirmed to be an array (alongside the existing per-stage `collectStageErrors` loop):
- Reject duplicate stage names.
- Reject any `dependsOn` entry naming a stage absent from the same level, or naming the stage itself.
- Reject any `requiresArtifacts` entry naming an artifact no stage in the level declares via `producesArtifact` (same "dangling reference" family — a requirement that can structurally never be met).
- Reject a cyclic effective-dependency graph, computed with the same "sweep until no progress" fixed-point technique `advance()` itself already uses (not a DFS — reuses the codebase's own idiom): repeatedly mark a stage resolved once every one of its effective prerequisites is resolved; any stage left unresolved after the sweep stabilizes is part of (or depends on) a cycle.

This is validation-time-only (registration boundary, `assertValidLevel`), not a runtime engine change — it cannot alter any shipped level's behavior since all 17 already pass it cleanly (verified empirically as part of implementation, not assumed).

### 4. N-of-M approval edge case: a stage combining `requiresApproval` with `willFailOnce` (or an unmet `requiresArtifacts`) never actually asks for approval

`advance()`'s per-stage branch order (`simulator.ts:66-100`) is currently: `cached` → `missingArtifacts` → `willFailOnce` → `requiresApproval` → success. Because `willFailOnce` and the artifact-precondition check are evaluated *before* `requiresApproval`, a stage that both requires approval and is scripted to fail once (or is missing a required artifact) fails outright on its very first `advance()` pass — it never reaches `waiting-approval` at all. `requiresApproval` becomes silently inert for any stage that also carries one of those other flags, which is the opposite of every real CI/CD system's environment-protection semantics (an approval gate blocks the *attempt* from running at all — it precedes the run, so it precedes whatever would make that run fail).

No shipped level currently combines `requiresApproval: true` with `willFailOnce: true` or an unmet `requiresArtifacts` on the same stage (confirmed by inspection of all 17 level JSON files and `simulator.test.ts`'s existing N-of-M/fan-in coverage), so this is a real, currently-latent ordering bug rather than a shipped-content regression risk.

**Fix:** reorder `advance()`'s per-stage checks to `cached` → `requiresApproval` → `missingArtifacts` → `willFailOnce` → success. A stage that also has `willFailOnce`/an unmet artifact requirement now correctly waits for approval first; once fully approved, `advance()` re-examines it with `requiresApproval` already cleared and applies the remaining checks in the same relative order as before (so it will still fail from the missing artifact or the scripted failure on the approved run, requiring the same `retry` the player would already need). This changes behavior only for the previously-broken combination; every existing test and shipped level is unaffected (re-verified empirically, not assumed, as part of implementation).

### 5. `handleRetry` doesn't reset a stage's prior "how long did the failed attempt take" bookkeeping

Not a fix in its own right — flagged here because it interacts directly with fix #4 above and with the real-time work in the sibling spec: `handleRetry`'s reset (`simulator.ts:148`) currently does `{ ...s, status: 'pending', willFailOnce: false }`. The sibling spec (2b-ii) adds `startedAt`/`duration` fields to `Stage`; retry must also clear those so a retried stage starts a fresh, honest timing window rather than inheriting the failed attempt's stale `startedAt`. Implemented as part of 2b-ii's task sequence, not here, but the two specs' plans must land in an order (or a single combined task) where this reset touches both `willFailOnce` and the new timing fields together — noted so the plan doesn't split them across tasks in a way that leaves a half-reset stage.

## Testing

Each fix gets a RED→GREEN test in the file that already covers its area: `simulator.test.ts` for fixes #1, #2, and #4 (new `describe` blocks alongside the existing "Wave 2a: N-of-M approvals" section for #4); `levelValidation.test.ts` for fix #3 (new `describe('cross-stage dependency graph validation')` block, mirroring the existing "Wave 2a field validation" section's style). No new test files — this is additive to existing coverage areas, matching Wave 2a's own testing convention.

After fix #3 lands, `src/levels/index.test.ts`'s existing "registers exactly 17 levels" test (which calls `registerAllLevels()`, and therefore runs every shipped level through `assertValidLevel`) is itself the empirical proof that no shipped level trips the new structural checks — if it did, `registerAllLevels()` would throw before any test runs at all. This is re-run after every change, not just once, per the task's "confirm every shipped level still registers" requirement.

## Explicitly out of scope

- **`pipeline cancel` on an all-pending pipeline soft-locking a level** (no in-game restart affordance) — a UI/product gap (missing restart button), not an engine-fidelity gap. Out of scope for an engine-focused pass; would belong with the already-known `Onboarding.svelte`/scoring-UI wiring gap this repo's Wave 2a review explicitly deferred.
- **Cancelling one branch of a multi-branch fan-out pipeline leaving sibling/downstream `pending` stages permanently stuck** with no distinct error surfaced (a real edge case found during this audit, but unreachable by any of the 17 shipped levels — none combine `cancel` with a multi-branch dependency graph). Fixing it requires a new design decision (cascading cancellation semantics, or a new "blocked" indicator distinct from plain `pending`) rather than a mechanical fix, which crosses into "new mechanic" territory this wave explicitly excludes.
- **`pipeline approve` has no stage-targeting argument** (`VERBS_WITH_STAGE_ARG` in `parser.ts:4` omits `approve`), so if a future level ever had two stages simultaneously `waiting-approval` from parallel fan-out branches, `handleApprove`'s `state.stages.find(...)` would always resolve the first one in array order with no way for the player to choose. Unreachable today (no shipped level has two concurrent approval gates), and fixing it means extending a verb's argument shape — a capability change, not a bug fix, so deferred rather than built speculatively.
- **`StageStatus` includes `'running'`, which no engine code path ever produces** (`advance()` only ever resolves a stage directly to `success`/`failed`/`waiting-approval` within a single synchronous call — there is no multi-tick "in progress" state by design, per the simulator's own "every resolution is immediate and deterministic" invariant). This is a genuine phantom/unreachable state, but unlike oh-my-kube's `replicasets` phantom-resource fix, there is no already-built machinery sitting idle to "wire up" — making `running` reachable would require a fundamentally different (multi-tick) execution model, a new mechanic explicitly out of scope; removing it from the type is a no-op cleanup with zero behavior change and no player-facing value. Left as-is, documented here as reviewed and consciously not touched.
- **Retry's spec-text drift** ("resets the following stages" vs. the actual "resets only the target stage" behavior) — a documentation/spec-wording issue in a prior design doc, not a code defect (the current behavior is correct and already covered by tests); not touched here.

## Risk check

Verified against the real `ObjectiveCheck` union (`src/lib/game/objectives.ts:5-9`): `stageStatus` reads `Stage.status`, `pipelineSucceeded` reads `Stage.status` across all stages, `commandRan` reads the ran-command log's `verb`/`stage`, `artifactExists` reads `PipelineState.artifacts`. None of the four check types reads output text, error-message wording, or any dependency-graph-validation outcome — every fix above is either a text-only cosmetic change (#1, #2) or a registration-time validation tightening / internal check-ordering change with no shipped level able to trigger the changed path (#3, #4). Confirmed empirically (not just by inspection) against all 17 shipped levels via `src/levels/index.test.ts`'s existing solvability harness, which is run after every implementation task.
