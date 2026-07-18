# oh-my-kube: Wave 2a — Advanced Tier Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a new `advanced` category of 10 levels to `oh-my-kube`, teaching Jobs, CronJobs, DaemonSets, StatefulSets, resource requests/limits, probes, HPA, RBAC, and NetworkPolicy — deepening K8s content per the approved Wave 2a spec.

**Architecture:** Extend the existing deterministic, synchronous simulator (`ClusterState` → `applyCommand` → `ClusterState`) with 8 new resource kinds. Follow the codebase's established per-resource-domain file split (see `ingress.ts`/`applyManifests.ts` precedent): new resource kinds get their own small handler modules, wired into `simulator.ts`'s central dispatcher. Where the spec's own language says "reuse the existing generic per-resource dispatch," a shared generic get/delete/describe path is introduced (`genericResource.ts`) instead of 8 near-identical bespoke handlers — Wave 2b (not this plan) owns kubectl-output fidelity, so generic output is correct scope here.

**Tech Stack:** TypeScript, Vitest, `js-yaml` (already a dependency, used by `apply -f`), pnpm.

## Global Constraints

- No semicolons, single quotes, 2-space indent — matches 100% of existing `src/lib/engine/*.ts` (verified: zero trailing semicolons in the codebase today).
- Determinism: no `Date.now()`/`Math.random()` in engine code. Jobs complete instantly; HPA/CronJob store configuration only, no simulated time — per spec §"Determinism decisions".
- `rbacCanI` resolution: exact string match on `resource`/`verb`, no wildcard (`*`) support — per spec, explicitly deferred.
- Real kubectl command grammar only — no invented verbs (per spec §"Command grammar").
- `EXPECTED_LEVEL_COUNT` in `levelSolvability.test.ts` must go from `30` to `40` as part of this work (spec §"Testing").

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-kube/docs/superpowers/specs/2026-07-17-oh-my-kube-wave2a-advanced-tier-design.md`

**Two corrections made while turning the spec into tasks (flagging per plan hygiene, not silently):**
1. Spec says "Four new checks" but lists 5 (`jobStatus`, `hpaConfigured`, `rbacCanI`, `networkPolicyDefaultDeny`, `networkPolicyAllowsFrom`) — a miscount, not a design question. All 5 are implemented (Task 9).
2. Spec has no `ObjectiveCheck` for verifying advanced-05 (resource requests/limits) or advanced-06 (probes) were actually configured — the existing generic checks (`resourceExists` etc.) cannot express "does this field have this value." Two more checks are added to close this gap: `deploymentResourcesConfigured`, `deploymentProbesConfigured` (Task 9), following the exact shape convention of the existing `deploymentReplicas` check.

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-kube` first.

---

## Task 1: Data model — new resource types + empty-namespace factory

**Files:**
- Modify: `src/lib/engine/resources.ts`
- Modify: `src/lib/engine/simulator.ts:31-41` (`createEmptyNamespace`)

**Interfaces:**
- Produces: `Job`, `CronJob`, `DaemonSet`, `StatefulSet`, `HorizontalPodAutoscaler`, `Role`, `RoleBinding`, `NetworkPolicy`, `ResourceRequirements`, `ProbeSpec` (all exported from `resources.ts`) — every later task imports these.
- Produces: `NamespaceState` gains 8 new `Record<string, T>` fields: `jobs`, `cronjobs`, `daemonsets`, `statefulsets`, `hpas`, `roles`, `rolebindings`, `networkpolicies`.
- Produces: `Pod` and `Deployment` gain optional `resources?: ResourceRequirements` and `probes?: { liveness?: ProbeSpec; readiness?: ProbeSpec }`.

- [ ] **Step 1: Add the new resource interfaces to `resources.ts`**

