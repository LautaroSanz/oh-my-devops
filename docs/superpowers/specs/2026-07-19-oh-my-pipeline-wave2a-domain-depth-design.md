# oh-my-pipeline: Wave 2a — Domain Depth (Fan-out/Fan-in, Artifacts, Multi-Approver Gates, Caching, Optional Stages)

## Context

`oh-my-pipeline` just finished its Wave 1 catch-up (progression/engagement: achievements, star scoring, `localStorage` save/load, category-based unlock rule, 4 `challenges` levels) in this same session, bringing it to parity with sibling repos at 8 levels total (4 `basics` + 4 `challenges`). Its engine (`src/lib/engine/{resources,parser,simulator}.ts`, ~210 lines total) simulates a CI/CD pipeline CLI: `pipeline trigger/status/logs/retry/approve/cancel` over a linear array of `Stage` objects, each advancing strictly in array order until a `willFailOnce` stage fails, a `requiresApproval` stage blocks, or the array runs out. This document is the cross-project "Wave 2a: domain depth" pass — the same recipe already applied this session to `oh-my-kube`, `oh-my-docker`, and `oh-my-monitoring`.

Today's engine has three structural limits that this wave lifts, without discarding the existing linear-pipeline behavior any of the 8 shipped levels rely on:

1. **Stage order is the only dependency model.** There is no way to express "C needs both A and B" (fan-in) or "A and B can run independently of each other" (fan-out) — `advance()` walks the array left-to-right and stops dead at the first blocker, so even independent branches would be blocked by an unrelated failure ahead of them in the array.
2. **Stages never exchange state.** A "build" stage and a "deploy" stage are thematically linked only by prose in `description`/`logs` — there's no modeled concept of a build producing something a later stage actually consumes.
3. **Approval and re-run are single-shot binary gates.** One `approve` call always fully clears the one stage currently waiting; there's no N-of-M governance model, no way to say "this stage's result is unchanged since last run, skip it," and no way to let a player consciously bypass a non-critical stage.

## Scope

### 1. Data model (`src/lib/engine/resources.ts`)

All additions are optional fields on the existing `Stage`/`PipelineState` types, or a widened `PipelineVerb` union — nothing existing changes shape:

```ts
export type StageStatus = 'pending' | 'running' | 'success' | 'failed' | 'waiting-approval' | 'cancelled'

export interface Stage {
  name: string
  status: StageStatus
  logs: string[]
  requiresApproval: boolean
  willFailOnce: boolean
  // Wave 2a additions — all optional, all default to "off"/absent:
  dependsOn?: string[]           // explicit prerequisite stage names (fan-out/fan-in)
  producesArtifact?: string      // artifact name this stage adds to state.artifacts on success
  requiresArtifacts?: string[]   // artifact names that must already be present, or this stage fails
  requiredApprovals?: number     // N approvals needed to clear this gate (default 1)
  approvalsGranted?: number      // approvals recorded so far (default 0)
  cached?: boolean                // true = automatic deterministic "cache hit", bypasses willFailOnce/requiresApproval/artifact checks
  optional?: boolean              // true = eligible for the new `pipeline skip <stage>` verb
}

export interface PipelineState {
  stages: Stage[]
  artifacts?: Record<string, boolean>   // new top-level collection, absent/empty by default
}

export type PipelineVerb = 'trigger' | 'status' | 'logs' | 'retry' | 'approve' | 'cancel' | 'skip' | 'artifacts'
```

`ParsedCommand`/`CommandResult` are unchanged.

### 2. Parser (`src/lib/engine/parser.ts`)

- `VALID_VERBS` gains `'skip'`, `'artifacts'`.
- `VERBS_WITH_STAGE_ARG` gains `'skip'` (`pipeline skip <stage>`, same shape as `logs`/`retry`). `artifacts` takes no stage argument (same shape as `status`).

No change to tokenization, flag parsing, or any existing verb's parsing.

### 3. Simulator (`src/lib/engine/simulator.ts`) — dependency-aware `advance()`

**The core rewrite.** `advance()` moves from "walk the array, stop at the first blocker" to "repeatedly sweep the array, advancing any stage whose dependencies are satisfied, until nothing changes (bounded by `stages.length + 1` passes — no cycles are supported, matching the fact that nothing in this codebase validates DAG-acyclicity today either)."

