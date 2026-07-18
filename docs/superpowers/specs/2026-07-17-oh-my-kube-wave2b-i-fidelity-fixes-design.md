# oh-my-kube: Wave 2b-i — Engine Bug Fixes and Cheap Fidelity Wins

## Context

Wave 2a (advanced tier: Jobs, CronJobs, DaemonSets, StatefulSets, resource limits, probes, HPA, RBAC, NetworkPolicy — 40 levels total) shipped and was audited. That audit's own "explicitly out of scope" section named **Wave 2b**: "a fidelity/realism pass over the entire engine... engine realism/fidelity hardening (flags, output formatting, edge-case error messages)."

A dedicated fidelity audit of the full engine (`resources.ts`, `parser.ts`, `simulator.ts`, all per-resource-domain handler modules, `formatter.ts`, `genericResource.ts`, `stateHelpers.ts`) found the gap is bigger than one spec should cover, and splits into three independent fronts of very different size and risk:

- **2b-i (this doc)** — real bugs and cheap wins: mechanical fixes and wiring up machinery that already exists but isn't connected. Zero risk to the 40 shipped levels.
- **2b-ii (future)** — make `ClusterState.time` actually advance (one tick per command), so `AGE` stops always rendering `0s`. Jobs stay instant-complete (no redesign of Job lifecycle, no risk to `advanced-01`/`advanced-10`).
- **2b-iii (future)** — real per-kind `get` table columns and `describe` output (real kubectl vocabulary, not raw camelCase field dumps) for the 8 Wave 2a resource kinds (jobs, cronjobs, daemonsets, statefulsets, hpas, roles, rolebindings, networkpolicies). Biggest and lowest-relative-value front; deferred.

Explicitly deferred out of 2b-i (bigger than "cheap," each touches every `get` handler or introduces new output formats): `-A`/`--all-namespaces`, `-l`/`--selector` filtering, `kubectl get all`, and `-o yaml`/`-o json` for any resource kind beyond Pod (whose serializer already exists).

## Scope: five independent fixes

### 1. `handleCreateDeployment` accepts a non-numeric `--replicas` silently

`src/lib/engine/simulator.ts:277`, `handleCreateDeployment`, currently does:
```ts
const replicas = parseInt(cmd.flags['replicas'] ?? '1', 10)
```
with no validation. `kubectl create deployment foo --image=x --replicas=abc` succeeds ("deployment.apps/foo created"), stores `replicas: NaN`, and `reconcilePods` then creates **zero pods** (every `NaN` comparison is `false`), so `kubectl get deployment foo` renders `READY 0/NaN`.

**Fix:** add the same guard `handleScale` (`src/lib/engine/deploymentVerbs.ts`) already uses — reject with `error: --replicas must be a non-negative integer` (matching `handleScale`'s existing wording style) when `isNaN(replicas) || replicas < 0`.

### 2. `replicasets` is a phantom resource type

The engine fully models `ReplicaSet` (created/updated as a side effect of every Deployment create/scale, per `updateNamespace` calls in `handleCreateDeployment`/`handleScale`), and `stateHelpers.ts`'s `RESOURCE_ALIASES` already maps `rs`/`replicaset`/`replicasets` → `replicasets`. But `get`, `describe`, and `delete` never route there — `kubectl get rs` always reports "No resources found in ... namespace." even when ReplicaSets clearly exist, because `'replicasets'` was never added to the generic-dispatch resource set (`src/lib/engine/simulator.ts:74`, currently named `ADVANCED_GENERIC_RESOURCES`).

**Fix:** add `'replicasets'` to that set. Since `get`/`delete`/`describe` in `applyCommand`/`handleDescribe` (`simulator.ts:712, 820, 843`) all gate on membership in this one Set, this single addition wires all three verbs at once — no new handler code needed, reusing `handleGenericGet`/`handleGenericDelete`/`formatDescribeGeneric` from `genericResource.ts`/`formatter.ts` exactly as the 8 Wave 2a kinds already do. Rename the Set to something that no longer implies "only the newest 8" (e.g. `GENERIC_DISPATCH_RESOURCES`) since it now also covers a resource from the original Wave 1 catalog.

This intentionally does NOT give ReplicaSets real kubectl-style `get` columns (DESIRED/CURRENT/READY) or bespoke `describe` output — that level of fidelity, if ever wanted, belongs in 2b-iii alongside the same treatment for the 8 Wave 2a kinds. This fix only unbreaks the "completely inaccessible" bug.

### 3. NotFound messages for the 8 Wave 2a kinds lack the real Kubernetes API-group suffix

`genericResource.ts`'s `handleGenericGet`/`handleGenericDelete` (and `simulator.ts`'s generic `describe` branch) render NotFound as `` `${collectionKey} "${name}" not found` `` using the bare internal state key: `jobs`, `hpas`, `roles`, etc. Real kubectl always includes the API group suffix: `jobs.batch`, `cronjobs.batch`, `daemonsets.apps`, `statefulsets.apps`, `horizontalpodautoscalers.autoscaling`, `roles.rbac.authorization.k8s.io`, `rolebindings.rbac.authorization.k8s.io`, `networkpolicies.networking.k8s.io`. This is a genuine internal inconsistency, not just "less realistic": `jobs.ts`'s own `handleCreateJob` AlreadyExists error already correctly says `jobs.batch`, so `create job` and `get job`/`delete job` on the exact same resource currently disagree with each other. `hpas` also isn't even the resource's real plural (`horizontalpodautoscalers`), so a bare pluralization fallback wouldn't be enough on its own.