Append at the end of `src/lib/engine/resources.ts`, before the final `NamespaceState`/`ClusterState`/`ParsedCommand`/`CommandResult` block (i.e. insert after `Ingress`'s definition, before `export interface NamespaceState`):

```ts
export interface Job {
  name: string
  namespace: string
  image: string
  command?: string[]
  status: 'Running' | 'Complete' | 'Failed'
  completions: number
  labels: Record<string, string>
}

export interface CronJob {
  name: string
  namespace: string
  image: string
  schedule: string
  command?: string[]
  labels: Record<string, string>
}

export interface DaemonSet {
  name: string
  namespace: string
  image: string
  selector: Record<string, string>
  labels: Record<string, string>
}

export interface StatefulSet {
  name: string
  namespace: string
  image: string
  replicas: number
  selector: Record<string, string>
  labels: Record<string, string>
  serviceName: string
}

export interface HorizontalPodAutoscaler {
  name: string
  namespace: string
  targetName: string
  minReplicas: number
  maxReplicas: number
  targetCPUPercent: number
}

export interface Role {
  name: string
  namespace: string
  rules: { resources: string[]; verbs: string[] }[]
}

export interface RoleBinding {
  name: string
  namespace: string
  roleName: string
  subject: string
}

export interface NetworkPolicy {
  name: string
  namespace: string
  podSelector: Record<string, string>
  policyTypes: ('Ingress' | 'Egress')[]
  allowFrom?: Record<string, string>[]
}

export interface ResourceRequirements {
  requests?: { cpu?: string; memory?: string }
  limits?: { cpu?: string; memory?: string }
}

export interface ProbeSpec {
  path?: string
  initialDelaySeconds?: number
}
```

Then modify the existing `Pod` and `Deployment` interfaces to add the two new optional fields. `Pod` becomes:

```ts
export interface Pod {
  name: string
  namespace: string
  image: string
  status: PodStatus
  labels: Record<string, string>
  restarts: number
  ready: boolean
  createdAt: number
  logs?: string[]
  resources?: ResourceRequirements
  probes?: { liveness?: ProbeSpec; readiness?: ProbeSpec }
}
```

`Deployment` becomes:

```ts
export interface Deployment {
  name: string
  namespace: string
  image: string
  replicas: number
  selector: Record<string, string>
  labels: Record<string, string>
  strategy: 'RollingUpdate' | 'Recreate'
  resources?: ResourceRequirements
  probes?: { liveness?: ProbeSpec; readiness?: ProbeSpec }
}
```

Finally, modify `NamespaceState`:

```ts
export interface NamespaceState {
  pods: Record<string, Pod>
  deployments: Record<string, Deployment>
  replicasets: Record<string, ReplicaSet>
  services: Record<string, Service>
  configmaps: Record<string, ConfigMap>
  secrets: Record<string, Secret>
  ingresses: Record<string, Ingress>
  jobs: Record<string, Job>
  cronjobs: Record<string, CronJob>
  daemonsets: Record<string, DaemonSet>
  statefulsets: Record<string, StatefulSet>
  hpas: Record<string, HorizontalPodAutoscaler>
  roles: Record<string, Role>
  rolebindings: Record<string, RoleBinding>
  networkpolicies: Record<string, NetworkPolicy>
}
```

- [ ] **Step 2: Verify this breaks the build (RED) — `createEmptyNamespace` is now incomplete**

```bash
pnpm check
```

Expected: fails with errors like `Property 'jobs' is missing in type '{ pods: ...; }' but required in type 'NamespaceState'.` pointing at `src/lib/engine/simulator.ts:31`. This confirms the new required fields are wired into the type system.

- [ ] **Step 3: Update `createEmptyNamespace` in `simulator.ts` to include the 8 new empty collections**

In `src/lib/engine/simulator.ts`, replace:

```ts
function createEmptyNamespace(): NamespaceState {
  return {
    pods: {},
    deployments: {},
    replicasets: {},
    services: {},
    configmaps: {},
    secrets: {},
    ingresses: {},
  }
}
```

with:

```ts
function createEmptyNamespace(): NamespaceState {
  return {
    pods: {},
    deployments: {},
    replicasets: {},
    services: {},
    configmaps: {},
    secrets: {},
    ingresses: {},
    jobs: {},
    cronjobs: {},
    daemonsets: {},
    statefulsets: {},
    hpas: {},
    roles: {},
    rolebindings: {},
    networkpolicies: {},
  }
}
```

- [ ] **Step 4: Verify the build is green again (GREEN)**

```bash
pnpm check
```

Expected: no errors.

```bash
pnpm exec vitest run
```

Expected: all existing tests still pass (this only added optional fields to `Pod`/`Deployment` and empty collections to a factory function — no existing behavior changed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/resources.ts src/lib/engine/simulator.ts
git commit -m "feat: add Wave 2a resource types (Job, CronJob, DaemonSet, StatefulSet, HPA, Role, RoleBinding, NetworkPolicy)"
```

---

## Task 2: Shared `resolveNs` helper + parser fix for `set resources`

**Files:**
- Modify: `src/lib/engine/stateHelpers.ts`
- Modify: `src/lib/engine/simulator.ts` (remove local `resolveNs`, import shared one)
- Modify: `src/lib/engine/parser.ts`
- Modify: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `resolveNs(state: ClusterState, flags: Record<string, string>): string`, exported from `stateHelpers.ts` — Task 7's `rbac.ts` imports this (avoids a circular import between `simulator.ts` and `rbac.ts`).
- Consumes (parser fix): existing `ParsedCommand` shape from `resources.ts`.

- [ ] **Step 1: Move `resolveNs` into `stateHelpers.ts`**

Add to `src/lib/engine/stateHelpers.ts` (after the `updateNamespace` function, needs `ClusterState` import already present):

```ts
export function resolveNs(state: ClusterState, flags: Record<string, string>): string {
  return flags['n'] ?? flags['namespace'] ?? state.currentNamespace
}
```

In `src/lib/engine/simulator.ts`, delete the local definition:

```ts
function resolveNs(state: ClusterState, flags: Record<string, string>): string {
  return flags['n'] ?? flags['namespace'] ?? state.currentNamespace
}
```

and add `resolveNs` to the existing `import { updateNamespace, reconcilePods } from './stateHelpers'` line, making it:

```ts
import { updateNamespace, reconcilePods, resolveNs } from './stateHelpers'
```

- [ ] **Step 2: Verify no behavior changed**

```bash
pnpm check && pnpm exec vitest run
```

Expected: no errors, all existing tests pass (pure relocation, same function body, same call sites).

- [ ] **Step 3: Write the failing parser test for `kubectl set resources deployment`**

Add to `src/lib/engine/parser.test.ts`, inside the existing `describe('parseCommand', ...)` block, after the last `it(...)`:

```ts
  it('parses "kubectl set resources deployment NAME", treating "resources" as a subcommand rather than the resource type', () => {
    const cmd = parseCommand(
      'kubectl set resources deployment web --requests=cpu=100m,memory=128Mi --limits=cpu=200m,memory=256Mi',
    )
    expect(cmd).toEqual({
      verb: 'set', resource: 'deployment', name: 'web',
      flags: { requests: 'cpu=100m,memory=128Mi', limits: 'cpu=200m,memory=256Mi' }, args: [],
    })
  })
```

- [ ] **Step 4: Run it to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts
```

Expected: FAIL — without the fix, `resource` parses as `'resources'` and `name` parses as `'deployment'`, with `'web'` landing in `args`.

- [ ] **Step 5: Add the `set resources` special-case to `parser.ts`**

In `src/lib/engine/parser.ts`, this mirrors the existing `create secret generic` special-case. Add immediately after that block (after the `if (verb === 'create' && ... SECRET_TYPE_KEYWORDS...) { name = args.shift() }` block, before the final `return`):

```ts
  if (verb === 'set' && resource === 'resources' && name !== undefined && args.length > 0) {
    resource = name
    name = args.shift()
  }
```

- [ ] **Step 6: Run the test again to verify it passes (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts
```

Expected: PASS, all tests in the file green.

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/stateHelpers.ts src/lib/engine/simulator.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: share resolveNs helper and parse 'kubectl set resources deployment' correctly"
```

---

## Task 3: Generic get/delete/describe dispatch for the 8 new resource kinds

**Files:**
- Create: `src/lib/engine/genericResource.ts`
- Modify: `src/lib/engine/formatter.ts` (add `formatDescribeGeneric`)
- Modify: `src/lib/engine/simulator.ts` (`RESOURCE_ALIASES`, new `ADVANCED_GENERIC_RESOURCES` set, wire into `get`/`delete`/`describe` dispatch)
- Create: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Produces: `handleGenericGet(state, ns, collectionKey: keyof NamespaceState, name?): CommandResult`, `handleGenericDelete(state, ns, collectionKey: keyof NamespaceState, name?): CommandResult` from `genericResource.ts` — consumed by `simulator.ts`'s dispatcher for all 8 new kinds.
- Produces: `formatDescribeGeneric(kind: string, item: Record<string, unknown>): string` from `formatter.ts`.
- Consumes: `Job`/`CronJob`/etc. from Task 1, `updateNamespace` from `stateHelpers.ts`, `formatGetTable` from `formatter.ts`.

- [ ] **Step 1: Write the failing tests for generic get/delete on empty collections**

Create `src/lib/engine/simulatorAdvanced.test.ts` (new file — keeps Wave 2a's growing test surface out of the already-907-line `simulator.test.ts` rather than growing it further):

```ts
import { describe, it, expect } from 'vitest'
import { createClusterState, applyCommand } from './simulator'
import { parseCommand } from './parser'

function run(state: ReturnType<typeof createClusterState>, command: string) {
  const parsed = parseCommand(command)
  if (!parsed) throw new Error(`failed to parse: ${command}`)
  return applyCommand(state, parsed)
}

describe('applyCommand — generic dispatch for advanced resource kinds', () => {
  it('returns "No resources found" for get on an empty jobs collection', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toBe('No resources found in default namespace.')
    expect(result.error).toBeFalsy()
  })

  it('returns NotFound for get on a missing named hpa', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get hpa missing-one')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('returns NotFound for delete on a missing networkpolicy', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl delete networkpolicy missing-one')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('rejects an unrecognized resource type the same way as before', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get bogus-kind')
    expect(result.error).toBe(true)
    expect(result.output).toContain("doesn't have a resource type")
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL on the `jobs`/`hpa`/`networkpolicy` cases — `normalizeResource` doesn't recognize these aliases yet, so they currently hit `error: the server doesn't have a resource type "jobs"` instead of the expected outputs.

- [ ] **Step 3: Add `formatDescribeGeneric` to `formatter.ts`**

Append to `src/lib/engine/formatter.ts`, after `formatDescribeIngress`:

```ts
/**
 * Generic kubectl describe-style dump for resource kinds that don't yet
 * have bespoke formatting (Wave 2a scope: correctness of state, not output
 * fidelity — see spec's "explicitly out of scope" section).
 */
export function formatDescribeGeneric(kind: string, item: Record<string, unknown>): string {
  const lines = Object.entries(item)
    .filter(([key]) => key !== 'name' && key !== 'namespace')
    .map(([key, value]) => `${key}:  ${typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}`)

  return [`Name:         ${String(item.name)}`, `Namespace:    ${String(item.namespace)}`, ...lines].join('\n')
}
```

- [ ] **Step 4: Create `genericResource.ts`**

```ts
import type { ClusterState, NamespaceState, CommandResult } from './resources'
import { updateNamespace } from './stateHelpers'
import { formatGetTable } from './formatter'

type NamedItem = { name: string }

// ---------------------------------------------------------------------------
// Generic get/delete for resource kinds without bespoke handlers.
// Wave 2a scope: correctness of state, not kubectl output fidelity — see
// spec's "explicitly out of scope" section. Wave 2b owns per-kind formatting.
// ---------------------------------------------------------------------------

export function handleGenericGet(
  state: ClusterState,
  ns: string,
  collectionKey: keyof NamespaceState,
  name?: string,
): CommandResult {
  const collection = state.namespaces[ns][collectionKey] as unknown as Record<string, NamedItem>

  if (name) {
    const item = collection[name]
    if (!item) {
      return { state, output: `Error from server (NotFound): ${collectionKey} "${name}" not found`, error: true }
    }
    return { state, output: formatGetTable([{ NAME: item.name, AGE: '0s' }], ['NAME', 'AGE']) }
  }

  const list = Object.values(collection)
  if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  return {
    state,
    output: formatGetTable(list.map((item) => ({ NAME: item.name, AGE: '0s' })), ['NAME', 'AGE']),
  }
}

export function handleGenericDelete(
  state: ClusterState,
  ns: string,
  collectionKey: keyof NamespaceState,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const collection = state.namespaces[ns][collectionKey] as unknown as Record<string, NamedItem>
  if (!collection[name]) {
    return { state, output: `Error from server (NotFound): ${collectionKey} "${name}" not found`, error: true }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const current = nsState[collectionKey] as unknown as Record<string, NamedItem>
    const { [name]: _removed, ...rest } = current
    return { ...nsState, [collectionKey]: rest }
  })

  return { state: newState, output: `${collectionKey} "${name}" deleted` }
}
```

- [ ] **Step 5: Wire it into `simulator.ts`**

Add the import (with the other local imports at the top):

```ts
import { handleGenericGet, handleGenericDelete } from './genericResource'
import { formatDescribeGeneric } from './formatter'
```

(fold `formatDescribeGeneric` into the existing `formatter` import line instead of a second line — the final imports block should read:)

```ts
import {
  formatGetTable,
  formatDescribePod,
  formatDescribeDeployment,
  formatDescribeService,
  formatDescribeConfigMap,
  formatDescribeSecret,
  formatDescribeIngress,
  formatDescribeGeneric,
} from './formatter'
```

Extend `RESOURCE_ALIASES` (add these entries to the existing object):

```ts
  job: 'jobs',
  jobs: 'jobs',
  cronjob: 'cronjobs',
  cronjobs: 'cronjobs',
  cj: 'cronjobs',
  daemonset: 'daemonsets',
  daemonsets: 'daemonsets',
  ds: 'daemonsets',
  statefulset: 'statefulsets',
  statefulsets: 'statefulsets',
  sts: 'statefulsets',
  hpa: 'hpas',
  hpas: 'hpas',
  horizontalpodautoscaler: 'hpas',
  horizontalpodautoscalers: 'hpas',
  role: 'roles',
  roles: 'roles',
  rolebinding: 'rolebindings',
  rolebindings: 'rolebindings',
  networkpolicy: 'networkpolicies',
  networkpolicies: 'networkpolicies',
  netpol: 'networkpolicies',
```

Add a new module-level constant right after `RESOURCE_ALIASES`:

```ts
const ADVANCED_GENERIC_RESOURCES = new Set([
  'jobs', 'cronjobs', 'daemonsets', 'statefulsets', 'hpas', 'roles', 'rolebindings', 'networkpolicies',
])
```

In `applyCommand`'s `switch (cmd.verb)`, extend the `'get'` case — change:

```ts
    case 'get':
      if (resource === 'pods') return handleGetPods(state, ns, cmd.name)
      if (resource === 'deployments') return handleGetDeployments(state, ns, cmd.name)
      if (resource === 'services') return handleGetServices(state, ns, cmd.name)
      if (resource === 'configmaps') return handleGetConfigMaps(state, ns, cmd.name)
      if (resource === 'secrets') return handleGetSecrets(state, ns, cmd.name)
      if (resource === 'ingresses') return handleGetIngresses(state, ns, cmd.name)
      return { state, output: `No resources found in ${ns} namespace.` }
```

to:

```ts
    case 'get':
      if (resource === 'pods') return handleGetPods(state, ns, cmd.name)
      if (resource === 'deployments') return handleGetDeployments(state, ns, cmd.name)
      if (resource === 'services') return handleGetServices(state, ns, cmd.name)
      if (resource === 'configmaps') return handleGetConfigMaps(state, ns, cmd.name)
      if (resource === 'secrets') return handleGetSecrets(state, ns, cmd.name)
      if (resource === 'ingresses') return handleGetIngresses(state, ns, cmd.name)
      if (ADVANCED_GENERIC_RESOURCES.has(resource)) return handleGenericGet(state, ns, resource as keyof NamespaceState, cmd.name)
      return { state, output: `No resources found in ${ns} namespace.` }
```

Extend the `'delete'` case similarly — change:

```ts
    case 'delete':
      if (resource === 'pods') return handleDeletePod(state, ns, cmd.name)
      if (resource === 'deployments') return handleDeleteDeployment(state, ns, cmd.name)
      if (resource === 'services') return handleDeleteService(state, ns, cmd.name)
      if (resource === 'configmaps') return handleDeleteConfigMap(state, ns, cmd.name)
      if (resource === 'secrets') return handleDeleteSecret(state, ns, cmd.name)
      if (resource === 'ingresses') return handleDeleteIngress(state, ns, cmd.name)
      return {
        state,
        output: `error: delete not supported for ${resource}`,
        error: true,
      }
```

to:

```ts
    case 'delete':
      if (resource === 'pods') return handleDeletePod(state, ns, cmd.name)
      if (resource === 'deployments') return handleDeleteDeployment(state, ns, cmd.name)
      if (resource === 'services') return handleDeleteService(state, ns, cmd.name)
      if (resource === 'configmaps') return handleDeleteConfigMap(state, ns, cmd.name)
      if (resource === 'secrets') return handleDeleteSecret(state, ns, cmd.name)
      if (resource === 'ingresses') return handleDeleteIngress(state, ns, cmd.name)
      if (ADVANCED_GENERIC_RESOURCES.has(resource)) return handleGenericDelete(state, ns, resource as keyof NamespaceState, cmd.name)
      return {
        state,
        output: `error: delete not supported for ${resource}`,
        error: true,
      }
```

Extend `handleDescribe`'s `switch (resource)` — change its `default` branch from:

```ts
    default:
      return { state, output: `error: describe not supported for ${resource}`, error: true }
  }
}
```

to:

```ts
    default:
      if (ADVANCED_GENERIC_RESOURCES.has(resource)) {
        const collection = state.namespaces[ns][resource as keyof NamespaceState] as Record<string, Record<string, unknown>>
        const item = collection[name]
        if (!item) return { state, output: `Error from server (NotFound): ${resource} "${name}" not found`, error: true }
        return { state, output: formatDescribeGeneric(resource, item) }
      }
      return { state, output: `error: describe not supported for ${resource}`, error: true }
  }
}
```

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

```bash
pnpm check && pnpm exec vitest run
```

Expected: no type errors, all tests pass (existing `pods`/`deployments`/etc. dispatch untouched — only new `if` branches added, and the `default:`-shadowing risk on `handleDescribe` is safe because the new branch is the same `default:` case, just extended, not duplicated).

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/genericResource.ts src/lib/engine/formatter.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: generic get/delete/describe dispatch for the 8 Wave 2a resource kinds"
```

---

## Task 4: Job + CronJob creation

**Files:**
- Create: `src/lib/engine/jobs.ts`
- Modify: `src/lib/engine/simulator.ts` (wire `'create'` case)
- Modify: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Produces: `handleCreateJob(state, ns, cmd: ParsedCommand): CommandResult`, `handleCreateCronJob(state, ns, cmd: ParsedCommand): CommandResult` — consumed by `simulator.ts`'s `applyCommand`.
- Consumes: `Job`/`CronJob` from Task 1, `updateNamespace` from `stateHelpers.ts`, `handleGenericGet`/`handleGenericDelete` from Task 3 (jobs/cronjobs `get`/`delete` already work generically — this task only adds `create`).

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`, a new `describe` block:

```ts

describe('applyCommand — jobs and cronjobs', () => {
  it('creates a job that completes immediately (deterministic engine)', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create job cleanup-job --image=busybox')
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('job.batch/cleanup-job created')
    const job = result.state.namespaces['default'].jobs['cleanup-job']
    expect(job).toEqual({
      name: 'cleanup-job', namespace: 'default', image: 'busybox',
      command: undefined, status: 'Complete', completions: 1, labels: { job: 'cleanup-job' },
    })
  })

  it('rejects creating a job without --image', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create job cleanup-job')
    expect(result.error).toBe(true)
  })

  it('rejects creating a job that already exists', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup-job --image=busybox').state
    const result = run(state, 'kubectl create job cleanup-job --image=busybox')
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('creates a cronjob with a schedule', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create cronjob nightly-backup --image=backup-agent:latest --schedule="0 2 * * *"')
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('cronjob.batch/nightly-backup created')
    const cronjob = result.state.namespaces['default'].cronjobs['nightly-backup']
    expect(cronjob).toEqual({
      name: 'nightly-backup', namespace: 'default', image: 'backup-agent:latest',
      schedule: '0 2 * * *', command: undefined, labels: { 'cron-job': 'nightly-backup' },
    })
  })

  it('rejects creating a cronjob without --schedule', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl create cronjob nightly-backup --image=backup-agent:latest')
    expect(result.error).toBe(true)
  })

  it('a created job is visible via generic get', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup-job --image=busybox').state
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toContain('cleanup-job')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — `create` for `jobs`/`cronjobs` currently falls through to `error: create not supported for jobs`.

- [ ] **Step 3: Create `jobs.ts`**

```ts
import type { ClusterState, ParsedCommand, CommandResult, Job, CronJob } from './resources'
import { updateNamespace } from './stateHelpers'

export function handleCreateJob(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const image = cmd.flags['image']
  if (!image) return { state, output: 'error: --image is required', error: true }

  if (state.namespaces[ns].jobs[name]) {
    return { state, output: `Error from server (AlreadyExists): jobs.batch "${name}" already exists`, error: true }
  }

  const job: Job = {
    name,
    namespace: ns,
    image,
    command: cmd.args.length > 0 ? cmd.args : undefined,
    status: 'Complete',
    completions: 1,
    labels: { job: name },
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    jobs: { ...nsState.jobs, [name]: job },
  }))

  return { state: newState, output: `job.batch/${name} created` }
}

export function handleCreateCronJob(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const image = cmd.flags['image']
  if (!image) return { state, output: 'error: --image is required', error: true }

  const schedule = cmd.flags['schedule']
  if (!schedule) return { state, output: 'error: --schedule is required', error: true }

  if (state.namespaces[ns].cronjobs[name]) {
    return { state, output: `Error from server (AlreadyExists): cronjobs.batch "${name}" already exists`, error: true }
  }

  const cronjob: CronJob = {
    name,
    namespace: ns,
    image,
    schedule,
    command: cmd.args.length > 0 ? cmd.args : undefined,
    labels: { 'cron-job': name },
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    cronjobs: { ...nsState.cronjobs, [name]: cronjob },
  }))

  return { state: newState, output: `cronjob.batch/${name} created` }
}
```

- [ ] **Step 4: Wire into `simulator.ts`**

Add the import:

```ts
import { handleCreateJob, handleCreateCronJob } from './jobs'
```

Extend the `'create'` case — change:

```ts
    case 'create':
      if (resource === 'deployments') return handleCreateDeployment(state, ns, cmd)
      if (resource === 'configmaps') return handleCreateConfigMap(state, ns, cmd)
      if (resource === 'secrets') return handleCreateSecret(state, ns, cmd)
      if (resource === 'ingresses') return handleCreateIngress(state, ns, cmd)
      return {
        state,
        output: `error: create not supported for ${resource}`,
        error: true,
      }