```ts
function effectiveDependencies(stage: Stage, index: number, stages: Stage[]): string[] {
  if (stage.dependsOn) return stage.dependsOn
  return index === 0 ? [] : [stages[index - 1].name]
}
```

**Backward-compatibility argument (verified empirically by the full existing test suite, not just by this argument):** for any stage that doesn't declare `dependsOn`, its effective dependency is exactly "the previous stage in the array must be `success`" — which is mathematically identical to the old code's "iterate in order, `break` the instant a blocker is hit" behavior for every existing level (none of which use `dependsOn`). A blocked stage under the old code left everything after it untouched (`break`); under the new code, everything after it has an unmet implicit dependency and also stays untouched. The observable end state after one `advance()` call is identical.

Per-stage evaluation order inside a sweep, once a stage's dependencies are satisfied:
1. **`cached: true`** → immediate `success` (adds `producesArtifact` to `state.artifacts` if declared), skipping every check below. Represents "unchanged since last run" — no real hashing, just a level-authored boolean, per the hard no-timers/no-randomness constraint.
2. **`requiresArtifacts` not all present in `state.artifacts`** → `failed`, with a synthetic log line appended (`Missing artifact: X`) so `pipeline logs <stage>` stays a meaningful diagnostic tool. This is a genuinely dynamic outcome (depends on what the player actually triggered/skipped/cancelled earlier), so it cannot be pre-scripted into the level's static `logs` like every other message today — this is the one place Wave 2a appends a runtime log line instead of only ever reading level-authored ones.
3. **`willFailOnce`** → `failed` (unchanged from today).
4. **`requiresApproval`** → `waiting-approval` (unchanged from today).
5. Otherwise → `success` (adds `producesArtifact` to `state.artifacts` if declared).

**Multi-pass fixed point, not single left-to-right pass:** a single sweep is insufficient for a stage whose dependency is declared *later* in the array than itself (e.g., a level author lists `[package, build]` where `package` depends on `build`). Repeating the sweep until nothing changes (capped at `stages.length + 1` iterations) guarantees convergence for any acyclic dependency set regardless of declaration order, while adding zero real-time/non-determinism — it's just bounded iteration within one synchronous function call.

**`replaceStage` and `handleCancel` bug fix (required by the new `artifacts` field):** both currently reconstruct `PipelineState` as a bare `{ stages }` literal, silently dropping any other top-level key. This was harmless while `PipelineState` had only one key; it would silently wipe `state.artifacts` on every `retry`/`approve`/`cancel` call once that field exists. Fix: `{ ...state, stages }` in both places — preserves `artifacts` (and any future optional top-level field) through every state transition. This is a required, in-scope fix caused directly by adding `artifacts`, not a drive-by change.

**`handleApprove` becomes N-of-M aware:**

```ts
function handleApprove(state: PipelineState): CommandResult {
  const pending = state.stages.find((s) => s.status === 'waiting-approval')
  if (!pending) return { state, output: 'Error: no stage is waiting for approval.', error: true }

  const required = pending.requiredApprovals ?? 1
  const grantedNow = (pending.approvalsGranted ?? 0) + 1

  if (grantedNow < required) {
    const partial = replaceStage(state, pending.name, (s) => ({ ...s, approvalsGranted: grantedNow }))
    return { state: partial, output: `Approval ${grantedNow}/${required} recorded for '${pending.name}'. Needs ${required - grantedNow} more.` }
  }

  const approved = replaceStage(state, pending.name, (s) => ({ ...s, status: 'pending', requiresApproval: false, approvalsGranted: grantedNow }))
  const next = advance(approved)
  return { state: next, output: formatStatus(next) }
}
```

For any stage without `requiredApprovals` (every existing level), `required = 1` and the very first `approve` call clears it exactly as today — verified by the existing `approve` tests in `simulator.test.ts` staying green unmodified.

**New `handleSkip` (backs the new `skip` verb):**

```ts
function handleSkip(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: '"pipeline skip" requires a stage name.', error: true }
  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }
  if (!stage.optional) return { state, output: `Error: stage '${cmd.stage}' is not optional and cannot be skipped.`, error: true }
  if (stage.status !== 'pending' && stage.status !== 'failed') {
    return { state, output: `Error: stage '${cmd.stage}' cannot be skipped from its current state (${stage.status}).`, error: true }
  }
  const index = state.stages.findIndex((s) => s.name === cmd.stage)
  if (!dependenciesSatisfied(stage, index, state.stages)) {
    return { state, output: `Error: stage '${cmd.stage}' still has unmet dependencies.`, error: true }
  }
  const skipped = replaceStage(state, cmd.stage, (s) => ({ ...s, status: 'success' }))
  const next = advance(skipped)
  return { state: next, output: formatStatus(next) }
}
```