**Fix:** a lookup table (e.g. `API_GROUP_SUFFIX: Record<string, string>`, colocated with the generic-dispatch resource set) mapping every entry in that set — including `replicasets` (→ `replicasets.apps`) from fix #2 — to its real suffixed name. `handleGenericGet`/`handleGenericDelete`/the generic `describe` branch use `API_GROUP_SUFFIX[collectionKey] ?? collectionKey` in place of the bare key.

### 4. Missing "already exists" checks: ConfigMap, Secret, Service (`expose`), HPA (`autoscale`)

Deployments, namespaces, ingresses, and jobs/cronjobs all reject a duplicate `create` with an `AlreadyExists` error. Four sibling paths don't:
- `handleCreateConfigMap` (`simulator.ts:498`)
- `handleCreateSecret` (`simulator.ts:581`)
- `handleExpose` (`deploymentVerbs.ts`) — repeat `kubectl expose deployment X` silently overwrites the Service
- `handleAutoscale` (`autoscaling.ts`) — repeat `kubectl autoscale deployment X` silently overwrites the HPA

**Fix:** add the same `if (state.namespaces[ns].<collection>[name]) return { ...AlreadyExists... }` guard already used by `handleCreateDeployment`/`handleCreateIngress`/`jobs.ts`, matching each one's existing message style (`configmaps "NAME" already exists`, `services "NAME" already exists`, etc.).

**Risk check required during implementation:** before landing these four guards, run `levelSolvability.test.ts` (all 40 levels) to confirm no shipped level's hints rely on calling one of these four commands twice against the same name expecting silent overwrite rather than an error. The audit found no such dependency by inspection, but this must be re-verified empirically against the real level content, not assumed.

### 5. `-o yaml` / `-o json` are fully built but never wired for `get pod`

`formatter.ts` already has `formatPodAsYaml`/`formatPodAsJson`, both unit-tested directly in `formatter.test.ts`. `parser.ts` already parses `-o yaml`/`-o json` into `cmd.flags['o']` (proven by existing `parser.test.ts` cases). No `get` handler ever reads `cmd.flags['o']`, so `kubectl get pod nginx -o yaml` silently prints the normal table instead.

**Fix:** in the pod `get` handler (`handleGetPods`, `simulator.ts`), when a single pod is named (`kubectl get pod NAME -o yaml|json`) and `cmd.flags['o']` is `'yaml'` or `'json'`, return the corresponding serializer's output instead of the table. Scope this to the single-named-pod case only (matching real kubectl's per-object serialization) — do not attempt list-form `-o yaml` (a real `List` wrapper object), and do not extend this to any other resource kind in this fix (no other kind has a serializer yet; building 14 more is 2b-iii/future scope, not this).

## Testing

Each fix gets a RED→GREEN test in whichever existing test file already covers that area (`simulator.test.ts` for `handleCreateDeployment`'s NaN guard and the ConfigMap/Secret AlreadyExists guards; `simulatorAdvanced.test.ts` for the `replicasets` generic-dispatch wiring, the NotFound suffix table across all 9 affected kinds, the `expose`/`autoscale` AlreadyExists guards, and `-o yaml`/`-o json` on `get pod`) — same one-area-at-a-time TDD pattern used throughout Wave 2a. No new test files needed; this spec's fixes are additive to existing coverage areas, not a new domain.

## Explicitly out of scope (deferred, not forgotten)

- `-A`/`--all-namespaces`, `-l`/`--selector`, `kubectl get all` — each touches every per-kind `get` handler uniformly or needs a dispatch-level wrapper; meaningfully bigger than this spec's other items. Candidate for its own follow-up increment.
- `ClusterState.time` never advancing (`AGE` always `0s`) — Wave 2b-ii.
- Per-kind `get` columns and bespoke `describe` formatting for the 8 Wave 2a resource kinds (and now `replicasets`, per fix #2's explicit non-goal) — Wave 2b-iii.
- `-o yaml`/`-o json` for any resource kind besides Pod — no existing serializer to wire; building new ones is formatting work, not a "cheap win."
- DNS-1123 resource name validation, `--dry-run`, `--force`/`--grace-period` on delete — lower reachability/value per the audit, not scoped into any current phase.