```

to:

```ts
    case 'create':
      if (resource === 'deployments') return handleCreateDeployment(state, ns, cmd)
      if (resource === 'configmaps') return handleCreateConfigMap(state, ns, cmd)
      if (resource === 'secrets') return handleCreateSecret(state, ns, cmd)
      if (resource === 'ingresses') return handleCreateIngress(state, ns, cmd)
      if (resource === 'jobs') return handleCreateJob(state, ns, cmd)
      if (resource === 'cronjobs') return handleCreateCronJob(state, ns, cmd)
      return {
        state,
        output: `error: create not supported for ${resource}`,
        error: true,
      }
```

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

Expected: all PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/jobs.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: kubectl create job and kubectl create cronjob"
```

---

## Task 5: HPA via `kubectl autoscale`

**Files:**
- Create: `src/lib/engine/autoscaling.ts`
- Modify: `src/lib/engine/simulator.ts` (wire `'autoscale'` verb)
- Modify: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Produces: `handleAutoscale(state, ns, cmd: ParsedCommand): CommandResult` — consumed by `simulator.ts`'s `applyCommand`.
- Consumes: `HorizontalPodAutoscaler` from Task 1, `updateNamespace` from `stateHelpers.ts`.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`:

```ts

describe('applyCommand — autoscale', () => {
  function withDeployment(name: string) {
    let state = createClusterState()
    state = run(state, `kubectl create deployment ${name} --image=api:1.0 --replicas=2`).state
    return state
  }

  it('creates an HPA targeting an existing deployment', () => {
    const state = withDeployment('api')
    const result = run(state, 'kubectl autoscale deployment api --min=2 --max=6 --cpu-percent=75')
    expect(result.error).toBeFalsy()
    const hpa = result.state.namespaces['default'].hpas['api']
    expect(hpa).toEqual({
      name: 'api', namespace: 'default', targetName: 'api',
      minReplicas: 2, maxReplicas: 6, targetCPUPercent: 75,
    })
  })

  it('rejects autoscaling a deployment that does not exist', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl autoscale deployment ghost --min=1 --max=3 --cpu-percent=50')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('rejects a malformed --min/--max/--cpu-percent', () => {
    const state = withDeployment('api')
    const result = run(state, 'kubectl autoscale deployment api --min=oops --max=6 --cpu-percent=75')
    expect(result.error).toBe(true)
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — `'autoscale'` isn't a recognized verb yet, falls through to `error: unknown command "autoscale"`.

- [ ] **Step 3: Create `autoscaling.ts`**

```ts
import type { ClusterState, ParsedCommand, CommandResult, HorizontalPodAutoscaler } from './resources'
import { updateNamespace } from './stateHelpers'

export function handleAutoscale(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return { state, output: `Error from server (NotFound): deployments.apps "${name}" not found`, error: true }
  }

  const minReplicas = parseInt(cmd.flags['min'] ?? '', 10)
  const maxReplicas = parseInt(cmd.flags['max'] ?? '', 10)
  const targetCPUPercent = parseInt(cmd.flags['cpu-percent'] ?? '', 10)

  if (isNaN(minReplicas) || isNaN(maxReplicas) || isNaN(targetCPUPercent)) {
    return { state, output: 'error: --min, --max, and --cpu-percent are required and must be integers', error: true }
  }

  const hpa: HorizontalPodAutoscaler = {
    name,
    namespace: ns,
    targetName: name,
    minReplicas,
    maxReplicas,
    targetCPUPercent,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    hpas: { ...nsState.hpas, [name]: hpa },
  }))

  return { state: newState, output: `horizontalpodautoscaler.autoscaling/${name} autoscaled` }
}
```

- [ ] **Step 4: Wire into `simulator.ts`**

Add the import:

```ts
import { handleAutoscale } from './autoscaling'
```

Add a new case to the `switch (cmd.verb)` in `applyCommand`, right after the `case 'expose':` block:

```ts
    case 'autoscale':
      return handleAutoscale(state, ns, cmd)
```

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

Expected: all PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/autoscaling.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: kubectl autoscale deployment creates an HPA"
```

---

## Task 6: `kubectl set resources deployment`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (new `handleSetResources`, wire `'set'` verb)
- Modify: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Produces: `handleSetResources(state, ns, cmd: ParsedCommand): CommandResult` (module-private in `simulator.ts`, colocated with `handleScale`/`handleExpose` since it's a deployment-only verb, not a new resource kind).
- Consumes: parser fix from Task 2 (`set resources deployment NAME` parses correctly).

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`:

```ts

describe('applyCommand — set resources', () => {
  function withDeployment(name: string) {
    let state = createClusterState()
    state = run(state, `kubectl create deployment ${name} --image=nginx:latest`).state
    return state
  }

  it('sets requests and limits on an existing deployment', () => {
    const state = withDeployment('web')
    const result = run(
      state,
      'kubectl set resources deployment web --requests=cpu=100m,memory=128Mi --limits=cpu=200m,memory=256Mi',
    )
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('deployment.apps/web resource requirements updated')
    expect(result.state.namespaces['default'].deployments['web'].resources).toEqual({
      requests: { cpu: '100m', memory: '128Mi' },
      limits: { cpu: '200m', memory: '256Mi' },
    })
  })

  it('rejects set resources on a deployment that does not exist', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl set resources deployment ghost --requests=cpu=100m,memory=128Mi')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('rejects set resources with neither --requests nor --limits', () => {
    const state = withDeployment('web')
    const result = run(state, 'kubectl set resources deployment web')
    expect(result.error).toBe(true)
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — `'set'` isn't a recognized verb yet, falls through to `error: unknown command "set"`.

- [ ] **Step 3: Add `handleSetResources` to `simulator.ts`**

Add this function right after `handleExpose` (before the `// Service handlers` / `handleGetServices` section — i.e. keep it grouped with the other deployment-verb handlers):

```ts
function parseResourceSpec(flagValue: string): { cpu?: string; memory?: string } {
  const result: { cpu?: string; memory?: string } = {}
  for (const pair of flagValue.split(',')) {
    const eqIdx = pair.indexOf('=')
    if (eqIdx === -1) continue
    const key = pair.slice(0, eqIdx)
    const value = pair.slice(eqIdx + 1)
    if (key === 'cpu' || key === 'memory') result[key] = value
  }
  return result
}

function handleSetResources(
  state: ClusterState,
  ns: string,
  cmd: ParsedCommand,
): CommandResult {
  const resource = normalizeResource(cmd.resource ?? '')
  if (resource !== 'deployments') {
    return {
      state,
      output: `error: set resources is not supported for ${cmd.resource}`,
      error: true,
    }
  }

  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return {
      state,
      output: `Error from server (NotFound): deployments.apps "${name}" not found`,
      error: true,
    }
  }

  const requestsFlag = cmd.flags['requests']
  const limitsFlag = cmd.flags['limits']
  if (!requestsFlag && !limitsFlag) {
    return { state, output: 'error: --requests or --limits is required', error: true }
  }

  const resources = {
    ...(requestsFlag ? { requests: parseResourceSpec(requestsFlag) } : {}),
    ...(limitsFlag ? { limits: parseResourceSpec(limitsFlag) } : {}),
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: { ...nsState.deployments, [name]: { ...deploy, resources } },
  }))

  return { state: newState, output: `deployment.apps/${name} resource requirements updated` }
}
```

Add a new case to the `switch (cmd.verb)` in `applyCommand`, right after `case 'autoscale':`:

```ts
    case 'set':
      return handleSetResources(state, ns, cmd)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

Expected: all PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: kubectl set resources deployment sets requests/limits"
```

---

## Task 7: RBAC — `kubectl auth can-i`

**Files:**
- Create: `src/lib/engine/rbac.ts`
- Modify: `src/lib/engine/simulator.ts` (wire `'auth'` verb, special-cased like `run`/`apply`/`config`)
- Modify: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Produces: `resolveCanI(state, ns: string, verb: string, resource: string, subject: string): boolean` — Task 9's `levelManager.ts` imports this for the `rbacCanI` objective check (single source of truth, not duplicated logic).
- Produces: `handleAuthCanI(state, cmd: ParsedCommand): CommandResult`.
- Consumes: `resolveNs` from `stateHelpers.ts` (Task 2), `Role`/`RoleBinding` from Task 1. Roles/RoleBindings themselves are created only via `apply -f` (Task 8) — this task only adds the read-only query, and its tests build state by hand via `createClusterState()` + direct object construction is not available, so tests seed roles/rolebindings through `applyCommand`'s `apply -f` path once Task 8 lands. For this task, tests exercise `resolveCanI`/`handleAuthCanI` against a hand-built `ClusterState` (no `apply -f` dependency), since `updateNamespace` is enough to seed a role/rolebinding directly.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts` (uses `updateNamespace`-style direct state construction, importing `createClusterState` already in scope):

```ts

describe('applyCommand — auth can-i', () => {
  function withRoleAndBinding(roleName: string, subject: string, resources: string[], verbs: string[]) {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          roles: { [roleName]: { name: roleName, namespace: 'default', rules: [{ resources, verbs }] } },
          rolebindings: { [`${roleName}-binding`]: { name: `${roleName}-binding`, namespace: 'default', roleName, subject } },
        },
      },
    }
    return state
  }

  it('says yes when the subject is bound to a role granting the verb+resource', () => {
    const state = withRoleAndBinding('pod-reader', 'jane', ['pods'], ['get', 'list'])
    const result = run(state, 'kubectl auth can-i get pods --as=jane')
    expect(result.error).toBeFalsy()
    expect(result.output).toBe('yes')
  })

  it('says no when the subject has no binding', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl auth can-i get pods --as=jane')
    expect(result.output).toBe('no')
  })

  it('says no when the verb is not granted', () => {
    const state = withRoleAndBinding('pod-reader', 'jane', ['pods'], ['get', 'list'])
    const result = run(state, 'kubectl auth can-i delete pods --as=jane')
    expect(result.output).toBe('no')
  })

  it('errors when --as is missing', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl auth can-i get pods')
    expect(result.error).toBe(true)
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — `'auth'` isn't handled yet.

- [ ] **Step 3: Create `rbac.ts`**

```ts
import type { ClusterState, ParsedCommand, CommandResult } from './resources'
import { resolveNs } from './stateHelpers'

export function resolveCanI(
  state: ClusterState,
  ns: string,
  verb: string,
  resource: string,
  subject: string,
): boolean {
  const nsState = state.namespaces[ns]
  if (!nsState) return false
  const binding = Object.values(nsState.rolebindings).find((rb) => rb.subject === subject)
  if (!binding) return false
  const role = nsState.roles[binding.roleName]
  if (!role) return false
  return role.rules.some((rule) => rule.resources.includes(resource) && rule.verbs.includes(verb))
}

export function handleAuthCanI(state: ClusterState, cmd: ParsedCommand): CommandResult {
  const verb = cmd.name
  const resource = cmd.args[0]
  const subject = cmd.flags['as']

  if (!verb || !resource || !subject) {
    return { state, output: 'error: auth can-i requires VERB, RESOURCE, and --as=SUBJECT', error: true }
  }

  const ns = resolveNs(state, cmd.flags)
  if (!state.namespaces[ns]) {
    return { state, output: `Error from server (NotFound): namespaces "${ns}" not found`, error: true }
  }

  const allowed = resolveCanI(state, ns, verb, resource, subject)
  return { state, output: allowed ? 'yes' : 'no' }
}
```

- [ ] **Step 4: Wire into `simulator.ts`**

Add the import:

```ts
import { handleAuthCanI } from './rbac'
```

In `applyCommand`, add the special case with the other pre-dispatch verbs (`run`/`apply`/`config`) — change:

```ts
  // 'config' does not operate on a namespaced resource
  if (cmd.verb === 'config') return handleConfig(state, cmd)
```

to:

```ts
  // 'config' does not operate on a namespaced resource
  if (cmd.verb === 'config') return handleConfig(state, cmd)

  // 'auth can-i' resolves its own namespace and isn't a real resource type
  // ("can-i" would otherwise fail resource normalization)
  if (cmd.verb === 'auth') return handleAuthCanI(state, cmd)
```

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

Expected: all PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/rbac.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: kubectl auth can-i resolves against roles/rolebindings"
```

---

## Task 8: `apply -f` for DaemonSet, StatefulSet, NetworkPolicy, Role, RoleBinding + Deployment probes

**Files:**
- Create: `src/lib/engine/applyManifestsAdvanced.ts`
- Modify: `src/lib/engine/applyManifests.ts` (`K8sManifest` interface, `handleApply` switch, `applyDeployment` probe parsing)
- Modify: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Produces: `applyDaemonSet`, `applyStatefulSet`, `applyNetworkPolicy`, `applyRole`, `applyRoleBinding` (all `(state, ns, manifest: K8sManifest, name: string): CommandResult`) from `applyManifestsAdvanced.ts` — consumed by `applyManifests.ts`'s `handleApply`.
- Consumes: `K8sManifest` type from `applyManifests.ts` (extended in this task with `rules`/`subjects`/`roleRef` — real Kubernetes `Role`/`RoleBinding` manifests put these at the top level, not under `spec`, unlike every other kind this engine already models).

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`. This block needs `manifests` passed into `applyCommand`'s third parameter, matching the existing `apply -f` test pattern in `simulator.test.ts`:

```ts

describe('applyCommand — apply -f advanced kinds', () => {
  function runApply(manifestFile: string, manifestText: string) {
    const state = createClusterState()
    const parsed = parseCommand(`kubectl apply -f ${manifestFile}`)
    if (!parsed) throw new Error('failed to parse apply command')
    return applyCommand(state, parsed, { [manifestFile]: manifestText })
  }

  it('applies a DaemonSet manifest', () => {
    const result = runApply('daemonset.yaml', [
      'apiVersion: apps/v1',
      'kind: DaemonSet',
      'metadata:',
      '  name: log-agent',
      '  labels:',
      '    app: log-agent',
      'spec:',
      '  selector:',
      '    matchLabels:',
      '      app: log-agent',
      '  template:',
      '    metadata:',
      '      labels:',
      '        app: log-agent',
      '    spec:',
      '      containers:',
      '      - name: log-agent',
      '        image: fluentd:latest',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].daemonsets['log-agent'].image).toBe('fluentd:latest')
  })

  it('applies a StatefulSet manifest', () => {
    const result = runApply('statefulset.yaml', [
      'apiVersion: apps/v1',
      'kind: StatefulSet',
      'metadata:',
      '  name: db',
      'spec:',
      '  serviceName: db',
      '  replicas: 3',
      '  selector:',
      '    matchLabels:',
      '      app: db',
      '  template:',
      '    metadata:',
      '      labels:',
      '        app: db',
      '    spec:',
      '      containers:',
      '      - name: db',
      '        image: postgres:16',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const sts = result.state.namespaces['default'].statefulsets['db']
    expect(sts.replicas).toBe(3)
    expect(sts.serviceName).toBe('db')
  })

  it('applies a default-deny NetworkPolicy (no ingress rules)', () => {
    const result = runApply('deny.yaml', [
      'apiVersion: networking.k8s.io/v1',
      'kind: NetworkPolicy',
      'metadata:',
      '  name: default-deny',
      'spec:',
      '  podSelector: {}',
      '  policyTypes:',
      '  - Ingress',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const np = result.state.namespaces['default'].networkpolicies['default-deny']
    expect(np.policyTypes).toEqual(['Ingress'])
    expect(np.allowFrom).toBeUndefined()
  })

  it('applies a NetworkPolicy that allows a specific selector', () => {
    const result = runApply('allow.yaml', [
      'apiVersion: networking.k8s.io/v1',
      'kind: NetworkPolicy',
      'metadata:',
      '  name: allow-frontend',
      'spec:',
      '  podSelector:',
      '    matchLabels:',
      '      app: backend',
      '  policyTypes:',
      '  - Ingress',
      '  ingress:',
      '  - from:',
      '    - podSelector:',
      '        matchLabels:',
      '          app: frontend',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const np = result.state.namespaces['default'].networkpolicies['allow-frontend']
    expect(np.allowFrom).toEqual([{ app: 'frontend' }])
  })

  it('applies a Role manifest', () => {
    const result = runApply('role.yaml', [
      'apiVersion: rbac.authorization.k8s.io/v1',
      'kind: Role',
      'metadata:',
      '  name: pod-reader',
      'rules:',
      '- resources: ["pods"]',
      '  verbs: ["get", "list"]',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].roles['pod-reader'].rules).toEqual([{ resources: ['pods'], verbs: ['get', 'list'] }])
  })

  it('applies a RoleBinding manifest', () => {
    const result = runApply('rolebinding.yaml', [
      'apiVersion: rbac.authorization.k8s.io/v1',
      'kind: RoleBinding',
      'metadata:',
      '  name: read-pods-binding',
      'subjects:',
      '- kind: User',
      '  name: jane',
      'roleRef:',
      '  kind: Role',
      '  name: pod-reader',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].rolebindings['read-pods-binding']).toEqual({
      name: 'read-pods-binding', namespace: 'default', roleName: 'pod-reader', subject: 'jane',
    })
  })

  it('applies a Deployment manifest with liveness and readiness probes', () => {
    const result = runApply('webapp.yaml', [
      'apiVersion: apps/v1',
      'kind: Deployment',
      'metadata:',
      '  name: webapp',
      'spec:',
      '  replicas: 2',
      '  template:',
      '    spec:',
      '      containers:',
      '      - name: webapp',
      '        image: webapp:1.0',
      '        livenessProbe:',
      '          httpGet:',
      '            path: /healthz',
      '          initialDelaySeconds: 15',
      '        readinessProbe:',
      '          httpGet:',
      '            path: /ready',
      '          initialDelaySeconds: 5',
      '',
    ].join('\n'))
    expect(result.error).toBeFalsy()
    const deploy = result.state.namespaces['default'].deployments['webapp']
    expect(deploy.probes).toEqual({
      liveness: { path: '/healthz', initialDelaySeconds: 15 },
      readiness: { path: '/ready', initialDelaySeconds: 5 },
    })
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — `handleApply`'s switch has no cases for these `kind`s yet, and `applyDeployment` doesn't read probes.

- [ ] **Step 3: Extend `K8sManifest` in `applyManifests.ts`**

Change:

```ts
export interface K8sManifest {
  kind?: string
  metadata?: { name?: string; namespace?: string; labels?: Record<string, string> }
  spec?: Record<string, unknown>
  data?: Record<string, string>
  type?: string
}
```

to:

```ts
export interface K8sManifest {
  kind?: string
  metadata?: { name?: string; namespace?: string; labels?: Record<string, string> }
  spec?: Record<string, unknown>
  data?: Record<string, string>
  type?: string
  rules?: Array<{ resources?: string[]; verbs?: string[] }>
  subjects?: Array<{ kind?: string; name?: string }>
  roleRef?: { kind?: string; name?: string }
}
```

(`rules`/`subjects`/`roleRef` sit at the manifest's top level, not under `spec` — this matches real Kubernetes `Role`/`RoleBinding` YAML, which is the one place this engine's existing `Deployment`/`Service`/etc. nesting-under-`spec` convention doesn't apply.)

- [ ] **Step 4: Create `applyManifestsAdvanced.ts`**

```ts
import type {
  ClusterState,
  CommandResult,
  DaemonSet,
  StatefulSet,
  NetworkPolicy,
  Role,
  RoleBinding,
} from './resources'
import type { K8sManifest } from './applyManifests'
import { updateNamespace } from './stateHelpers'

export function applyDaemonSet(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as {
    selector?: { matchLabels?: Record<string, string> }
    template?: { spec?: { containers?: Array<{ image?: string }> } }
  } | undefined
  const image = spec?.template?.spec?.containers?.[0]?.image
  if (!image) return { state, output: `error: daemonset manifest for "${name}" is missing spec.template.spec.containers[0].image`, error: true }

  const existing = state.namespaces[ns].daemonsets[name]
  const labels = manifest.metadata?.labels ?? {}
  const selector = spec?.selector?.matchLabels ?? labels

  const daemonset: DaemonSet = { name, namespace: ns, image, selector, labels }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    daemonsets: { ...nsState.daemonsets, [name]: daemonset },
  }))

  return { state: newState, output: `daemonset.apps/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyStatefulSet(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as {
    replicas?: number
    serviceName?: string
    selector?: { matchLabels?: Record<string, string> }
    template?: { spec?: { containers?: Array<{ image?: string }> } }
  } | undefined
  const image = spec?.template?.spec?.containers?.[0]?.image
  if (!image) return { state, output: `error: statefulset manifest for "${name}" is missing spec.template.spec.containers[0].image`, error: true }
  const serviceName = spec?.serviceName
  if (!serviceName) return { state, output: `error: statefulset manifest for "${name}" is missing spec.serviceName`, error: true }

  const existing = state.namespaces[ns].statefulsets[name]
  const labels = manifest.metadata?.labels ?? {}
  const selector = spec?.selector?.matchLabels ?? labels
  const replicas = spec?.replicas ?? 1

  const statefulset: StatefulSet = { name, namespace: ns, image, replicas, selector, labels, serviceName }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    statefulsets: { ...nsState.statefulsets, [name]: statefulset },
  }))

  return { state: newState, output: `statefulset.apps/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyNetworkPolicy(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  type RawIngressRule = { from?: Array<{ podSelector?: { matchLabels?: Record<string, string> } }> }
  const spec = manifest.spec as {
    podSelector?: { matchLabels?: Record<string, string> }
    policyTypes?: ('Ingress' | 'Egress')[]
    ingress?: RawIngressRule[]
  } | undefined

  const podSelector = spec?.podSelector?.matchLabels ?? {}
  const policyTypes = spec?.policyTypes ?? ['Ingress']
  const allowFrom = spec?.ingress?.flatMap((rule) =>
    (rule.from ?? []).map((f) => f.podSelector?.matchLabels ?? {}),
  )

  const existing = state.namespaces[ns].networkpolicies[name]
  const networkPolicy: NetworkPolicy = { name, namespace: ns, podSelector, policyTypes, allowFrom }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    networkpolicies: { ...nsState.networkpolicies, [name]: networkPolicy },
  }))

  return { state: newState, output: `networkpolicy.networking.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyRole(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const rules = (manifest.rules ?? []).map((r) => ({
    resources: r.resources ?? [],
    verbs: r.verbs ?? [],
  }))
  if (rules.length === 0) return { state, output: `error: role manifest for "${name}" has no rules`, error: true }

  const existing = state.namespaces[ns].roles[name]
  const role: Role = { name, namespace: ns, rules }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    roles: { ...nsState.roles, [name]: role },
  }))

  return { state: newState, output: `role.rbac.authorization.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyRoleBinding(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const subject = manifest.subjects?.[0]?.name
  const roleName = manifest.roleRef?.name
  if (!subject || !roleName) {
    return { state, output: `error: rolebinding manifest for "${name}" is missing subjects[0].name or roleRef.name`, error: true }
  }

  const existing = state.namespaces[ns].rolebindings[name]
  const roleBinding: RoleBinding = { name, namespace: ns, roleName, subject }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    rolebindings: { ...nsState.rolebindings, [name]: roleBinding },
  }))

  return { state: newState, output: `rolebinding.rbac.authorization.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}
```

- [ ] **Step 5: Wire the 5 new kinds into `handleApply`, and extend `applyDeployment` with probe parsing, in `applyManifests.ts`**

Add the import:

```ts
import { applyDaemonSet, applyStatefulSet, applyNetworkPolicy, applyRole, applyRoleBinding } from './applyManifestsAdvanced'
```

In `handleApply`'s `switch (kind)`, change:

```ts
  switch (kind) {
    case 'Pod': return applyPod(state, ns, manifest, name)
    case 'Deployment': return applyDeployment(state, ns, manifest, name)
    case 'Service': return applyService(state, ns, manifest, name)
    case 'ConfigMap': return applyConfigMap(state, ns, manifest, name)
    case 'Secret': return applySecret(state, ns, manifest, name)
    case 'Ingress': return applyIngress(state, ns, manifest, name)
    default: return { state, output: `error: unsupported kind "${kind}"`, error: true }
  }
```

to:

```ts
  switch (kind) {
    case 'Pod': return applyPod(state, ns, manifest, name)
    case 'Deployment': return applyDeployment(state, ns, manifest, name)
    case 'Service': return applyService(state, ns, manifest, name)
    case 'ConfigMap': return applyConfigMap(state, ns, manifest, name)
    case 'Secret': return applySecret(state, ns, manifest, name)
    case 'Ingress': return applyIngress(state, ns, manifest, name)
    case 'DaemonSet': return applyDaemonSet(state, ns, manifest, name)
    case 'StatefulSet': return applyStatefulSet(state, ns, manifest, name)
    case 'NetworkPolicy': return applyNetworkPolicy(state, ns, manifest, name)
    case 'Role': return applyRole(state, ns, manifest, name)
    case 'RoleBinding': return applyRoleBinding(state, ns, manifest, name)
    default: return { state, output: `error: unsupported kind "${kind}"`, error: true }
  }
```

Replace `applyDeployment` entirely (adds probe parsing from `spec.template.spec.containers[0].{livenessProbe,readinessProbe}`):

```ts
export function applyDeployment(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as {
    replicas?: number
    template?: {
      spec?: {
        containers?: Array<{
          image?: string
          livenessProbe?: { httpGet?: { path?: string }; initialDelaySeconds?: number }
          readinessProbe?: { httpGet?: { path?: string }; initialDelaySeconds?: number }
        }>
      }
    }
  } | undefined
  const container = spec?.template?.spec?.containers?.[0]
  const image = container?.image
  if (!image) {
    return { state, output: `error: deployment manifest for "${name}" is missing spec.template.spec.containers[0].image`, error: true }
  }
  const replicas = spec?.replicas ?? 1
  const existing = state.namespaces[ns].deployments[name]
  const labels = manifest.metadata?.labels ?? { app: name }

  const probes = (container?.livenessProbe || container?.readinessProbe)
    ? {
        ...(container.livenessProbe ? { liveness: { path: container.livenessProbe.httpGet?.path, initialDelaySeconds: container.livenessProbe.initialDelaySeconds } } : {}),
        ...(container.readinessProbe ? { readiness: { path: container.readinessProbe.httpGet?.path, initialDelaySeconds: container.readinessProbe.initialDelaySeconds } } : {}),
      }
    : undefined

  const deployment: Deployment = {
    name, namespace: ns, image, replicas, selector: labels, labels, strategy: 'RollingUpdate',
    ...(probes ? { probes } : {}),
  }
  const rs: ReplicaSet = { name, namespace: ns, replicas, selector: labels, template: { image, labels }, ownerDeployment: name }

  let newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: { ...nsState.deployments, [name]: deployment },
    replicasets: { ...nsState.replicasets, [name]: rs },
  }))
  newState = reconcilePods(newState, ns, name, replicas, image, labels)

  return { state: newState, output: `deployment.apps/${name} ${existing ? 'configured' : 'created'}` }
}
```

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts src/lib/engine/simulator.test.ts && pnpm check
```

Expected: all PASS (including the pre-existing `apply -f` tests in `simulator.test.ts`, since `applyDeployment`'s non-probe behavior is unchanged), no type errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/applyManifestsAdvanced.ts src/lib/engine/applyManifests.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: apply -f for DaemonSet/StatefulSet/NetworkPolicy/Role/RoleBinding, Deployment probes"
```

---

## Task 9: New `ObjectiveCheck` variants

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelManager.ts`
- Modify: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Produces: 7 new `ObjectiveCheck` union members: `jobStatus`, `hpaConfigured`, `rbacCanI`, `networkPolicyDefaultDeny`, `networkPolicyAllowsFrom`, `deploymentResourcesConfigured`, `deploymentProbesConfigured` — consumed by Task 11's level JSON files.
- Consumes: `resolveCanI` from `rbac.ts` (Task 7).

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/game/levelManager.test.ts`, inside the `describe('checkObjective', ...)` block, after the last existing `it(...)` (before the closing `})`):

```ts

  it('checks jobStatus objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'job', name: 'cleanup-job',
      flags: { image: 'busybox' }, args: [],
    }).state

    const check: ObjectiveCheck = { type: 'jobStatus', namespace: 'default', name: 'cleanup-job', status: 'Complete' }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails jobStatus when job missing', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = { type: 'jobStatus', namespace: 'default', name: 'cleanup-job', status: 'Complete' }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks hpaConfigured objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'api',
      flags: { image: 'api:1.0' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'autoscale', resource: 'deployment', name: 'api',
      flags: { min: '2', max: '6', 'cpu-percent': '75' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'hpaConfigured', namespace: 'default', name: 'api',
      targetName: 'api', minReplicas: 2, maxReplicas: 6,
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks rbacCanI objective', () => {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          roles: { 'pod-reader': { name: 'pod-reader', namespace: 'default', rules: [{ resources: ['pods'], verbs: ['get'] }] } },
          rolebindings: { 'binding-1': { name: 'binding-1', namespace: 'default', roleName: 'pod-reader', subject: 'jane' } },
        },
      },
    }

    const check: ObjectiveCheck = {
      type: 'rbacCanI', namespace: 'default', verb: 'get', resource: 'pods', subject: 'jane', expected: true,
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks networkPolicyDefaultDeny objective', () => {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          networkpolicies: { 'deny-all': { name: 'deny-all', namespace: 'default', podSelector: {}, policyTypes: ['Ingress'] } },
        },
      },
    }

    const check: ObjectiveCheck = { type: 'networkPolicyDefaultDeny', namespace: 'default', name: 'deny-all' }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks networkPolicyAllowsFrom objective', () => {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          networkpolicies: {
            'allow-frontend': {
              name: 'allow-frontend', namespace: 'default', podSelector: { app: 'backend' },
              policyTypes: ['Ingress'], allowFrom: [{ app: 'frontend' }],
            },
          },
        },
      },
    }

    const check: ObjectiveCheck = {
      type: 'networkPolicyAllowsFrom', namespace: 'default', name: 'allow-frontend', fromSelector: { app: 'frontend' },
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks deploymentResourcesConfigured objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'set', resource: 'deployment', name: 'web',
      flags: { requests: 'cpu=100m,memory=128Mi', limits: 'cpu=200m,memory=256Mi' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'deploymentResourcesConfigured', namespace: 'default', name: 'web',
      requests: { cpu: '100m', memory: '128Mi' }, limits: { cpu: '200m', memory: '256Mi' },
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks deploymentProbesConfigured objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'apply', resource: '', name: undefined,
      flags: { f: 'webapp.yaml' }, args: [],
    }, {
      'webapp.yaml': [
        'apiVersion: apps/v1', 'kind: Deployment', 'metadata:', '  name: webapp',
        'spec:', '  template:', '    spec:', '      containers:', '      - name: webapp',
        '        image: webapp:1.0',
        '        livenessProbe:', '          httpGet:', '            path: /healthz',
        '        readinessProbe:', '          httpGet:', '            path: /ready',
        '',
      ].join('\n'),
    }).state

    const check: ObjectiveCheck = {
      type: 'deploymentProbesConfigured', namespace: 'default', name: 'webapp', hasLiveness: true, hasReadiness: true,
    }
    expect(checkObjective(check, state)).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/game/levelManager.test.ts
