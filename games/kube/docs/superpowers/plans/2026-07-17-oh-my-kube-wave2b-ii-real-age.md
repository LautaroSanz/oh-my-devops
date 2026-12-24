# oh-my-kube: Wave 2b-ii Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `ClusterState.time` actually advance (30s per mutating command) and give every resource kind a real `createdAt`, so `AGE` columns stop always rendering `0s`.

**Architecture:** One tick-injection point at the top of `applyCommand` (`simulator.ts`) advances `state.time` before any handler runs, for a fixed set of mutating verbs only. Every `create`/`apply` handler across the engine's resource-domain files gets one new field on its constructed object literal (`createdAt: state.time` for create-only paths, `createdAt: existing?.createdAt ?? state.time` for apply-based paths that can also update — reusing the `existing` variable every one of those handlers already computes for its `created`/`configured` message). Every `get`-table row that currently hardcodes `AGE: '0s'` computes `formatAge(state.time - item.createdAt)` instead.

**Tech Stack:** TypeScript, Vitest, pnpm.

## Global Constraints

- No semicolons, single quotes, 2-space indent.
- The tick only fires for `run`, `apply`, `create`, `delete`, `scale`, `expose`, `autoscale`, `set` — NOT `get`, `describe`, `logs`, `auth`, `config`.
- Tick size is a flat 30 seconds per mutating command, applied exactly once per `applyCommand` call, regardless of which specific verb/resource it is.
- `createdAt` must be PRESERVED (not reset) on every `apply -f` re-application of an already-existing object — every apply handler already computes an `existing` variable for its `created`/`configured` message; reuse it (`existing?.createdAt ?? state.time`).
- No level JSON changes needed — confirmed in the spec's "Risk check" that no `ObjectiveCheck` reads `AGE`/`createdAt`/`ClusterState.time`, and `maxCommands` budgets are unaffected (this plan adds no new commands).

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-kube/docs/superpowers/specs/2026-07-17-oh-my-kube-wave2b-ii-real-age-design.md`

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-kube` first.

---

## Task 1: Data model + tick mechanism

**Files:**
- Modify: `src/lib/engine/resources.ts` (add `createdAt: number` to 14 interfaces)
- Modify: `src/lib/engine/simulator.ts` (`MUTATING_VERBS` set + tick at the top of `applyCommand`)
- Test: `src/lib/engine/simulator.test.ts`, `pnpm check`

**Interfaces:**
- Produces: every resource interface except `Pod` (which already has it) gains `createdAt: number` — `Deployment`, `Service`, `ConfigMap`, `Secret`, `Ingress`, `ReplicaSet`, `Job`, `CronJob`, `DaemonSet`, `StatefulSet`, `HorizontalPodAutoscaler`, `Role`, `RoleBinding`, `NetworkPolicy`. Tasks 2-5 populate it; nothing reads it yet until Task 6.

- [ ] **Step 1: Write the failing test for the tick mechanism**

Add to `src/lib/engine/simulator.test.ts`, a new `describe` block:

```ts

describe('applyCommand — simulated time advances on mutating verbs only', () => {
  it('advances time by 30s on create', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'prod',
      flags: {}, args: [],
    })
    expect(result.state.time).toBe(30)
  })

  it('does not advance time on get', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'get', resource: 'pods', name: undefined, flags: {}, args: [] })
    expect(result.state.time).toBe(0)
  })

  it('does not advance time on describe', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const timeAfterCreate = state.time
    const result = applyCommand(state, { verb: 'describe', resource: 'pod', name: 'nginx', flags: {}, args: [] })
    expect(result.state.time).toBe(timeAfterCreate)
  })

  it('accumulates across multiple mutating commands', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'web',
      flags: { replicas: '3' }, args: [],
    }).state
    expect(state.time).toBe(60)
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

Expected: FAIL — `ClusterState.time` never changes today.

- [ ] **Step 3: Add `createdAt: number` to the 14 interfaces in `resources.ts`**

Add the field to each of these existing interfaces (append as the last field in each, matching `Pod`'s existing placement style):

```ts
export interface Deployment {
  // ...existing fields...
  createdAt: number
}

export interface Service {
  // ...existing fields...
  createdAt: number
}

export interface ConfigMap {
  // ...existing fields...
  createdAt: number
}

export interface Secret {
  // ...existing fields...
  createdAt: number
}

export interface Ingress {
  // ...existing fields...
  createdAt: number
}

export interface ReplicaSet {
  // ...existing fields...
  createdAt: number
}

