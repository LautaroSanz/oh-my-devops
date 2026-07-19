# oh-my-pipeline: Wave 2b-ii — Real Simulated Time + Honest `pipeline status` Output

## Context

Companion to `2026-07-19-oh-my-pipeline-wave2b-i-fidelity-fixes-design.md` (bug fixes, landed/landing first). This spec covers the audit's other two fronts, combined into one document because — unlike oh-my-kube's three-way split, where front 2 (real `AGE`) touched 14 resource interfaces and front 3 (per-kind `get`/`describe`) touched 9 resource kinds each needing its own handler — this engine has exactly one state shape (`Stage`/`PipelineState`) and exactly one status-rendering function (`formatStatus`). The two fronts land as a single cohesive change to that one function and that one shape; writing them as two separate documents would be ceremony without content.

### Finding: there is no time concept at all, not even a fake one

Unlike oh-my-kube (which had a real `ClusterState.time` that simply never incremented, so `AGE` always rendered `0s`), oh-my-pipeline's `PipelineState`/`Stage` types (`src/lib/engine/resources.ts`) have **no time-like field whatsoever** — no clock, no `createdAt`/`startedAt`, no duration. `pipeline status`'s output (`formatStatus`, `simulator.ts:18-28`) shows only a stage name and its status string. Real CI/CD tools (GitHub Actions, GitLab CI, Jenkins) always show a run/job duration and "started N ago" — this is a complete absence of a expected concept, not a hardcoded placeholder.

### Finding: `pipeline status`'s table is the least-informative surface of any Wave 2a-aware output

`formatStatus` renders one line per stage: `${s.name.padEnd(12)}${s.status}${suffix}`, where `suffix` is only ever the N/M approval-progress annotation. Wave 2a added five new per-stage properties players actively reason about while solving levels — `dependsOn`, `producesArtifact`/`requiresArtifacts`, `requiredApprovals`/`approvalsGranted`, `cached`, `optional` — and precisely none of them are visible in `pipeline status`'s output. A player has no in-terminal way to see "what does this stage depend on," "does this stage produce/need an artifact," or "is this stage cached" without reading the level's hints or the underlying JSON. This is the "still looks like a raw/generic dump" gap the audit was asked to check for, confirmed present.

## Scope

### 1. Data model: a single simulated clock plus per-stage timing

Add `time?: number` to `PipelineState` and `startedAt?: number` / `duration?: number` to `Stage` (`resources.ts`). All three are optional so no level JSON needs to change (none of the 17 shipped levels declare any of these fields; every read site falls back with `?? 0`/`?? undefined`, the same pattern already used for the existing optional `PipelineState.artifacts`).

- `PipelineState.time` — the simulated clock, starting at `0` (`createPipelineState()` sets it explicitly; every other read uses `state.time ?? 0` for states loaded straight from level JSON before any command has run).
- `Stage.startedAt` — the clock value the moment a stage is first examined by `advance()` with its dependencies satisfied (i.e., the instant it stops being purely "not yet begun"). Set once per attempt; cleared on `retry` (see below) so a retried stage gets an honest fresh window rather than inheriting the failed attempt's start time.
- `Stage.duration` — frozen the moment a stage reaches a *terminal* outcome for its current attempt (`success` or `failed` inside `advance()`, or `cancelled` inside `handleCancel`), computed as `time-at-that-moment − startedAt`. Not set for `waiting-approval` (still in flight — see rendering below) or for stages that never started at all (still blocked on unmet dependencies, or `skip`ped without ever running — see the skip decision below).

### 2. The clock advances exactly once per mutating command, at one gated point

A single `MUTATING_VERBS` set — `trigger`, `retry`, `approve`, `cancel`, `skip` — gates one increment at the very top of `applyCommand`, before any verb dispatch: `state.time` (defaulting to `0`) advances by a flat **30 seconds** if `cmd.verb` is in that set. `status`, `logs`, and `artifacts` never tick — they're read-only, and per the task's own framing, "the clock advances when something actually happens to the pipeline, not when a player is merely looking at it." The tick fires unconditionally for any mutating verb, even one that ultimately errors (e.g. `pipeline retry nope`) — mirroring oh-my-kube's precedent exactly (simplicity over precision: an attempted mutation still took simulated time, even a failed one), and avoiding a second conditional axis ("did it actually change anything") that adds real complexity for a cosmetic field no `ObjectiveCheck` reads.