**Deliberate design decision: skip does NOT auto-produce `producesArtifact`.** Skip means "this stage's output doesn't exist this run" — a stage marked `optional` in level content is a stage whose *output*, if any, nothing downstream should require. This keeps the two mechanics (caching vs. skipping) semantically distinct instead of overlapping: `cached` means "we know the output already exists, reuse it"; `skip` means "we're consciously not producing it." Level authors must never mark a stage both `optional: true` and the sole producer of an artifact something else `requiresArtifacts` — see levels below, none do.

**New `handleArtifacts` (backs the read-only `artifacts` verb, mirrors `status`):**

```ts
function handleArtifacts(state: PipelineState): CommandResult {
  const names = Object.entries(state.artifacts ?? {}).filter(([, present]) => present).map(([name]) => name)
  return { state, output: names.length === 0 ? 'No artifacts produced yet.' : names.join('\n') }
}
```

**`formatStatus` gains an optional approval-progress suffix**, shown only when it would actually differ from today's output:

```ts
const approvalSuffix =
  s.status === 'waiting-approval' && s.requiredApprovals && s.requiredApprovals > 1
    ? ` (${s.approvalsGranted ?? 0}/${s.requiredApprovals} approvals)`
    : ''
```

For every existing level (`requiredApprovals` always undefined), `approvalSuffix` is always `''` — output byte-identical to today, verified by existing `.toContain(...)` assertions in `simulator.test.ts`.

### 4. New `ObjectiveCheck` variant (`src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`)

```ts
| { type: 'artifactExists'; artifact: string }
```

```ts
case 'artifactExists':
  return state.artifacts?.[check.artifact] === true
```

### 5. Level unlock: third tier (`src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`)

```ts
export type LevelCategory = 'basics' | 'challenges' | 'advanced'
```

```ts
export function areAllChallengesComplete(levels: Level[], progress: Record<string, LevelProgress>): boolean {
  const challenges = levels.filter((l) => l.category === 'challenges')
  return challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)
}

export function isLevelUnlocked(level: Level, levels: Level[], progress: Record<string, LevelProgress>): boolean {
  if (level.category === 'challenges') return areAllBasicsComplete(levels, progress)
  if (level.category === 'advanced') return areAllChallengesComplete(levels, progress)
  return true
}
```

Same function signature as today — internal logic only extends one tier further, exactly mirroring the `challenges` gate built in the Wave 1 catch-up earlier this session.

### 6. Level content — 9 new `advanced` levels

Roughly the same scope as the sibling repos' Wave 2a "advanced" tiers (8-10 levels). One concept-cluster per level, building toward two capstones:

| id | Title (ES) | Teaches |
|---|---|---|
| `advanced-01` | Ramas en paralelo | fan-out + fan-in (`dependsOn`) |
| `advanced-02` | Una rama a la vez | fan-out branches fail/recover independently |
| `advanced-03` | De la build al deploy | `producesArtifact`/`requiresArtifacts`, `artifactExists` objective, `pipeline artifacts` |
| `advanced-04` | Artefacto faltante | the missing-artifact failure mode + recovery via `retry` |
| `advanced-05` | Paso opcional | `optional` + `pipeline skip` |
| `advanced-06` | Aprobación de dos personas | `requiredApprovals` (N-of-M) |
| `advanced-07` | Cache caliente | `cached` auto-skip |
| `advanced-08` | Pipeline de release | capstone: fan-in + artifacts + multi-approval |
| `advanced-09` | El pipeline definitivo | capstone: all 5 mechanics combined |

Every solution is traced command-by-command against the real simulator before being finalized (same convention as the Wave 1 `challenges-*` levels), not just inferred by hand.

### 7. Achievements (`src/lib/gamification/achievements.ts`)