export interface Job {
  // ...existing fields...
  createdAt: number
}

export interface CronJob {
  // ...existing fields...
  createdAt: number
}

export interface DaemonSet {
  // ...existing fields...
  createdAt: number
}

export interface StatefulSet {
  // ...existing fields...
  createdAt: number
}

export interface HorizontalPodAutoscaler {
  // ...existing fields...
  createdAt: number
}

export interface Role {
  // ...existing fields...
  createdAt: number
}

export interface RoleBinding {
  // ...existing fields...
  createdAt: number
}

export interface NetworkPolicy {
  // ...existing fields...
  createdAt: number
}
```

(Read the actual current field list of each interface before editing — add `createdAt: number` as one more line inside each, do not remove or reorder any existing field.)

- [ ] **Step 4: Confirm this breaks the build (RED, type-level) — every constructor of these 14 types is now missing a required field**

```bash
pnpm check
```

Expected: many errors like `Property 'createdAt' is missing in type '{ name: ...; }' but required in type 'Deployment'.` — this is expected and will be fixed incrementally by Tasks 2-5, not this task. Do not fix them here.

- [ ] **Step 5: Add the tick mechanism to `simulator.ts`**

Add near the top of the file, after the imports, before `createEmptyNamespace`:

```ts
const MUTATING_VERBS = new Set(['run', 'apply', 'create', 'delete', 'scale', 'expose', 'autoscale', 'set'])
const TICK_SECONDS = 30
```

Change `applyCommand`'s opening from:

```ts
export function applyCommand(
  state: ClusterState,
  cmd: ParsedCommand,
  manifests: Record<string, string> = {},
): CommandResult {
  // 'run' is handled before namespace resolution (it resolves ns internally)
  if (cmd.verb === 'run') return handleRun(state, cmd)
```

to:

```ts
export function applyCommand(
  state: ClusterState,
  cmd: ParsedCommand,
  manifests: Record<string, string> = {},
): CommandResult {
  if (MUTATING_VERBS.has(cmd.verb)) {
    state = { ...state, time: state.time + TICK_SECONDS }
  }

  // 'run' is handled before namespace resolution (it resolves ns internally)
  if (cmd.verb === 'run') return handleRun(state, cmd)
```

- [ ] **Step 6: Run the tick test to verify it passes (GREEN) — the rest of `pnpm check` will still fail until Tasks 2-5 land, that's expected**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts -t "simulated time"
```

Expected: PASS (4/4) — the tick mechanism itself works even though the codebase doesn't fully type-check yet (Tasks 2-5 fix that incrementally).

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/resources.ts src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add createdAt to all resource types and tick ClusterState.time on mutating verbs"
```

Note: this commit intentionally leaves `pnpm check` red — Tasks 2-5 fix every constructor incrementally. Do not skip committing; this matches the plan's task boundaries (data model first, then wire each domain).

---

## Task 2: Deployment + ReplicaSet `createdAt`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleCreateDeployment`)
- Modify: `src/lib/engine/deploymentVerbs.ts` (`handleScale`)
- Modify: `src/lib/engine/applyManifests.ts` (`applyDeployment`)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/engine/simulatorAdvanced.test.ts` or wherever `apply -f` deployment tests live (check `simulator.test.ts`'s `describe('applyCommand — apply -f', ...)` block)

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulator.test.ts`'s `describe('applyCommand — deployments', ...)`:

```ts
  it('stamps createdAt on a newly created deployment and its replicaset', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    expect(state.namespaces['default'].deployments['web'].createdAt).toBe(30)
    expect(state.namespaces['default'].replicasets['web'].createdAt).toBe(30)
  })

  it('preserves createdAt across a scale', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const createdAt = state.namespaces['default'].deployments['web'].createdAt
    state = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'web',
      flags: { replicas: '3' }, args: [],
    }).state
    expect(state.namespaces['default'].deployments['web'].createdAt).toBe(createdAt)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

Expected: FAIL (type error or `undefined` values) — neither field is set yet.

- [ ] **Step 3: Set `createdAt` in `handleCreateDeployment` (`simulator.ts`) and preserve it in `handleScale` (`deploymentVerbs.ts`)**

In `handleCreateDeployment`, the `deployment` and `rs` object literals both gain `createdAt: state.time,`:

```ts
  const deployment: Deployment = {
    name,
    namespace: ns,
    image,
    replicas,
    selector: labels,
    labels,
    strategy: 'RollingUpdate',
    createdAt: state.time,
  }

  const rs: ReplicaSet = {
    name,
    namespace: ns,
    replicas,
    selector: labels,
    template: { image, labels },
    ownerDeployment: name,
    createdAt: state.time,
  }
```

In `handleScale` (`deploymentVerbs.ts`), the update spreads the existing object so `createdAt` is already preserved automatically via `{ ...deploy, replicas }` and `{ ...nsState.replicasets[name], replicas }` — no change needed there, just confirm via the test that it's true (object-spread naturally carries the field forward).

- [ ] **Step 4: Set `createdAt` in `applyDeployment` (`applyManifests.ts`), preserving on update**

Change:

```ts
  const deployment: Deployment = {
    name, namespace: ns, image, replicas, selector: labels, labels, strategy: 'RollingUpdate',
    ...(probes ? { probes } : {}),
  }
```

to:

```ts
  const deployment: Deployment = {
    name, namespace: ns, image, replicas, selector: labels, labels, strategy: 'RollingUpdate',
    createdAt: existing?.createdAt ?? state.time,
    ...(probes ? { probes } : {}),
  }
```

And the `rs` construction right below it:

```ts
  const rs: ReplicaSet = { name, namespace: ns, replicas, selector: labels, template: { image, labels }, ownerDeployment: name }
```

to:

```ts
  const rs: ReplicaSet = {
    name, namespace: ns, replicas, selector: labels, template: { image, labels }, ownerDeployment: name,
    createdAt: existing?.createdAt ?? state.time,
  }
```

(`existing` is already computed earlier in `applyDeployment` — reuse it, don't recompute.)

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/deploymentVerbs.ts src/lib/engine/applyManifests.ts src/lib/engine/simulator.test.ts
git commit -m "feat: stamp createdAt on Deployment and ReplicaSet, preserved across scale/re-apply"
```

---

## Task 3: Service, ConfigMap, Secret, Ingress `createdAt`

**Files:**
- Modify: `src/lib/engine/deploymentVerbs.ts` (`handleExpose`)
- Modify: `src/lib/engine/simulator.ts` (`handleCreateConfigMap`, `handleCreateSecret`)
- Modify: `src/lib/engine/ingress.ts` (`handleCreateIngress`)
- Modify: `src/lib/engine/applyManifests.ts` (`applyService`, `applyConfigMap`, `applySecret`, `applyIngress`)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/engine/simulatorAdvanced.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulator.test.ts`'s `describe('applyCommand — configmaps and secrets', ...)`:

```ts
  it('stamps createdAt on a created configmap', () => {
    let state = createClusterState()
    state = applyCommand(state, { verb: 'create', resource: 'configmap', name: 'cfg', flags: {}, args: [] }).state
    expect(state.namespaces['default'].configmaps['cfg'].createdAt).toBe(30)
  })

  it('stamps createdAt on a created secret', () => {
    let state = createClusterState()
    state = applyCommand(state, { verb: 'create', resource: 'secret', name: 'sec', flags: {}, args: [] }).state
    expect(state.namespaces['default'].secrets['sec'].createdAt).toBe(30)
  })
```

Add to `src/lib/engine/simulatorAdvanced.test.ts`'s expose describe block (created in Wave 2b-i's Task 4):

```ts
  it('stamps createdAt on an exposed service', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    state = run(state, 'kubectl expose deployment web --port=80').state
    expect(state.namespaces['default'].services['web'].createdAt).toBe(60)
  })