30 seconds matches oh-my-kube's own constant exactly, chosen for the same reason: shipped level solutions run 1-8 commands, and 30s/command means even a short solution shows a real, legible `30s`-`1m` by the end rather than a `0s`-`Ns` range barely distinguishable from "broken."

### 3. Why this single tick point automatically keeps cached stages honest, with zero special-casing

`advance()` itself never ticks the clock — only `applyCommand`'s one gated point does, once, before `advance()` even runs. Every stage that resolves *within the same `advance()` call* — because it's `cached`, or because it's an ordinary stage that succeeds on its first attempt within a single `trigger` (including everything a fan-out/fan-in cascade resolves in one pass, e.g. `advanced-01`'s entire four-stage pipeline completing on one `pipeline trigger`) — gets `startedAt` and its terminal `duration` stamped from the *same* `state.time` value, so `duration` comes out to exactly `0` with no cache-specific branch anywhere in the formatting or stamping code. Only a stage that spans *multiple commands* (fails, gets `retry`'d later; waits for `approve` across one or more calls) accumulates a non-zero duration, because each intervening command ticks the clock once more before `advance()` runs again. This is the same shape the task asked for explicitly: "a cached stage's duration should read as near-instant/zero... not get inflated by the same tick logic as a real run" — achieved as an emergent property of the single-tick-point rule, not a workaround bolted on top of it.

### 4. `pipeline skip` does not stamp any timing field

`handleSkip` (`simulator.ts:186-211`) sets a stage directly to `success` without routing through `advance()`'s per-stage branch (this is pre-existing, not changed here — see the Wave 2a spec's own design for why `skip` bypasses artifact production too: skipping a stage means it never actually ran, so it shouldn't gain a fabricated artifact **or** a fabricated duration). `skip` leaves `startedAt`/`duration` both `undefined`; the render layer shows `-` for a skipped stage's duration, honestly representing "this never ran, there's nothing to time."

### 5. `handleRetry` clears the previous attempt's timing, not just `willFailOnce`

`handleRetry`'s reset (`simulator.ts:148`) changes from `{ ...s, status: 'pending', willFailOnce: false }` to also clear `startedAt: undefined, duration: undefined`. A retried stage starts a fresh, honestly-timed attempt rather than inheriting the failed attempt's stale start time (which would otherwise make a fast, successful retry falsely appear to have taken as long as the original failed run plus the retry).

### 6. `handleCancel` freezes duration for anything that had already started

For each stage being cancelled (`CANCELLABLE` = `pending`, `waiting-approval`; `running` is included in the set today but is unreachable dead code per the sibling spec's finding, not touched here): if it has a `startedAt` (it was `waiting-approval`, i.e. it had begun), stamp `duration` at cancel time using the freshly-ticked `state.time` (cancel is a mutating verb, so the tick has already happened before this runs). A stage still plain `pending` with no `startedAt` (never began — still blocked on a dependency) gets no timing fields at all when cancelled; rendered as `-`, honestly representing "never ran, then cancelled."

### 7. `pipeline status` becomes a real column table instead of `name + status`

New `formatStatus` output, one aligned header row plus one row per stage (kubectl-style: header row, no separator line), covering every Wave 2a property a player can currently only learn from the JSON or the level's hints:

```
STAGE           STATUS             DEPENDS ON        ARTIFACT     CACHE   APPROVALS   DURATION
build           success            -                 bundle       -       -           30s
testUnit        success            build             -            -       -           30s
testIntegration success            build             -            -       -           30s
deploy          waiting-approval   testUnit,testInt  -            -       1/2         15s
```

Column semantics:
- **STAGE** — the stage name, with `(optional)` appended when `stage.optional === true` (so a player can tell a stage is skippable from `pipeline status` alone, without checking hints).
- **STATUS** — unchanged status string.
- **DEPENDS ON** — comma-joined *effective* dependency names (same resolution `advance()` itself uses: explicit `dependsOn` if declared, else the previous stage, else none), or `-` for a stage with none.
- **ARTIFACT** — `stage.producesArtifact` if set, else `-`.
- **CACHE** — `hit` when `stage.cached` is true, else `-`. (Real CI tools distinguish "cache configured" from "cache hit **this run**"; this engine has no "configured but missed" state — `cached` is always a hit when set, so a two-value column is the honest fidelity ceiling here, not an invented simplification.)
- **APPROVALS** — `${approvalsGranted ?? 0}/${requiredApprovals}` when the stage has `requiredApprovals` set, else `-`. Replaces the old inline "(N/M approvals)" suffix that only appeared for `requiredApprovals > 1`; the new column always shows progress for any stage that declares `requiredApprovals`, which is a strict superset of the old behavior (a plain single-approval gate with no `requiredApprovals` field still shows `-`, matching today's suffix-omitted case exactly).
- **DURATION** — per the stamping rules above: `-` if `startedAt` is unset (never started, including `skip`); a live, growing `state.time − startedAt` if the stage is `waiting-approval` (still in flight — matches real CI dashboards showing an incrementing timer for an in-progress job); the frozen `duration` for any terminal status (`success`/`failed`/`cancelled`).

Duration values render through a small `formatDuration(seconds)` helper (`"30s"`, `"1m"`, `"1m 30s"` — ticks are always a multiple of 30s, so seconds-remainder is always `0` or `30`, keeping the format simple without needing sub-minute precision handling).

## Explicitly out of scope

- **`pipeline logs <stage>`'s output is unchanged.** A raw log-line dump *is* the realistic format for `logs` (real `kubectl logs`/CI log viewers are exactly "the raw stream," no columns) — this is not a "generic dump" needing a fidelity pass, unlike `status`'s table.
- **`pipeline artifacts`'s output is unchanged.** A flat list of artifact names is already the correct minimal format for what it represents; adding columns (e.g. "produced by which stage") would be new information architecture, not a fidelity fix to something already dishonest or unclear.
- **No live/streaming execution model.** Stages still resolve fully synchronously within a single `advance()` call, per stage's dependency-readiness — this spec adds a clock and honest timestamps, it does not make anything take multiple ticks that didn't already require multiple commands (a cache hit is still instant; a stage that succeeds on the first `trigger` is still instant). See the sibling spec's finding on `StageStatus`'s unreachable `'running'` value — left untouched, same reasoning.
- **30 seconds is a flat constant**, not configurable per verb or per stage — a `cancel` and a `retry` cost the same simulated 30s, matching oh-my-kube's own explicit "revisit only if a future level design genuinely needs finer-grained timing, not speculatively now."
- **No new columns beyond the seven listed.** `requiresArtifacts` (the *input* side, as opposed to `producesArtifact`, the *output* side already shown) was considered and dropped: it's derivable from reading which upstream stage's `ARTIFACT` column matches, and an eighth column would push an already-wide row past what's comfortably legible in a fixed-width terminal at typical widths for a handful of short stage names.

## Risk check

Verified against the real `ObjectiveCheck` union (`src/lib/game/objectives.ts:5-9`) and every one of the 17 shipped level JSON files: no check type reads `PipelineState.time`, `Stage.startedAt`, `Stage.duration`, or any `pipeline status` output text — `stageStatus`/`pipelineSucceeded` read `Stage.status`, `commandRan` reads the ran-command log, `artifactExists` reads `PipelineState.artifacts`. `maxCommands` budgets are unaffected (this spec adds no command a level's hints issue, and doesn't change how many commands any scripted solution needs). Confirmed safe to implement without touching any level JSON, and re-confirmed empirically via `src/levels/index.test.ts`'s full 17-level solvability harness after implementation, not assumed from this review alone.
