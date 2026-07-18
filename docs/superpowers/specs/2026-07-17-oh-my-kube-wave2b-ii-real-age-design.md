# oh-my-kube: Wave 2b-ii — Real Simulated Time (`AGE` stops being always `0s`)

## Context

Wave 2b splits into three fronts (per the Wave 2b-i spec's own context section): **2b-i** (engine bugs and cheap wins, in progress as of this doc), **2b-ii** (this doc), and **2b-iii** (real per-kind `get`/`describe` output fidelity for the 8 Wave 2a resource kinds, deferred).

`ClusterState.time` (`resources.ts`) starts at `0` and is never incremented anywhere in the engine, so every resource's `AGE` column and Pod's `describe` output (`Age:` line) always render `0s`. Root-cause investigation found the gap is bigger than "make time tick": **only `Pod` has a `createdAt` field at all.** Every other resource interface — Deployment, Service, ConfigMap, Secret, Ingress, ReplicaSet, Job, CronJob, DaemonSet, StatefulSet, HorizontalPodAutoscaler, Role, RoleBinding, NetworkPolicy (14 types) — has no creation-timestamp field to compute an age from in the first place.

## Scope

### 1. Data model: add `createdAt: number` to all 14 resource interfaces that lack it

Same field, same meaning as `Pod.createdAt` already has: the value of `ClusterState.time` at the moment the object was created. Every `create`/`apply` handler that constructs one of these objects sets it. Every `apply` handler that can also *update* an existing object (the `existing ? 'configured' : 'created'` pattern already used by `applyPod`/`applyDeployment`/etc.) must preserve the original `createdAt` on update, not reset it — following the exact pattern `applyPod` already uses for `restarts`/`createdAt` (`existing?.createdAt ?? state.time`).

### 2. `ClusterState.time` actually advances — once per mutating command

A single `MUTATING_VERBS` set (`run`, `apply`, `create`, `delete`, `scale`, `expose`, `autoscale`, `set`) gates a single increment point at the very top of `applyCommand`, before any verb-specific dispatch: if `cmd.verb` is in that set, `state.time` advances by **30 seconds** before the rest of the function runs. Every downstream handler that stamps `createdAt: state.time` on a new object therefore automatically gets the post-tick value with no per-handler timing logic needed — the tick is applied exactly once, in exactly one place.

Verbs that do **not** tick: `get`, `describe`, `logs`, `auth` (read-only — checking status shouldn't itself age anything), and `config` (a client-side kubeconfig change in real kubectl, not a server-side mutation). This matches how real time behaves conceptually — the clock advances when something actually happens to the cluster, not when a player is merely looking at it.

30 seconds per mutating command is a deliberate, somewhat-large choice, not a realistic round-trip latency: shipped levels run 2-6 commands total, and a more "realistic" 1-5s tick would leave `AGE` rendering single-digit seconds throughout an entire level — barely distinguishable from the `0s` bug it's meant to fix. 30s/command means a 3-4 action level visibly shows `1m`–`2m` by the end, which reads as genuine elapsed time.

### 3. `AGE` columns render the real value

Every `get` table that already has an `AGE` column — the bespoke ones (pods, deployments, services, configmaps, secrets, ingresses) and the generic-dispatch one (`genericResource.ts`'s `handleGenericGet`, covering jobs/cronjobs/daemonsets/statefulsets/hpas/roles/rolebindings/networkpolicies/replicasets) — computes `formatAge(state.time - item.createdAt)` instead of a hardcoded `'0s'`.

## Explicitly out of scope

- **Pod's existing `describe` age line stays as-is** (it already works, uses this exact mechanism already). No OTHER resource kind's `describe` output gains a new age line as part of this spec — bespoke `describe` formatting for the 8 Wave 2a kinds (and now `replicasets`, wired generically in 2b-i) is 2b-iii's job; adding one field to today's generic `formatDescribeGeneric` dump piecemeal isn't worth a special case ahead of that pass.
- **No change to Job/CronJob/HPA time semantics.** Jobs still complete instantly on creation; CronJobs still store schedule config only (no simulated spawning); HPAs still store target config only (no live metrics). This spec only makes the *clock* real and *timestamps* exist — it does not change what any resource kind *does* over time, preserving every determinism decision from the Wave 2a spec and the level-solvability guarantees for `advanced-01`/`advanced-10` (both check Job completion, and completion is still immediate).
- **No per-kind `get` column changes** (e.g. adding real DESIRED/CURRENT/READY columns to DaemonSets) — that's 2b-iii. This spec only changes what value already-existing `AGE` columns display.
- **30s is a flat constant, not configurable or varied per verb.** A `create` and a `scale` cost the same simulated 30s. Revisit only if a future level design genuinely needs finer-grained timing, not speculatively now.

## Risk check

No `ObjectiveCheck` type (per `objectives.ts`) reads `AGE`, `createdAt`, or `ClusterState.time` — all 40 shipped levels' objectives key off resource existence, field values (status, replicas, labels, etc.), or RBAC/NetworkPolicy resolution, none of which this spec touches. `maxCommands` budgets are unaffected since this spec doesn't add or remove any command a level's hints issue. Confirmed safe to implement without touching any level JSON.