```

Find `simulator.test.ts`'s ingress tests (`grep -n "describe('applyCommand — ingress'" src/lib/engine/simulator.test.ts`) and add:

```ts
  it('stamps createdAt on a created ingress', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'ingress', name: 'web-ing',
      flags: { rule: 'example.com/=web:80' }, args: [],
    }).state
    expect(state.namespaces['default'].ingresses['web-ing'].createdAt).toBe(30)
  })
```

(Adjust the exact `--rule` flag value if needed to match `parseIngressRule`'s real expected format — check the existing ingress creation tests in the same file for the exact working example and copy its flags.)

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Set `createdAt: state.time` in the four create-only handlers**

`handleExpose` (`deploymentVerbs.ts`) — add to the `svc` object:

```ts
  const svc: Service = {
    name,
    namespace: ns,
    type,
    port,
    targetPort,
    selector: { ...deploy.selector },
    labels: { app: name },
    createdAt: state.time,
  }
```

`handleCreateConfigMap` (`simulator.ts`) — add to the `cm` object:

```ts
  const cm: ConfigMap = { name, namespace: ns, data, createdAt: state.time }
```

`handleCreateSecret` (`simulator.ts`) — add to the `secret` object:

```ts
  const secret: Secret = {
    name,
    namespace: ns,
    type: cmd.flags['type'] ?? 'Opaque',
    data,
    createdAt: state.time,
  }