```

Expected: FAIL (type errors, since these `ObjectiveCheck` variants don't exist yet).

- [ ] **Step 3: Add the 7 new `ObjectiveCheck` variants to `objectives.ts`**

In `src/lib/game/objectives.ts`, change:

```ts
export type ObjectiveCheck =
  | { type: 'podStatus'; namespace: string; name: string; status: string; image?: string }
  | { type: 'resourceCount'; namespace: string; resource: string; labelSelector?: Record<string, string>; count: number }
  | { type: 'namespaceExists'; name: string }
  | { type: 'serviceExists'; namespace: string; name: string; serviceType?: string }
  | { type: 'deploymentReplicas'; namespace: string; name: string; replicas: number }
  | { type: 'resourceExists'; namespace: string; resource: string; name: string }
  | { type: 'resourceNotExists'; namespace: string; resource: string; name: string }
  | { type: 'currentNamespace'; name: string }
  | { type: 'configMapData'; namespace: string; name: string; key: string; value: string }
```

to:

```ts
export type ObjectiveCheck =
  | { type: 'podStatus'; namespace: string; name: string; status: string; image?: string }
  | { type: 'resourceCount'; namespace: string; resource: string; labelSelector?: Record<string, string>; count: number }
  | { type: 'namespaceExists'; name: string }
  | { type: 'serviceExists'; namespace: string; name: string; serviceType?: string }
  | { type: 'deploymentReplicas'; namespace: string; name: string; replicas: number }
  | { type: 'resourceExists'; namespace: string; resource: string; name: string }
  | { type: 'resourceNotExists'; namespace: string; resource: string; name: string }
  | { type: 'currentNamespace'; name: string }
  | { type: 'configMapData'; namespace: string; name: string; key: string; value: string }
  | { type: 'jobStatus'; namespace: string; name: string; status: 'Complete' | 'Failed' | 'Running' }
  | { type: 'hpaConfigured'; namespace: string; name: string; targetName: string; minReplicas: number; maxReplicas: number }
  | { type: 'rbacCanI'; namespace: string; verb: string; resource: string; subject: string; expected: boolean }
  | { type: 'networkPolicyDefaultDeny'; namespace: string; name: string }
  | { type: 'networkPolicyAllowsFrom'; namespace: string; name: string; fromSelector: Record<string, string> }
  | { type: 'deploymentResourcesConfigured'; namespace: string; name: string; requests?: { cpu?: string; memory?: string }; limits?: { cpu?: string; memory?: string } }
  | { type: 'deploymentProbesConfigured'; namespace: string; name: string; hasLiveness: boolean; hasReadiness: boolean }