`GREEN_PIPELINE_LEVEL_IDS` gains all 9 `advanced-*` ids — every new level ends with `pipelineSucceeded` (none are cancel-themed like `basics-04`/`challenges-03`), so all correctly count toward "first green pipeline." This is the only touch to this file; no new achievements or stat categories are introduced (that would be Wave 1 territory, already closed).

## Explicitly out of scope

- **Real timers, wall-clock ordering, or `Math.random()`-based flakiness.** `cached` is a static, level-authored boolean; the multi-pass `advance()` loop is bounded iteration inside one synchronous call, not simulated elapsed time.
- **Cross-referential validation of `dependsOn` targets** (checking a named dependency actually exists as a sibling stage). The existing validator only checks shape, never cross-field/cross-stage semantics (e.g., it already doesn't check that an `ObjectiveCheck.stage` refers to a real stage name) — adding this one case would be inconsistent scope creep against the validator's own established convention. Left as level-author responsibility, same as today.
- **Cyclic `dependsOn` detection/rejection.** Undefined behavior (affected stages simply never become ready); not runtime-enforced, matching the validator's shape-only philosophy.
- **Anonymous/automatic artifact production on skip.** Deliberately excluded — see Decision in §3 above.
- **New achievements or `PlayerStats` fields.** Wave 1 fixed the achievement/stat categories; this wave only extends the pre-existing `GREEN_PIPELINE_LEVEL_IDS` set with new ids that fit the *existing* achievement's own criteria.
- **Dashboard visual changes (`StagePanel.svelte`).** Terminal/engine-only wave, matching how most sibling Wave 2a passes stayed terminal/engine-only. `StagePanel.svelte` already renders from generic `Stage[]`/`status` and needs no change to display the new fields correctly (it doesn't need to *visualize* `dependsOn`/artifacts/approval-progress to remain correct — it just won't show that extra depth, which is an acceptable, explicitly-deferred UI gap, not a bug).
- **A UI surface for the `advanced` tier's lock state beyond what `LevelSelect.svelte` already generically renders** (the existing per-tier lock/star/section rendering added in the Wave 1 catch-up already generalizes to a third category with no further UI code changes needed — verified during implementation, not assumed).

## Risk check

**The field-stripping regression class that hit sibling repos this session does NOT structurally apply to this repo's validator.** `src/lib/game/levelValidation.ts`'s `assertValidLevel` validates with `collectLevelErrors` and then returns `data as Level` — a direct type-cast of the original, already-parsed object, never a field-by-field reconstruction (`{ id: l.id, title: l.title, ... }`). There is no reconstruction step anywhere in this file for the level object itself, so a new field on `Level`/`Stage`/`PipelineState` is never at risk of being silently dropped at registration time — it rides along on the object untouched. The pre-existing `category` field was independently confirmed correctly threaded through validation (`VALID_CATEGORIES` set + the `category` check in `collectLevelErrors`) — no gap found there.

**A related but distinct risk does apply and is addressed in the plan:** because validation is shape-checking, not reconstruction, a new field that is *never validated* doesn't get stripped — it gets silently **accepted even when malformed** (e.g., `dependsOn: "build"` instead of `["build"]` would pass through unchecked and crash later at a random call site instead of failing loudly at registration, the exact failure mode `assertValidLevel` exists to prevent). Every new optional field this wave introduces (`dependsOn`, `producesArtifact`, `requiresArtifacts`, `requiredApprovals`, `approvalsGranted`, `cached`, `optional` on `Stage`; `artifacts` on `PipelineState`; `'artifactExists'` as an `ObjectiveCheck` type; `'advanced'` as a `LevelCategory`; `'skip'`/`'artifacts'` as verbs) is threaded through `levelValidation.ts` in the same task that introduces it — the implementation plan calls this out per-task, not as a single deferred cleanup step.

**Backward compatibility of the `advance()` rewrite** is the single highest-risk item in this wave (a genuine behavioral rewrite of the scheduling core, not a pure addition). Mitigated by: (a) the mathematical equivalence argument in §3, (b) the existing `simulator.test.ts` suite (12 tests covering trigger/status/logs/retry/approve/cancel on plain linear pipelines) must pass completely unmodified — any need to touch an existing test in that file is treated as a signal to stop and re-examine the design, not to "fix the test," and (c) the full `levels/index.test.ts` regression suite (all 8 shipped `basics`+`challenges` levels, solved against the real simulator) must keep passing unchanged after the rewrite, before any new level content is even authored.