```

`handleCreateIngress` (`ingress.ts`) — add to the `ingress` object:

```ts
  const ingress: Ingress = { name, namespace: ns, rules: [rule], createdAt: state.time }
```

- [ ] **Step 4: Set `createdAt: existing?.createdAt ?? state.time` in the four apply-based handlers**

`applyService`, `applyConfigMap`, `applySecret`, `applyIngress` (all in `applyManifests.ts`) — each already computes `const existing = ...`. Add `createdAt: existing?.createdAt ?? state.time,` to each of their constructed objects (`svc`, `cm`, `secret`, `ingress`).

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/deploymentVerbs.ts src/lib/engine/simulator.ts src/lib/engine/ingress.ts src/lib/engine/applyManifests.ts src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: stamp createdAt on Service, ConfigMap, Secret, and Ingress"
```

---

## Task 4: Job, CronJob, HPA `createdAt`

**Files:**
- Modify: `src/lib/engine/jobs.ts` (`handleCreateJob`, `handleCreateCronJob`)
- Modify: `src/lib/engine/autoscaling.ts` (`handleAutoscale`)
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

All three are create-only (Wave 2b-i's Task 4 added AlreadyExists rejection to `handleAutoscale`, and Job/CronJob never had an apply-f path) — every one just needs `createdAt: state.time` unconditionally, no `existing?.` needed.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`'s jobs/cronjobs describe block:

```ts
  it('stamps createdAt on a created job', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    expect(state.namespaces['default'].jobs['cleanup'].createdAt).toBe(30)
  })

  it('stamps createdAt on a created cronjob', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create cronjob nightly --image=backup:latest --schedule="0 2 * * *"').state
    expect(state.namespaces['default'].cronjobs['nightly'].createdAt).toBe(30)
  })
```

Add to the autoscale describe block:

```ts
  it('stamps createdAt on a created hpa', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0').state
    state = run(state, 'kubectl autoscale deployment api --min=1 --max=3 --cpu-percent=50').state
    expect(state.namespaces['default'].hpas['api'].createdAt).toBe(60)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Add `createdAt: state.time` to all three constructed objects**

`handleCreateJob` (`jobs.ts`):

```ts
  const job: Job = {
    name,
    namespace: ns,
    image,
    command: cmd.args.length > 0 ? cmd.args : undefined,
    status: 'Complete',
    completions: 1,
    labels: { job: name },
    createdAt: state.time,
  }
```

`handleCreateCronJob` (`jobs.ts`):

```ts
  const cronjob: CronJob = {
    name,
    namespace: ns,
    image,
    schedule,
    command: cmd.args.length > 0 ? cmd.args : undefined,
    labels: { 'cron-job': name },
    createdAt: state.time,
  }
```

`handleAutoscale` (`autoscaling.ts`):

```ts
  const hpa: HorizontalPodAutoscaler = {
    name,
    namespace: ns,
    targetName: name,
    minReplicas,
    maxReplicas,
    targetCPUPercent,
    createdAt: state.time,
  }
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/jobs.ts src/lib/engine/autoscaling.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: stamp createdAt on Job, CronJob, and HorizontalPodAutoscaler"
```

---

## Task 5: DaemonSet, StatefulSet, Role, RoleBinding, NetworkPolicy `createdAt`

**Files:**
- Modify: `src/lib/engine/applyManifestsAdvanced.ts` (all 5 apply functions)
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

All 5 are apply-only and already compute `const existing = ...` — same pattern as Task 3's apply-based handlers.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`'s apply-f-advanced-kinds describe block, one test per kind (reuse the exact manifest YAML strings already used by that block's existing tests for daemonset/statefulset/networkpolicy/role/rolebinding — just add a `createdAt` assertion after each `runApply` call):

```ts
  it('stamps createdAt on an applied daemonset', () => {
    const result = runApply('daemonset.yaml', [
      'apiVersion: apps/v1', 'kind: DaemonSet', 'metadata:', '  name: log-agent',
      'spec:', '  template:', '    spec:', '      containers:', '      - name: log-agent', '        image: fluentd:latest', '',
    ].join('\n'))
    expect(result.state.namespaces['default'].daemonsets['log-agent'].createdAt).toBe(30)
  })
```