```

Also update `LevelCategory` in the same file — change:

```ts
export type LevelCategory = 'basics' | 'workloads' | 'config' | 'debugging' | 'challenges'
```

to:

```ts
export type LevelCategory = 'basics' | 'workloads' | 'config' | 'debugging' | 'challenges' | 'advanced'
```

- [ ] **Step 4: Add the 7 new cases to `checkObjective` in `levelManager.ts`**

Add the import:

```ts
import { resolveCanI } from '../engine/rbac'
```

In `checkObjective`'s `switch (check.type)`, add these 7 cases right after the existing `case 'configMapData':` block (before the switch's closing brace):

```ts
    case 'jobStatus': {
      const job = state.namespaces[check.namespace]?.jobs[check.name]
      if (!job) return false
      return job.status === check.status
    }
    case 'hpaConfigured': {
      const hpa = state.namespaces[check.namespace]?.hpas[check.name]
      if (!hpa) return false
      return (
        hpa.targetName === check.targetName &&
        hpa.minReplicas === check.minReplicas &&
        hpa.maxReplicas === check.maxReplicas
      )
    }
    case 'rbacCanI':
      return resolveCanI(state, check.namespace, check.verb, check.resource, check.subject) === check.expected
    case 'networkPolicyDefaultDeny': {
      const np = state.namespaces[check.namespace]?.networkpolicies[check.name]
      if (!np) return false
      return np.policyTypes.includes('Ingress') && (!np.allowFrom || np.allowFrom.length === 0)
    }
    case 'networkPolicyAllowsFrom': {
      const np = state.namespaces[check.namespace]?.networkpolicies[check.name]
      if (!np?.allowFrom) return false
      return np.allowFrom.some((selector) =>
        Object.entries(check.fromSelector).every(([k, v]) => selector[k] === v),
      )
    }
    case 'deploymentResourcesConfigured': {
      const deploy = state.namespaces[check.namespace]?.deployments[check.name]
      if (!deploy?.resources) return false
      if (check.requests) {
        for (const [key, value] of Object.entries(check.requests)) {
          if (deploy.resources.requests?.[key as 'cpu' | 'memory'] !== value) return false
        }
      }
      if (check.limits) {
        for (const [key, value] of Object.entries(check.limits)) {
          if (deploy.resources.limits?.[key as 'cpu' | 'memory'] !== value) return false
        }
      }
      return true
    }
    case 'deploymentProbesConfigured': {
      const deploy = state.namespaces[check.namespace]?.deployments[check.name]
      if (!deploy) return false
      return (
        !!deploy.probes?.liveness === check.hasLiveness &&
        !!deploy.probes?.readiness === check.hasReadiness
      )
    }
