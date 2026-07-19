# oh-my-helm: Wave 2b-i — Engine Bug Fix and Real Simulated Time

## Context

Wave 2a (advanced tier: `--set` value overrides, chart repositories, chart dependencies, namespaces, lifecycle hooks — 8→18 levels) shipped and was audited. That audit's own onboarding-overlay cleanup aside, no dedicated fidelity/realism pass had ever been done over the full engine, mirroring the arc `oh-my-kube` went through after its own Wave 2a (see `oh-my-kube`'s `docs/superpowers/specs/2026-07-17-oh-my-kube-wave2b-*-design.md` for the reference shape of this kind of pass).

A fresh, full read of every engine file (`src/lib/engine/releases.ts`, `src/lib/engine/parser.ts`, `src/lib/engine/simulator.ts`, `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`, `src/lib/game/levelValidation.ts`, `src/lib/game/scoring.ts`, `src/lib/gamification/achievements.ts`, `src/lib/stores/*.ts`) plus all 18 shipped level JSON files found the gap splits into two independent fronts:

- **2b-i (this doc)** — one real bug (a validation error message that disagrees with its own validation set), and the foundational data-model + clock change needed to make release/revision "how long ago" displays real instead of nonexistent.
- **2b-ii (follow-up)** — real per-command `helm list`/`helm history`/`helm repo list` column and header fidelity, built on top of 2b-i's new `UPDATED` value.

Unlike `oh-my-kube`'s Wave 2b-i (which found five separate mechanical bugs: a NaN-accepting flag, a phantom resource type, inconsistent NotFound suffixes, missing AlreadyExists guards, and unwired `-o yaml`/`-o json`), this engine's much smaller surface area (nine verbs, five `ObjectiveCheck` types, nine handler functions in `simulator.ts`) yielded only one verified bug of that class. The rest of this doc's scope is the time/clock front, which — exactly as flagged in the task brief — has an obvious, strong fit here: `helm list`/`helm history` are Helm's canonical "show me revision timing" commands, and today they show no time-like value at all, not even a hardcoded placeholder.

### Bug found: category validation error message omits a valid category

`src/lib/game/levelValidation.ts:116-118`:
```ts
if (typeof data.category !== 'string' || !VALID_CATEGORIES.has(data.category)) {
  fail(id, 'category', `must be one of basics|challenges (got ${JSON.stringify(data.category)})`)
}
```
`VALID_CATEGORIES` (line 3) is `new Set(['basics', 'challenges', 'advanced'])` — three values, including `'advanced'`, which is a real, shipped category (10 of the 18 levels use it, see `src/levels/index.ts`). The thrown message only lists two of the three values it actually accepts. This is the same class of bug `oh-my-kube`'s audit flagged as "internally-inconsistent messages between related code paths": the validation set and its own error message disagree about what's valid. A level author who typos `category` would get a misleading error telling them `advanced` isn't allowed, when it is.

**Fix:** update the message to `must be one of basics|challenges|advanced`.

### Audit checks that did NOT find a bug (ruled out, not skipped)