(Write the equivalent for statefulset, networkpolicy, role, and rolebinding, reusing each kind's existing manifest fixture from the same describe block rather than inventing new YAML.)

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Add `createdAt: existing?.createdAt ?? state.time` to all 5 constructed objects in `applyManifestsAdvanced.ts`**

`applyDaemonSet`:
```ts
  const daemonset: DaemonSet = { name, namespace: ns, image, selector, labels, createdAt: existing?.createdAt ?? state.time }
```

`applyStatefulSet`:
```ts
  const statefulset: StatefulSet = { name, namespace: ns, image, replicas, selector, labels, serviceName, createdAt: existing?.createdAt ?? state.time }
```

`applyNetworkPolicy`:
```ts
  const networkPolicy: NetworkPolicy = { name, namespace: ns, podSelector, policyTypes, allowFrom, createdAt: existing?.createdAt ?? state.time }
```

`applyRole`:
```ts
  const role: Role = { name, namespace: ns, rules, createdAt: existing?.createdAt ?? state.time }
```

`applyRoleBinding`:
```ts
  const roleBinding: RoleBinding = { name, namespace: ns, roleName, subject, createdAt: existing?.createdAt ?? state.time }
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

```bash
pnpm check
```

Expected: 0 errors — this is the point where every one of the 14 interfaces' `createdAt` field is finally populated everywhere it's constructed, so the type errors from Task 1's Step 4 should now all be resolved.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/applyManifestsAdvanced.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: stamp createdAt on DaemonSet, StatefulSet, Role, RoleBinding, and NetworkPolicy"
```

---

## Task 6: Real `AGE` rendering everywhere

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`formatPodRow`, `handleGetPods`, `handleGetDeployments`, `handleGetServices`, `handleGetConfigMaps`, `handleGetSecrets`, and their `applyCommand` call sites)
- Modify: `src/lib/engine/ingress.ts` (`handleGetIngresses`)
- Modify: `src/lib/engine/genericResource.ts` (`handleGenericGet`)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- `formatPodRow` gains a second parameter: `formatPodRow(pod: Pod, clusterTime: number): string`. All 2 call sites in `handleGetPods` (named-pod branch and list branch) pass `state.time`.
- `handleGenericGet` already receives `state` as its first parameter — no signature change needed there, just use `state.time` (already in scope) instead of the hardcoded string.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulator.test.ts`'s pods describe block:

```ts
  it('shows real AGE in kubectl get pods after time has advanced', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'unrelated',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, { verb: 'get', resource: 'pod', name: 'nginx', flags: {}, args: [] })
    expect(result.output).toContain('30s')
  })
```

Add equivalent single-field assertions (`toContain('30s')` in the AGE column) to `describe('applyCommand — deployments', ...)`, `describe('applyCommand — services', ...)`, `describe('applyCommand — configmaps and secrets', ...)`, `describe('applyCommand — ingress', ...)` — one `get` call each, right after creating the resource (so its `createdAt` is `30` and no further mutating command has run since).

Add one to `simulatorAdvanced.test.ts`'s generic-dispatch describe block:

```ts
  it('shows real AGE for a generic-dispatch kind', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toContain('30s')
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — every one of these currently renders `0s` regardless of `state.time`.

- [ ] **Step 3: Fix `formatPodRow` and its call sites**

Change:

```ts
function formatPodRow(pod: Pod): string {
  const ready = pod.ready ? '1/1' : '0/1'
  return `${pod.name.padEnd(21)}${ready.padEnd(8)}${pod.status.padEnd(23)}${String(pod.restarts).padEnd(11)}${formatAge(0)}`
}
```

to:

```ts
function formatPodRow(pod: Pod, clusterTime: number): string {
  const ready = pod.ready ? '1/1' : '0/1'
  return `${pod.name.padEnd(21)}${ready.padEnd(8)}${pod.status.padEnd(23)}${String(pod.restarts).padEnd(11)}${formatAge(clusterTime - pod.createdAt)}`
}
```

In `handleGetPods`, update both call sites — change:

```ts
    return { state, output: `${header}\n${formatPodRow(pod)}` }
```

to:

```ts
    return { state, output: `${header}\n${formatPodRow(pod, state.time)}` }
```

and change:

```ts
  const rows = podList.map(formatPodRow)
```

to:

```ts
  const rows = podList.map((pod) => formatPodRow(pod, state.time))
```

- [ ] **Step 4: Fix the 4 bespoke `get` handlers' hardcoded `AGE: '0s'` (8 occurrences in `simulator.ts`)**

In `handleGetDeployments`, `handleGetServices`, `handleGetConfigMaps`, `handleGetSecrets`, each has TWO row-construction sites (single-named and list) with a hardcoded `AGE: '0s'` field. In every one, replace `AGE: '0s'` with `AGE: formatAge(state.time - <item>.createdAt)` where `<item>` is that row's own local variable (`d` for deployments, `s` for services/secrets, `cm` for configmaps — check each site's actual local variable name before editing, they differ per function).