```

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/game/levelManager.test.ts && pnpm check
```

Expected: all PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add jobStatus, hpaConfigured, rbacCanI, networkPolicy*, deployment*Configured objective checks"
```

---

## Task 10: Level registry structural validation guard

**Files:**
- Create: `src/lib/game/levelRegistry.test.ts`

**Interfaces:**
- Consumes: `getAllLevels()` from `levelManager.ts` (already registered globally via `vitest.config.ts`'s `setupFiles: ['src/lib/game/levelManager.test-setup.ts']`, which calls `registerAllLevels()` before any test file runs — no manual registration needed in this file).

This closes the gap flagged (as minor, non-blocking) in the Wave 1 audit: no automated guard against duplicate level IDs or dangling `unlocks` references.

- [ ] **Step 1: Write the test**

Create `src/lib/game/levelRegistry.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { getAllLevels } from './levelManager'

describe('level registry structural validation', () => {
  const levels = getAllLevels()
  const ids = new Set(levels.map((level) => level.id))

  it('has no duplicate level ids', () => {
    const seen = new Set<string>()
    const duplicates: string[] = []
    for (const level of levels) {
      if (seen.has(level.id)) duplicates.push(level.id)
      seen.add(level.id)
    }
    expect(duplicates).toEqual([])
  })

  it('every unlocks target references a level that exists in the registry', () => {
    const dangling: string[] = []
    for (const level of levels) {
      for (const target of level.unlocks) {
        if (!ids.has(target)) dangling.push(`${level.id} -> ${target}`)
      }
    }
    expect(dangling).toEqual([])
  })
})
```

- [ ] **Step 2: Run it now, before Task 11's new levels exist (should already pass against the current 30 levels — this establishes the guard works before it's asked to validate new content)**

```bash
pnpm exec vitest run src/lib/game/levelRegistry.test.ts
```

Expected: PASS (2/2) against the existing 30 levels.

- [ ] **Step 3: Commit**

```bash
git add src/lib/game/levelRegistry.test.ts
git commit -m "test: guard level registry against duplicate ids and dangling unlocks"
```

---

## Task 11: The 10 `advanced` levels + Menu color + registry wiring

**Files:**
- Modify: `src/screens/Menu.svelte` (add `advanced: 'var(--orange)'` to `categoryColors` — `--orange` already exists in `src/app.css:12`, no new CSS needed)
- Modify: `src/levels/challenges/challenges-06.json` (`unlocks: []` → `unlocks: ["advanced-01"]`, chaining the new tier onto the existing final challenge)
- Create: `src/levels/advanced/advanced-01.json` through `advanced-10.json`
- Modify: `src/levels/index.ts` (import + register the 10 new files)
- Modify: `src/lib/game/levelSolvability.test.ts` (`EXPECTED_LEVEL_COUNT` 30 → 40)

**Interfaces:**
- Consumes: every `ObjectiveCheck` variant from Task 9, every verb/resource handler from Tasks 3–8, `Level`/`LevelCategory` from `objectives.ts` (Task 9 already added `'advanced'` to `LevelCategory`).

Every namespace object below lists all 15 `NamespaceState` keys explicitly (matching the existing convention in every shipped level JSON — see `workloads-01.json`/`challenges-06.json`).

- [ ] **Step 1: Add the `advanced` category color to `Menu.svelte`**

Change:

```ts
  const categoryColors: Record<string, string> = {
    basics: 'var(--green)',
    workloads: 'var(--blue)',
    config: 'var(--yellow)',
    debugging: 'var(--red)',
    challenges: 'var(--purple)',
  }