- **Phantom/unreachable states**: `RevisionStatus` (`'deployed' | 'superseded'`) and `ReleaseStatus` (`'deployed' | 'uninstalled'`) — both members of both unions are produced and consumed somewhere in `simulator.ts`. No unreachable variant exists (unlike `oh-my-kube`'s phantom `replicasets` resource type).
- **Silent validation gaps on numeric input**: the only user-supplied "numeric" value is `helm rollback <name> <revision>`; `parser.ts:72` already guards it with `Number.isInteger(parsed) ? parsed : undefined`, and `handleRollback` (`simulator.ts:190`) already rejects a `revision === undefined` cleanly. There is no `--replicas`-style flag in this domain that stores an unguarded `NaN` into state (unlike `oh-my-kube`'s `handleCreateDeployment` bug).
- **AlreadyExists guard coverage**: `handleInstall`, `handleRepoAdd` both guard duplicates. `handleUpgrade`/`handleUninstall`/`handleRollback` correctly require an *existing, deployed* release rather than guarding against duplicates (they're update/teardown operations, not creation operations — no missing guard class applies here the way it did for `oh-my-kube`'s ConfigMap/Secret/`expose`/`autoscale` paths).
- **NotFound message consistency across related code paths**: `requireRepoIfQualified` (`simulator.ts:30`) and `handleRepoRemove` (`simulator.ts:79`) use different phrasing for "repo not found" (`repository "X" not found. Run "helm repo add X <url>" first.` vs. `no repo named "X" found.`), but these are two different *situations* (a chart install blocked by a missing repo vs. removing a repo that was never added) reported from two different commands — not the same operation disagreeing with itself the way `oh-my-kube`'s `jobs` vs `jobs.batch` bug was. No fix scoped.
- **`chartHooks`/`chartDependencies` key consistency**: both are keyed by the exact `cmd.chart` string the player typed (verified against `advanced-10.json`'s `"bitnami/wordpress"` key matching the install command's `bitnami/wordpress` argument) — no mismatch between how a chart is referenced at install time vs. how its hooks/dependencies are looked up.

## Scope

### 1. Fix the category message bug (above)

### 2. Data model: a real, tickable clock and a real per-revision timestamp

`HelmState` (`src/lib/engine/releases.ts`) gains an optional `time?: number` field — the count of simulated ticks elapsed, starting at (and defaulting to, via a `currentTime()` helper) `0`. It is optional rather than required because every level JSON's `initialState` is a hand-authored literal object (validated at runtime by `assertValidLevel`, not constructed through `createHelmState()`), and none of the 18 shipped levels' `initialState` includes a `time` key — making it required would force touching every level JSON file, which is out of scope (see Risk check). `createHelmState()` itself is updated to set `time: 0` explicitly, matching the "started at zero" semantics used everywhere `state.time` is read.

`Revision` gains an optional `deployedAt?: number` — the value of `state.time` at the moment that revision became the current one. Same optionality reasoning: existing level JSON revisions (e.g. `basics-03.json`'s two pre-existing revisions) predate this field and have none. Any revision missing it is treated as `deployedAt: 0` wherever elapsed time is computed — meaning a level's pre-authored "this already happened before you started" revisions correctly read as maximally aged once the clock starts ticking, exactly the semantic a hand-authored backstory revision should have.

### 3. `state.time` actually advances — once per mutating verb, gated exactly as specified

A single `MUTATING_VERBS` set — `install`, `upgrade`, `rollback`, `uninstall` — gates one increment point at the very top of `applyCommand` (`src/lib/engine/simulator.ts`), before verb dispatch: if `cmd.verb` is in that set, `state.time` (read via `currentTime()`) advances by a fixed `TICK_SECONDS` before the rest of the function runs. Every handler that stamps `deployedAt: state.time` on a newly created revision automatically gets the post-tick value — no per-handler timing logic needed, exactly one increment site.

`list`, `history`, `repoList`, `repoAdd`, `repoRemove` do **not** tick. `list`/`history` are read-only by definition. `repoAdd`/`repoRemove` do mutate `HelmState.repositories`, but that's local Helm-client repository configuration, not a cluster-visible release mutation — the same distinction `oh-my-kube`'s 2b-ii spec draws excluding its `config` verb ("a client-side kubeconfig change... not a server-side mutation"). Adding or removing a repo reference doesn't deploy, change, or remove anything a player would see aging.

`TICK_SECONDS = 60` (one simulated minute per mutating command). Chosen over a smaller value (e.g. `oh-my-kube`'s 30s) because every shipped level's scripted solution (`src/levels/index.test.ts`'s `SOLUTIONS` map) runs only 1-3 mutating commands total — at 30s that's `30s`-`1m30s` by a level's end, barely past the "always empty" gap it's meant to fix; at 60s a level visibly progresses through whole-minute values (`1m`, `2m`, `3m`), reading as genuine elapsed time without needing sub-minute compound formatting (`1m30s`) for a domain where nothing currently needs finer resolution.

Ticking happens purely based on `cmd.verb`, before the handler's own validation runs — so even a *rejected* `helm install` on an already-deployed release still advances the clock (matching the intuition that attempting something takes real time regardless of outcome, and matching `oh-my-kube`'s 2b-ii's literal "before the rest of the function runs" placement). This has no gameplay-visible effect since no `ObjectiveCheck` reads `time` (see Risk check).

### 4. A real elapsed-value formatter

A `formatElapsed(seconds: number): string` helper (new `src/lib/engine/time.ts`) renders `0s` at zero, `Ns` under a minute, `Nm` under an hour, `Nh` beyond that. This intentionally renders a **relative elapsed value** (`2m`, `5m`) rather than real Helm CLI's literal `UPDATED` convention of an absolute calendar timestamp with timezone (e.g. `2024-05-01 12:34:56.789012 -0700 MST`) — because the engine has no wall-clock epoch to anchor an absolute date against, and fabricating one (an arbitrary fake "session start calendar date") would be pure invention with no teaching value, whereas a relative value built directly from the real, ticking `state.time` is honest about exactly what the engine models. This mirrors `kubectl`'s `AGE` convention more than literal Helm's `UPDATED` convention — a deliberate, documented deviation, not a hidden inconsistency. 2b-ii's column is still labeled `UPDATED` (matching real Helm's header), just populated with this relative rendering.

## Explicitly out of scope

- Real per-command column/header fidelity for `helm list`/`helm history`/`helm repo list` (missing `NAME`/`NAMESPACE`/`REVISION`/`UPDATED`/`STATUS`/`CHART`/`APP VERSION`-style headers entirely today) — Wave 2b-ii, which consumes this spec's `deployedAt`/`formatElapsed` machinery.
- A `Revision.description` field (Helm's real `helm history` `DESCRIPTION` column, e.g. `Install complete`/`Upgrade complete`/`Rollback to 1`) — purely an output-formatting concern, scoped to 2b-ii alongside the columns that display it.
- Adding a `helm status` verb — real Helm has one; this engine never implemented it in Wave 1 or Wave 2a, and adding it now would be a new mechanic/verb, which this pass explicitly excludes.
- Any other bug class from `oh-my-kube`'s 2b-i list (NaN guards, phantom resources, AlreadyExists guards, `-o yaml`/`-o json`) — audited above and confirmed not applicable to this codebase's much smaller domain.
- Sub-minute compound formatting (`1m30s`) — not needed at `TICK_SECONDS = 60`; revisit only if a future change introduces sub-minute granularity.

## Risk check

No `ObjectiveCheck` variant (`src/lib/game/objectives.ts:5-10`: `releaseStatus`, `releaseRevision`, `commandRan`, `releaseValue`, `hookRan`) reads `time`, `deployedAt`, or any command *output* string. Every check keys off `release.status`, a specific revision's `.number`/`.values[key]`, `hooksRun`, or which verbs were run — confirmed by reading `src/lib/game/levelManager.ts`'s `checkObjective` switch in full, and cross-checked against every objective in all 18 level JSON files (`src/levels/basics-*.json`, `src/levels/challenges/*.json`, `src/levels/advanced/*.json` — read in full during this audit). `maxCommands` budgets are unaffected: this spec adds zero new commands to any scripted solution in `src/levels/index.test.ts`. `HelmState.time`/`Revision.deployedAt` being optional means no level JSON file needs to change at all — confirmed by design (see Scope §2). Safe to implement without touching any level JSON.