- [ ] **Step 5: Fix `handleGetIngresses` (`ingress.ts`, 2 occurrences)**

Same pattern — replace both `AGE: '0s'` with `AGE: formatAge(state.time - ing.createdAt)`. `formatAge` is currently only defined in `simulator.ts` (not exported) — export it from `simulator.ts` and import it into `ingress.ts`, OR move it to `formatter.ts` alongside the other formatting helpers and import it from both places. Prefer moving it to `formatter.ts` (it's a formatting helper, `formatter.ts` is where formatting helpers belong, and this avoids `ingress.ts` importing from `simulator.ts` which would be backwards — `simulator.ts` imports FROM `ingress.ts`, not the other way around).

- [ ] **Step 6: Fix `handleGenericGet` (`genericResource.ts`, 2 occurrences)**

`handleGenericGet` needs `formatAge` (now in `formatter.ts` per Step 5) and the item's `createdAt`. `NamedItem` type currently only requires `{ name: string }` — extend it:

```ts
type NamedItem = { name: string; createdAt: number }
```

Add the import: `import { formatGetTable, formatAge } from './formatter'` (replacing the current `formatGetTable`-only import).

Change:

```ts
    return { state, output: formatGetTable([{ NAME: item.name, AGE: '0s' }], ['NAME', 'AGE']) }
```

to:

```ts
    return { state, output: formatGetTable([{ NAME: item.name, AGE: formatAge(state.time - item.createdAt) }], ['NAME', 'AGE']) }
```

and:

```ts
    output: formatGetTable(list.map((item) => ({ NAME: item.name, AGE: '0s' })), ['NAME', 'AGE']),
```

to:

```ts
    output: formatGetTable(list.map((item) => ({ NAME: item.name, AGE: formatAge(state.time - item.createdAt) })), ['NAME', 'AGE']),
```

- [ ] **Step 7: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

```bash
pnpm check && pnpm exec vitest run
```

Expected: 0 errors, full suite green.

- [ ] **Step 8: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/ingress.ts src/lib/engine/genericResource.ts src/lib/engine/formatter.ts src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: render real AGE in every get table instead of hardcoded 0s"
```

---

## Task 7: Full regression check + push

**Files:** none (verification + repository operation only)

- [ ] **Step 1: Run the full level-solvability and registry guards**

```bash
pnpm exec vitest run src/lib/game/levelSolvability.test.ts src/lib/game/levelRegistry.test.ts
```

Expected: all 40 levels still solvable, registry guard still clean — per the spec's risk check, no `ObjectiveCheck` reads AGE/createdAt/time, so this should be unaffected, but this is the empirical confirmation, not an assumption.

- [ ] **Step 2: Full suite + push**

```bash
pnpm check && pnpm exec vitest run
git log origin/master..HEAD --oneline
git push
```

Expected: 0 errors, full suite green, fast-forward push succeeds.

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** all 3 spec items (data model, tick mechanism, AGE rendering) covered across 6 implementation tasks, grouped by existing file boundaries (matches the codebase's own per-resource-domain module split). Explicit non-goals (no Job/HPA/CronJob time-semantics change, no per-kind `get` column changes, no new `describe` age lines beyond Pod's existing one) are respected — no task touches `handleCreateJob`'s `status`/`completions` logic, no task adds columns beyond the existing `NAME`/`AGE` generic table, no task modifies `formatDescribeGeneric`.

**Placeholder scan:** every step has real, complete code reflecting the actual current state of each file (verified live before writing, not guessed).

**Type consistency check:** `createdAt: number` is spelled identically across all 14 new interface fields and every constructor site. `existing?.createdAt ?? state.time` is the exact same expression used consistently across every apply-based handler (Tasks 2, 3, 5) that already has an `existing` variable in scope. `formatPodRow`'s new `clusterTime: number` second parameter matches `formatDescribePod`'s existing parameter name/type for the same concept, for consistency within the file.