```

to:

```ts
  const categoryColors: Record<string, string> = {
    basics: 'var(--green)',
    workloads: 'var(--blue)',
    config: 'var(--yellow)',
    debugging: 'var(--red)',
    challenges: 'var(--purple)',
    advanced: 'var(--orange)',
  }
```

- [ ] **Step 2: Chain the new tier onto the existing final challenge**

In `src/levels/challenges/challenges-06.json`, change:

```json
  "unlocks": [],
```

to:

```json
  "unlocks": ["advanced-01"],
```

- [ ] **Step 3: Create `src/levels/advanced/advanced-01.json` (Run It Once — Job)**

```json
{
  "id": "advanced-01",
  "title": "Run It Once",
  "description": "Deployments run forever; sometimes you just need a task to run once and finish. Create a Job named 'cleanup-job' using the image 'busybox'.",
  "category": "advanced",
  "difficulty": 1,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "Job 'cleanup-job' has completed", "check": { "type": "jobStatus", "namespace": "default", "name": "cleanup-job", "status": "Complete" } }
  ],
  "hints": [
    "kubectl create job cleanup-job --image=busybox"
  ],
  "maxCommands": 2,
  "unlocks": ["advanced-02"],
  "concepts": ["jobs", "run-to-completion workloads", "kubectl create job"]
}
```

- [ ] **Step 4: Create `src/levels/advanced/advanced-02.json` (On a Schedule — CronJob)**

```json
{
  "id": "advanced-02",
  "title": "On a Schedule",
  "description": "A CronJob runs a Job on a recurring schedule, just like cron. Create a CronJob named 'nightly-backup' using the image 'backup-agent:latest' on the schedule '0 2 * * *' (2am daily).",
  "category": "advanced",
  "difficulty": 1,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "CronJob 'nightly-backup' exists in default namespace", "check": { "type": "resourceExists", "namespace": "default", "resource": "cronjobs", "name": "nightly-backup" } }
  ],
  "hints": [
    "kubectl create cronjob nightly-backup --image=backup-agent:latest --schedule=\"0 2 * * *\""
  ],
  "maxCommands": 2,
  "unlocks": ["advanced-03"],
  "concepts": ["cronjobs", "scheduled workloads", "kubectl create cronjob"]
}
```

- [ ] **Step 5: Create `src/levels/advanced/advanced-03.json` (One Per Node — DaemonSet)**

```json
{
  "id": "advanced-03",
  "title": "One Per Node",
  "description": "A DaemonSet ensures one copy of a pod runs on every node — ideal for log collectors and monitoring agents. Apply the provided DaemonSet manifest to deploy 'log-agent'.",
  "category": "advanced",
  "difficulty": 2,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "DaemonSet 'log-agent' exists in default namespace", "check": { "type": "resourceExists", "namespace": "default", "resource": "daemonsets", "name": "log-agent" } }
  ],
  "hints": [
    "kubectl apply -f daemonset.yaml"
  ],
  "maxCommands": 2,
  "unlocks": ["advanced-04"],
  "concepts": ["daemonsets", "one-pod-per-node", "kubectl apply -f"],
  "manifests": {
    "daemonset.yaml": "apiVersion: apps/v1\nkind: DaemonSet\nmetadata:\n  name: log-agent\n  labels:\n    app: log-agent\nspec:\n  selector:\n    matchLabels:\n      app: log-agent\n  template:\n    metadata:\n      labels:\n        app: log-agent\n    spec:\n      containers:\n      - name: log-agent\n        image: fluentd:latest\n"
  }
}
```

- [ ] **Step 6: Create `src/levels/advanced/advanced-04.json` (Stable Identity — StatefulSet)**

```json
{
  "id": "advanced-04",
  "title": "Stable Identity",
  "description": "A StatefulSet gives pods stable, unique identities — needed for databases and anything that can't be interchangeable. Apply the provided manifest to deploy the 'db' StatefulSet.",
  "category": "advanced",
  "difficulty": 2,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "StatefulSet 'db' exists in default namespace", "check": { "type": "resourceExists", "namespace": "default", "resource": "statefulsets", "name": "db" } }
  ],
  "hints": [
    "kubectl apply -f statefulset.yaml"
  ],
  "maxCommands": 2,
  "unlocks": ["advanced-05"],
  "concepts": ["statefulsets", "stable network identity", "kubectl apply -f"],
  "manifests": {
    "statefulset.yaml": "apiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: db\n  labels:\n    app: db\nspec:\n  serviceName: db\n  replicas: 3\n  selector:\n    matchLabels:\n      app: db\n  template:\n    metadata:\n      labels:\n        app: db\n    spec:\n      containers:\n      - name: db\n        image: postgres:16\n"
  }
}
```

- [ ] **Step 7: Create `src/levels/advanced/advanced-05.json` (Mind Your Limits — resources)**

```json
{
  "id": "advanced-05",
  "title": "Mind Your Limits",
  "description": "Unbounded pods can starve their neighbors. Set CPU/memory requests and limits on the existing 'web' deployment: requests cpu=100m,memory=128Mi and limits cpu=200m,memory=256Mi.",
  "category": "advanced",
  "difficulty": 2,
  "initialState": {
    "namespaces": {
      "default": {
        "pods": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {},
        "deployments": { "web": { "name": "web", "namespace": "default", "image": "nginx:latest", "replicas": 1, "selector": { "app": "web" }, "labels": { "app": "web" }, "strategy": "RollingUpdate" } }
      },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "Deployment 'web' has resource requests and limits configured", "check": { "type": "deploymentResourcesConfigured", "namespace": "default", "name": "web", "requests": { "cpu": "100m", "memory": "128Mi" }, "limits": { "cpu": "200m", "memory": "256Mi" } } }
  ],
  "hints": [
    "kubectl set resources deployment web --requests=cpu=100m,memory=128Mi --limits=cpu=200m,memory=256Mi"
  ],
  "maxCommands": 2,
  "unlocks": ["advanced-06"],
  "concepts": ["resource requests", "resource limits", "kubectl set resources"]
}
```

- [ ] **Step 8: Create `src/levels/advanced/advanced-06.json` (Are You Ready — probes)**

```json
{
  "id": "advanced-06",
  "title": "Are You Ready",
  "description": "Liveness and readiness probes let Kubernetes know if your app is alive and ready for traffic. Apply the provided manifest to deploy 'webapp' with both probes configured.",
  "category": "advanced",
  "difficulty": 2,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "Deployment 'webapp' has liveness and readiness probes configured", "check": { "type": "deploymentProbesConfigured", "namespace": "default", "name": "webapp", "hasLiveness": true, "hasReadiness": true } }
  ],
  "hints": [
    "kubectl apply -f webapp.yaml"
  ],
  "maxCommands": 2,
  "unlocks": ["advanced-07"],
  "concepts": ["liveness probes", "readiness probes", "kubectl apply -f"],
  "manifests": {
    "webapp.yaml": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: webapp\n  labels:\n    app: webapp\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: webapp\n  template:\n    metadata:\n      labels:\n        app: webapp\n    spec:\n      containers:\n      - name: webapp\n        image: webapp:1.0\n        livenessProbe:\n          httpGet:\n            path: /healthz\n          initialDelaySeconds: 15\n        readinessProbe:\n          httpGet:\n            path: /ready\n          initialDelaySeconds: 5\n"
  }
}
```

- [ ] **Step 9: Create `src/levels/advanced/advanced-07.json` (Scale With Demand — HPA)**

```json
{
  "id": "advanced-07",
  "title": "Scale With Demand",
  "description": "A HorizontalPodAutoscaler adjusts replica count automatically based on load. Autoscale the existing 'api' deployment between 2 and 6 replicas, targeting 75% CPU.",
  "category": "advanced",
  "difficulty": 2,
  "initialState": {
    "namespaces": {
      "default": {
        "pods": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {},
        "deployments": { "api": { "name": "api", "namespace": "default", "image": "api:1.0", "replicas": 2, "selector": { "app": "api" }, "labels": { "app": "api" }, "strategy": "RollingUpdate" } }
      },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "HPA 'api' targets deployment 'api' with min 2 / max 6 replicas", "check": { "type": "hpaConfigured", "namespace": "default", "name": "api", "targetName": "api", "minReplicas": 2, "maxReplicas": 6 } }
  ],
  "hints": [
    "kubectl autoscale deployment api --min=2 --max=6 --cpu-percent=75"
  ],
  "maxCommands": 2,
  "unlocks": ["advanced-08"],
  "concepts": ["horizontal pod autoscaler", "kubectl autoscale"]
}
```

- [ ] **Step 10: Create `src/levels/advanced/advanced-08.json` (Who Can Do What — RBAC)**

```json
{
  "id": "advanced-08",
  "title": "Who Can Do What",
  "description": "RBAC controls who can do what in a cluster. Apply the provided Role and RoleBinding to grant 'jane' permission to get and list pods, then verify it with kubectl auth can-i.",
  "category": "advanced",
  "difficulty": 2,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "jane can get pods in default namespace", "check": { "type": "rbacCanI", "namespace": "default", "verb": "get", "resource": "pods", "subject": "jane", "expected": true } }
  ],
  "hints": [
    "kubectl apply -f role.yaml",
    "kubectl apply -f rolebinding.yaml",
    "kubectl auth can-i get pods --as=jane"
  ],
  "maxCommands": 4,
  "unlocks": ["advanced-09"],
  "concepts": ["rbac", "roles", "rolebindings", "kubectl auth can-i"],
  "manifests": {
    "role.yaml": "apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: pod-reader\nrules:\n- resources: [\"pods\"]\n  verbs: [\"get\", \"list\"]\n",
    "rolebinding.yaml": "apiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: read-pods-binding\nsubjects:\n- kind: User\n  name: jane\nroleRef:\n  kind: Role\n  name: pod-reader\n"
  }
}
```

- [ ] **Step 11: Create `src/levels/advanced/advanced-09.json` (Default Deny — NetworkPolicy)**

```json
{
  "id": "advanced-09",
  "title": "Default Deny",
  "description": "By default, all pods accept traffic from anywhere. Apply a default-deny NetworkPolicy, then a second policy that allows traffic to 'backend'-labeled pods only from 'frontend'-labeled pods.",
  "category": "advanced",
  "difficulty": 3,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} }
    },
    "currentNamespace": "default",
    "time": 0
  },
  "objectives": [
    { "description": "NetworkPolicy 'default-deny' blocks all ingress by default", "check": { "type": "networkPolicyDefaultDeny", "namespace": "default", "name": "default-deny" } },
    { "description": "NetworkPolicy 'allow-frontend' allows ingress from app=frontend", "check": { "type": "networkPolicyAllowsFrom", "namespace": "default", "name": "allow-frontend", "fromSelector": { "app": "frontend" } } }
  ],
  "hints": [
    "kubectl apply -f default-deny.yaml",
    "kubectl apply -f allow-frontend.yaml"
  ],
  "maxCommands": 3,
  "unlocks": ["advanced-10"],
  "concepts": ["networkpolicy", "default deny", "pod-to-pod traffic rules"],
  "manifests": {
    "default-deny.yaml": "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: default-deny\nspec:\n  podSelector: {}\n  policyTypes:\n  - Ingress\n",
    "allow-frontend.yaml": "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: allow-frontend\nspec:\n  podSelector:\n    matchLabels:\n      app: backend\n  policyTypes:\n  - Ingress\n  ingress:\n  - from:\n    - podSelector:\n        matchLabels:\n          app: frontend\n"
  }
}
```

- [ ] **Step 12: Create `src/levels/advanced/advanced-10.json` (Cluster Architect — capstone)**

```json
{
  "id": "advanced-10",
  "title": "Cluster Architect",
  "description": "Bring it all together in the 'ops' namespace: run a one-off cleanup Job, autoscale the existing 'worker' deployment, grant 'ops-bot' read access to pods via RBAC, and lock down ingress with a default-deny NetworkPolicy.",
  "category": "advanced",
  "difficulty": 3,
  "initialState": {
    "namespaces": {
      "default": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "kube-system": { "pods": {}, "deployments": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {} },
      "ops": {
        "pods": {}, "replicasets": {}, "services": {}, "configmaps": {}, "secrets": {}, "ingresses": {}, "jobs": {}, "cronjobs": {}, "daemonsets": {}, "statefulsets": {}, "hpas": {}, "roles": {}, "rolebindings": {}, "networkpolicies": {},
        "deployments": { "worker": { "name": "worker", "namespace": "ops", "image": "worker:1.0", "replicas": 1, "selector": { "app": "worker" }, "labels": { "app": "worker" }, "strategy": "RollingUpdate" } }
      }
    },
    "currentNamespace": "ops",
    "time": 0
  },
  "objectives": [
    { "description": "Job 'cleanup' has completed", "check": { "type": "jobStatus", "namespace": "ops", "name": "cleanup", "status": "Complete" } },
    { "description": "HPA 'worker' targets deployment 'worker' with min 1 / max 4 replicas", "check": { "type": "hpaConfigured", "namespace": "ops", "name": "worker", "targetName": "worker", "minReplicas": 1, "maxReplicas": 4 } },
    { "description": "ops-bot can get pods in the ops namespace", "check": { "type": "rbacCanI", "namespace": "ops", "verb": "get", "resource": "pods", "subject": "ops-bot", "expected": true } },
    { "description": "NetworkPolicy 'deny-all' blocks all ingress by default", "check": { "type": "networkPolicyDefaultDeny", "namespace": "ops", "name": "deny-all" } }
  ],
  "hints": [
    "kubectl create job cleanup --image=busybox",
    "kubectl autoscale deployment worker --min=1 --max=4 --cpu-percent=80",
    "kubectl apply -f role.yaml",
    "kubectl apply -f rolebinding.yaml",
    "kubectl apply -f deny-all.yaml"
  ],
  "maxCommands": 6,
  "unlocks": [],
  "concepts": ["jobs", "hpa", "rbac", "networkpolicy", "capstone"],
  "manifests": {
    "role.yaml": "apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: viewer\nrules:\n- resources: [\"pods\"]\n  verbs: [\"get\", \"list\"]\n",
    "rolebinding.yaml": "apiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: ops-bot-binding\nsubjects:\n- kind: User\n  name: ops-bot\nroleRef:\n  kind: Role\n  name: viewer\n",
    "deny-all.yaml": "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: deny-all\nspec:\n  podSelector: {}\n  policyTypes:\n  - Ingress\n"
  }
}
```

- [ ] **Step 13: Wire the 10 new levels into `src/levels/index.ts`**

Add the 10 imports after the `challenges06` import:

```ts
import advanced01 from './advanced/advanced-01.json'
import advanced02 from './advanced/advanced-02.json'
import advanced03 from './advanced/advanced-03.json'
import advanced04 from './advanced/advanced-04.json'
import advanced05 from './advanced/advanced-05.json'
import advanced06 from './advanced/advanced-06.json'
import advanced07 from './advanced/advanced-07.json'
import advanced08 from './advanced/advanced-08.json'
import advanced09 from './advanced/advanced-09.json'
import advanced10 from './advanced/advanced-10.json'
```

Add the 10 entries to `ALL_LEVELS`, right after `challenges06 as unknown as Level,`:

```ts
  advanced01 as unknown as Level,
  advanced02 as unknown as Level,
  advanced03 as unknown as Level,
  advanced04 as unknown as Level,
  advanced05 as unknown as Level,
  advanced06 as unknown as Level,
  advanced07 as unknown as Level,
  advanced08 as unknown as Level,
  advanced09 as unknown as Level,
  advanced10 as unknown as Level,
