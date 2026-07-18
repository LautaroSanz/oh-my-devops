# oh-my-kube: Wave 2b-iii — Real `get`/`describe` Output for the 9 Generic-Dispatch Resource Kinds

## Context

Last of the three Wave 2b fronts. **2b-i** (bugs + cheap wins) and **2b-ii** (real `AGE`) land first — this spec assumes both are already implemented (every resource kind has a real `createdAt`, `ClusterState.time` really advances). This is the biggest and, per the original fidelity audit, lowest-relative-teaching-value front: it replaces the generic `NAME`/`AGE`-only `get` table and the raw-camelCase-field-dump `describe` (`genericResource.ts`'s `handleGenericGet`/`formatDescribeGeneric`, built in Wave 2a specifically as a placeholder pending this pass) with real, per-kind kubectl output for all 9 kinds that currently share that generic path: `jobs`, `cronjobs`, `daemonsets`, `statefulsets`, `hpas`, `roles`, `rolebindings`, `networkpolicies`, `replicasets`.

`delete` stays on the generic path for all 9 — real kubectl's `delete` output (`"NAME" deleted`) needs no per-kind formatting, so `handleGenericDelete` is untouched by this spec.

## Scope: per-kind `get` columns and `describe` format

For each kind below: the real kubectl `get` column set, and how each column's value is produced. Where this engine's existing, already-decided simplifications (no multi-node topology, no live HPA metrics, no real CronJob scheduling, Jobs complete instantly, StatefulSets have no linked Pods) make a real value impossible to compute honestly, the column still exists (for real kubectl-shaped output) but renders a constant — documented per-kind below, not invented ad hoc.

- **Jobs** — `NAME COMPLETIONS DURATION AGE`. `COMPLETIONS` = `${completions}/${completions}` when `status: 'Complete'`, else `0/1`. `DURATION` = always `0s` (this engine doesn't measure job runtime — Jobs complete instantly by design, so there is no real duration to report; showing anything else would be inventing data).
- **CronJobs** — `NAME SCHEDULE SUSPEND ACTIVE LAST SCHEDULE AGE`. `SCHEDULE` = the stored schedule string (real). `SUSPEND` = always `False` (no suspend flag exists on this engine's CronJob). `ACTIVE` = always `0`, `LAST SCHEDULE` = always `<none>` (no simulated spawning — an explicit, preexisting Wave 2a decision, unchanged).
- **DaemonSets** — `NAME DESIRED CURRENT READY UP-TO-DATE AVAILABLE NODE SELECTOR AGE`. All five count columns = always `1` (no multi-node topology modeled — a DaemonSet here is a single conceptual object, not one-pod-per-node). `NODE SELECTOR` = always `<none>` (node-level targeting isn't modeled at all).
- **StatefulSets** — `NAME READY AGE`. `READY` = always `${replicas}/${replicas}` (this engine's StatefulSets, unlike Deployments, have no linked Pod objects to count real readiness from — assuming full readiness matches the "things succeed" determinism pattern used elsewhere, e.g. Jobs completing instantly).
- **HorizontalPodAutoscaler** — `NAME REFERENCE TARGETS MINPODS MAXPODS REPLICAS AGE`. `REFERENCE` = `Deployment/${targetName}` (real). `TARGETS` = `<unknown>/${targetCPUPercent}%` — this is not a fallback/placeholder, it's *authentically* what real kubectl shows when the metrics pipeline isn't reporting current usage, which is exactly this engine's situation (no live metrics simulated). `MINPODS`/`MAXPODS` = stored fields (real). `REPLICAS` = the target Deployment's current `replicas` (real, cross-referenced from `state.namespaces[ns].deployments[targetName]`).
- **Roles** / **RoleBindings** — `NAME` + `CREATED AT` (real kubectl labels the timestamp column "CREATED AT" for RBAC resources specifically, not "AGE" — a genuine, verifiable kubectl quirk worth matching exactly). RoleBindings add `ROLE` = `Role/${roleName}` (real).
- **NetworkPolicies** — `NAME POD-SELECTOR AGE`. `POD-SELECTOR` = the stored selector rendered as `key=value` pairs joined by `,`, or `<none>` if empty (real).
- **ReplicaSets** — `NAME DESIRED CURRENT READY AGE`, all real: unlike StatefulSets, ReplicaSets in this engine DO have linked Pods (created via the owning Deployment's reconciliation, filterable by `labels['app'] === name`, the same technique `handleGetDeployments` already uses for its own READY column). `DESIRED` = `replicas`, `CURRENT`/`READY` = actual matching-pod counts.

`describe` for all 9 kinds gets real field names and kubectl-shaped structure (matching the style of the existing bespoke `formatDescribePod`/`formatDescribeDeployment`/etc.) instead of `formatDescribeGeneric`'s raw `key:  JSON.stringify(value)` dump — e.g. `describe hpa` shows `Reference:`, `Min replicas:`, `Max replicas:`, `Target CPU utilization:` rather than `targetCPUPercent:  75`.

## Architecture

Each of the 9 kinds "graduates" from the generic path to a bespoke `get`/`describe` handler pair, following the exact precedent every original Wave 1 kind (`pods`, `deployments`, `services`, `configmaps`, `secrets`, `ingresses`) already uses: a `handleGetX`/`formatDescribeX` pair per kind, replacing the `if (GENERIC_DISPATCH_RESOURCES.has(resource))` branches in `applyCommand`'s `get` case and `handleDescribe`'s `default` branch with explicit per-kind `if` branches (matching the existing style exactly). `delete` keeps routing through `handleGenericDelete` for all 9 — no change there. `genericResource.ts`'s `handleGenericGet` and `formatter.ts`'s `formatDescribeGeneric` become dead code once all 9 kinds graduate and can be deleted (nothing else calls them at that point) — confirm this via grep before deleting, don't assume.

Where a per-kind `get` handler needs to cross-reference another collection (HPA→Deployment, ReplicaSet→Pod), read directly from `state.namespaces[ns]` the same way `handleGetDeployments` already does for its own Pod cross-reference — no new abstraction needed, this is an established pattern.

## Explicitly out of scope

- No change to any of the underlying simplifications this spec's constant-valued columns are honestly reporting (no live HPA metrics, no CronJob scheduling, no multi-node topology, no StatefulSet pod linkage, no Job duration tracking). This spec is output-format fidelity only — if a future spec wants to actually simulate any of these, that's a new, separate design decision, not a silent side effect of this one.
- `-A`/`-l`/`get all` (still deferred from Wave 2b-i, unrelated front).
- `-o yaml`/`-o json` for these 9 kinds (Wave 2b-i wired it for Pod only; extending serializers to more kinds is a separate, not-yet-scoped increment).

## Risk check

Same as 2b-i/2b-ii: no `ObjectiveCheck` reads `get`/`describe` *output text* for any of these 9 kinds — every check keys off structured state (status, counts, config fields, RBAC/NetworkPolicy resolution). Confirmed safe to implement without touching any level JSON. The one thing to re-verify empirically once implemented (not assumed): `levelSolvability.test.ts`'s hint-replay harness runs every level's hinted commands through the real engine — since none of the 40 levels' hints currently pipe `get`/`describe` output into an objective check (objectives read final `ClusterState`, not command output strings), this should be unaffected, but running the full level-solvability suite after implementation is the actual verification, not this paragraph.

## Implementation note (not part of this spec's approval — for whoever writes the plan)

This is a big, repetitive front: 9 kinds × (get columns + describe format), each following the same shape as the existing bespoke Wave 1 handlers. When planning, group tasks by kind-affinity as Wave 2a's plan did (e.g. Jobs+CronJobs together, DaemonSets+StatefulSets together, Roles+RoleBindings+NetworkPolicies together, HPA and ReplicaSets each alone since they have real cross-referenced data the others don't), not one task per kind (9 tasks would be excessive ceremony for what's largely the same pattern repeated) and not one giant task (too large to review as a unit). Defer writing that plan until 2b-i and 2b-ii are both merged, so it's grounded in the actual post-2b-ii code rather than a snapshot that may have shifted.