```

- [ ] **Step 14: Bump `EXPECTED_LEVEL_COUNT` in `levelSolvability.test.ts`**

Change:

```ts
const EXPECTED_LEVEL_COUNT = 30
```

to:

```ts
const EXPECTED_LEVEL_COUNT = 40
```

- [ ] **Step 15: Run the full suite — this is where hint-vs-objective correctness for all 10 new levels gets verified end to end**

```bash
pnpm exec vitest run
```

Expected: all tests pass, including:
- `levelSolvability.test.ts`'s `registers all 40 shipped levels` and all 10 new `advanced-0N: following the hinted kubectl commands completes all objectives` cases
- `levelRegistry.test.ts`'s duplicate-id and dangling-unlocks checks (now covering 40 levels)
- `concepts.test.ts` (already calls `registerAllLevels()`, will pick up the new levels' `concepts` arrays automatically — no changes needed there per its existing generic design)

If any `advanced-0N` solvability test fails, the error message names the exact command and level — fix the mismatched field (JSON objective value vs. hint command output) directly in that level's JSON, don't touch the engine code from Tasks 1–9 to "make it pass."

- [ ] **Step 16: Full project verification**

```bash
pnpm check
```

Expected: no errors.

```bash
pnpm build
```

Expected: build succeeds (confirms the new JSON imports and Svelte change are production-buildable, not just test-buildable).

- [ ] **Step 17: Commit**

```bash
git add src/screens/Menu.svelte src/levels/challenges/challenges-06.json src/levels/advanced src/levels/index.ts src/lib/game/levelSolvability.test.ts
git commit -m "feat: add advanced tier — 10 new levels (jobs, cronjobs, daemonsets, statefulsets, resources, probes, hpa, rbac, networkpolicy)"
```

---

## Task 12: Push

**Files:** none (repository operation only)

- [ ] **Step 1: Push all 12 commits (2 pre-existing local commits from the prior session + this plan's ~12) to the remote**

```bash
git log origin/master..HEAD --oneline
```

Expected: shows every commit from this plan on top of the 2 pre-existing local commits (`8135ba9`, `a954e25`) that were already ahead of `origin/master` before this plan started.

```bash
git push
```

Expected: fast-forward push succeeds (branch was up to date with `origin/master` before local commits were added, per `git status` at planning time).

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** every table row (advanced-01 through advanced-10), every data model addition, every command in "Command grammar", all determinism decisions, the `levelRegistry.test.ts` gap-closure, and the `Menu.svelte` category color are each covered by a task above. The two spec gaps found (miscounted check total; missing resources/probes verification checks) are called out in Global Constraints and fixed in Task 9.

**Placeholder scan:** no "TBD"/"handle appropriately"/"similar to Task N" — every step has real, complete code or a real level JSON body.

**Type consistency check performed across tasks:**
- `handleGenericGet`/`handleGenericDelete` (Task 3) signatures match their call sites added in Tasks 3, 4 (get/delete fallback for jobs/cronjobs before Task 4's explicit create lands).
- `resolveNs` (moved in Task 2) is imported identically in `simulator.ts` and `rbac.ts` (Task 7) — same name, same signature, no drift.
- `resolveCanI` (Task 7) is called with the same 5-argument order (`state, ns, verb, resource, subject`) from both `rbac.ts`'s own `handleAuthCanI` and `levelManager.ts`'s `checkObjective` (Task 9).
- `ObjectiveCheck` field names (Task 9) match exactly what the 10 level JSON files (Task 11) use: `targetName`/`minReplicas`/`maxReplicas` for `hpaConfigured`, `fromSelector` for `networkPolicyAllowsFrom`, `hasLiveness`/`hasReadiness` for `deploymentProbesConfigured`, `requests`/`limits` (each `{cpu?, memory?}`) for `deploymentResourcesConfigured`.
- `Job.status`/`CronJob`/`HorizontalPodAutoscaler`/`Role`/`RoleBinding`/`NetworkPolicy` field names are identical between the `resources.ts` interfaces (Task 1), the handlers that construct them (Tasks 4, 5, 8), and the checks that read them (Task 9).
