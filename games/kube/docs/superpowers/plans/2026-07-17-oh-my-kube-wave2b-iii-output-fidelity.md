# oh-my-kube: Wave 2b-iii Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the generic `NAME`/`AGE`-only `get` table and raw-JSON-dump `describe` for the 9 generic-dispatch kinds (jobs, cronjobs, daemonsets, statefulsets, hpas, roles, rolebindings, networkpolicies, replicasets) with real, per-kind kubectl-shaped output, graduating each to a bespoke handler pair matching the precedent every Wave 1 kind already uses.

**Architecture:** One new file per kind-group (matching the codebase's per-resource-domain module convention), each exporting a `formatGetX`-style row builder and a `formatDescribeX` function (in `formatter.ts`, alongside the existing bespoke ones), wired into `simulator.ts`'s `get`/`describe` dispatch with explicit `if` branches replacing the generic fallback for that kind. `delete` stays on `handleGenericDelete` for all 9 (per spec) — only its success message gets a singular-kind+group fix.

**Tech Stack:** TypeScript, Vitest, pnpm.

## Global Constraints

- No semicolons, single quotes, 2-space indent.
- Columns/field names are real kubectl vocabulary; VALUES that this engine's existing determinism decisions make impossible to compute honestly render a documented constant (not invented data) — see the spec for the exact list per kind.
- `delete` routing is UNCHANGED for all 9 kinds (still `handleGenericDelete`) — only its output message format changes in Task 6.
- No level JSON changes — confirmed safe in the spec's risk check; re-verify empirically via `levelSolvability.test.ts` in Task 7, don't just assume.

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-kube/docs/superpowers/specs/2026-07-17-oh-my-kube-wave2b-iii-output-fidelity-design.md`

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-kube` first.

---

## Task 1: Jobs + CronJobs — real `get`/`describe`

**Files:**
- Create: `src/lib/engine/jobsFormat.ts`
- Modify: `src/lib/engine/formatter.ts` (add `formatDescribeJob`, `formatDescribeCronJob`)
- Modify: `src/lib/engine/simulator.ts` (wire `get`/`describe` for `jobs`/`cronjobs`, remove them from generic dispatch)
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`:

```ts

describe('applyCommand — real Job/CronJob get and describe output', () => {
  it('get jobs shows COMPLETIONS/DURATION/AGE columns', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    state = run(state, 'kubectl create namespace unrelated').state
    const result = run(state, 'kubectl get jobs')
    expect(result.output).toContain('COMPLETIONS')
    expect(result.output).toContain('DURATION')
    expect(result.output).toContain('1/1')
    expect(result.output).toContain('30s')
  })

  it('describe job shows real field names, not a raw JSON dump', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    const result = run(state, 'kubectl describe job cleanup')
    expect(result.output).toContain('Completions:')
    expect(result.output).not.toContain('"labels":')
  })

  it('get cronjobs shows SCHEDULE/SUSPEND/ACTIVE columns', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create cronjob nightly --image=backup:latest --schedule="0 2 * * *"').state
    const result = run(state, 'kubectl get cronjobs')
    expect(result.output).toContain('SCHEDULE')
    expect(result.output).toContain('0 2 * * *')
    expect(result.output).toContain('False')
  })

  it('describe cronjob shows the schedule as a real field', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create cronjob nightly --image=backup:latest --schedule="0 2 * * *"').state
    const result = run(state, 'kubectl describe cronjob nightly')
    expect(result.output).toContain('Schedule:')
    expect(result.output).toContain('0 2 * * *')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

- [ ] **Step 3: Create `src/lib/engine/jobsFormat.ts`**

```ts
import type { Job, CronJob } from './resources'
import { formatAge } from './formatter'

export function formatJobRow(job: Job, clusterTime: number): Record<string, string> {
  const completions = job.status === 'Complete' ? job.completions : 0
  return {
    NAME: job.name,
    COMPLETIONS: `${completions}/${job.completions}`,
    DURATION: '0s',
    AGE: formatAge(clusterTime - job.createdAt),
  }
}

export function formatCronJobRow(cronjob: CronJob, clusterTime: number): Record<string, string> {
  return {
    NAME: cronjob.name,
    SCHEDULE: cronjob.schedule,
    SUSPEND: 'False',
    ACTIVE: '0',
    'LAST SCHEDULE': '<none>',
    AGE: formatAge(clusterTime - cronjob.createdAt),
  }
}
```

- [ ] **Step 4: Add `formatDescribeJob`/`formatDescribeCronJob` to `formatter.ts`**

Add after the existing `formatDescribeIngress`:

```ts
/**
 * DURATION is always 0s: this engine's Jobs complete instantly on creation
 * (a deliberate determinism decision), so there is no real elapsed runtime
 * to report — see Wave 2a spec's "Determinism decisions".
 */
export function formatDescribeJob(job: Job): string {
  const labels = Object.entries(job.labels).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:         ${job.name}`,
    `Namespace:    ${job.namespace}`,
    `Labels:       ${labels}`,
    `Image:        ${job.image}`,
    `Status:       ${job.status}`,
    `Completions:  ${job.completions}`,
    `Duration:     0s`,
  ].join('\n')
}

export function formatDescribeCronJob(cronjob: CronJob): string {
  const labels = Object.entries(cronjob.labels).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:         ${cronjob.name}`,
    `Namespace:    ${cronjob.namespace}`,
    `Labels:       ${labels}`,
    `Image:        ${cronjob.image}`,
    `Schedule:     ${cronjob.schedule}`,
    `Suspend:      False`,
    `Active Jobs:  <none>`,
  ].join('\n')
}
```

(Add `Job, CronJob` to `formatter.ts`'s existing type import from `./resources` if not already present.)

- [ ] **Step 5: Wire into `simulator.ts`**

Add imports:

```ts
import { formatJobRow, formatCronJobRow } from './jobsFormat'
```

Add `formatDescribeJob, formatDescribeCronJob` to the existing `formatter` import.

Remove `'jobs'` and `'cronjobs'` from `GENERIC_DISPATCH_RESOURCES`:

```ts
const GENERIC_DISPATCH_RESOURCES = new Set([
  'daemonsets', 'statefulsets', 'hpas', 'roles', 'rolebindings', 'networkpolicies', 'replicasets',
])
```

(Tasks 2-5 will remove the rest of this set's members as each kind graduates; by Task 5 it should be reduced to empty and the whole generic-`get`/`describe` mechanism removed in Task 6 — `handleGenericDelete` and `apiGroupSuffix` stay, `handleGenericGet` and the `describe` default branch's generic path go away.)

Add to the `'get'` case, before the `GENERIC_DISPATCH_RESOURCES` fallback:

```ts
      if (resource === 'jobs') {
        const list = Object.values(state.namespaces[ns].jobs)
        if (cmd.name) {
          const job = state.namespaces[ns].jobs[cmd.name]
          if (!job) return { state, output: `Error from server (NotFound): jobs.batch "${cmd.name}" not found`, error: true }
          return { state, output: formatGetTable([formatJobRow(job, state.time)], ['NAME', 'COMPLETIONS', 'DURATION', 'AGE']) }
        }
        if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }
        return { state, output: formatGetTable(list.map((j) => formatJobRow(j, state.time)), ['NAME', 'COMPLETIONS', 'DURATION', 'AGE']) }
      }
      if (resource === 'cronjobs') {
        const list = Object.values(state.namespaces[ns].cronjobs)
        if (cmd.name) {
          const cj = state.namespaces[ns].cronjobs[cmd.name]
          if (!cj) return { state, output: `Error from server (NotFound): cronjobs.batch "${cmd.name}" not found`, error: true }
          return { state, output: formatGetTable([formatCronJobRow(cj, state.time)], ['NAME', 'SCHEDULE', 'SUSPEND', 'ACTIVE', 'LAST SCHEDULE', 'AGE']) }
        }
        if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }
        return { state, output: formatGetTable(list.map((cj) => formatCronJobRow(cj, state.time)), ['NAME', 'SCHEDULE', 'SUSPEND', 'ACTIVE', 'LAST SCHEDULE', 'AGE']) }
      }
```

Add to `handleDescribe`'s `switch (resource)`, as new cases before `default:`:

```ts
    case 'jobs': {
      const job = state.namespaces[ns].jobs[name]
      if (!job) return { state, output: `Error from server (NotFound): jobs.batch "${name}" not found`, error: true }
      return { state, output: formatDescribeJob(job) }
    }
    case 'cronjobs': {
      const cj = state.namespaces[ns].cronjobs[name]
      if (!cj) return { state, output: `Error from server (NotFound): cronjobs.batch "${name}" not found`, error: true }
      return { state, output: formatDescribeCronJob(cj) }
    }
```

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

Expected: PASS. `pnpm check` should show 0 errors (this task doesn't remove any interface, just adds new functions).

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/jobsFormat.ts src/lib/engine/formatter.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: real kubectl-shaped get/describe output for Jobs and CronJobs"
```

---

## Task 2: DaemonSets + StatefulSets — real `get`/`describe`

**Files:**
- Create: `src/lib/engine/workloadsFormat.ts`
- Modify: `src/lib/engine/formatter.ts` (add `formatDescribeDaemonSet`, `formatDescribeStatefulSet`)
- Modify: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts

describe('applyCommand — real DaemonSet/StatefulSet get and describe output', () => {
  function applyDaemonSetFixture(state) {
    return run(state, 'kubectl apply -f daemonset.yaml').state
  }

  it('get daemonsets shows DESIRED/CURRENT/READY/NODE SELECTOR columns', () => {
    const parsed = parseCommand('kubectl apply -f daemonset.yaml')
    const result = applyCommand(createClusterState(), parsed, {
      'daemonset.yaml': [
        'apiVersion: apps/v1', 'kind: DaemonSet', 'metadata:', '  name: log-agent',
        'spec:', '  template:', '    spec:', '      containers:', '      - name: log-agent', '        image: fluentd:latest', '',
      ].join('\n'),
    })
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'daemonsets', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('DESIRED')
    expect(getResult.output).toContain('NODE SELECTOR')
    expect(getResult.output).toContain('<none>')
  })

  it('describe daemonset shows real field names', () => {
    const parsed = parseCommand('kubectl apply -f daemonset.yaml')
    const result = applyCommand(createClusterState(), parsed, {
      'daemonset.yaml': [
        'apiVersion: apps/v1', 'kind: DaemonSet', 'metadata:', '  name: log-agent',
        'spec:', '  template:', '    spec:', '      containers:', '      - name: log-agent', '        image: fluentd:latest', '',
      ].join('\n'),
    })
    const describeResult = applyCommand(result.state, { verb: 'describe', resource: 'daemonset', name: 'log-agent', flags: {}, args: [] })
    expect(describeResult.output).toContain('Image:')
    expect(describeResult.output).not.toContain('"selector":')
  })

  it('get statefulsets shows READY column', () => {
    const parsed = parseCommand('kubectl apply -f sts.yaml')
    const result = applyCommand(createClusterState(), parsed, {
      'sts.yaml': [
        'apiVersion: apps/v1', 'kind: StatefulSet', 'metadata:', '  name: db',
        'spec:', '  serviceName: db', '  replicas: 3',
        '  template:', '    spec:', '      containers:', '      - name: db', '        image: postgres:16', '',
      ].join('\n'),
    })
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'statefulsets', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('READY')
    expect(getResult.output).toContain('3/3')
  })
})
```

(This test block needs `parseCommand` and `applyCommand` imported directly — check the top of `simulatorAdvanced.test.ts`, they should already be imported since other blocks in the file use them.)

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

- [ ] **Step 3: Create `src/lib/engine/workloadsFormat.ts`**

```ts
import type { DaemonSet, StatefulSet } from './resources'
import { formatAge } from './formatter'

/**
 * DESIRED/CURRENT/READY/UP-TO-DATE/AVAILABLE are always 1: this engine
 * doesn't model multi-node topology, so a DaemonSet is a single conceptual
 * object rather than one-pod-per-node — see Wave 2a spec's "explicitly out
 * of scope". NODE SELECTOR is always <none> since node-level targeting
 * isn't modeled at all.
 */
export function formatDaemonSetRow(ds: DaemonSet, clusterTime: number): Record<string, string> {
  return {
    NAME: ds.name,
    DESIRED: '1',
    CURRENT: '1',
    READY: '1',
    'UP-TO-DATE': '1',
    AVAILABLE: '1',
    'NODE SELECTOR': '<none>',
    AGE: formatAge(clusterTime - ds.createdAt),
  }
}

/**
 * READY is always replicas/replicas: this engine's StatefulSets, unlike
 * Deployments, have no linked Pod objects to count real readiness from.
 */
export function formatStatefulSetRow(sts: StatefulSet, clusterTime: number): Record<string, string> {
  return {
    NAME: sts.name,
    READY: `${sts.replicas}/${sts.replicas}`,
    AGE: formatAge(clusterTime - sts.createdAt),
  }
}
```

- [ ] **Step 4: Add describe functions to `formatter.ts`**

```ts
export function formatDescribeDaemonSet(ds: DaemonSet): string {
  const labels = Object.entries(ds.labels).map(([k, v]) => `${k}=${v}`).join(',')
  const selector = Object.entries(ds.selector).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:           ${ds.name}`,
    `Namespace:      ${ds.namespace}`,
    `Labels:         ${labels}`,
    `Selector:       ${selector}`,
    `Image:          ${ds.image}`,
    `Node-Selector:  <none>`,
  ].join('\n')
}

export function formatDescribeStatefulSet(sts: StatefulSet): string {
  const labels = Object.entries(sts.labels).map(([k, v]) => `${k}=${v}`).join(',')
  const selector = Object.entries(sts.selector).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:          ${sts.name}`,
    `Namespace:     ${sts.namespace}`,
    `Labels:        ${labels}`,
    `Selector:      ${selector}`,
    `Service Name:  ${sts.serviceName}`,
    `Replicas:      ${sts.replicas} desired | ${sts.replicas} total`,
    `Image:         ${sts.image}`,
  ].join('\n')
}
```

(Add `DaemonSet, StatefulSet` to `formatter.ts`'s type import from `./resources`.)

- [ ] **Step 5: Wire into `simulator.ts`**

Remove `'daemonsets'`, `'statefulsets'` from `GENERIC_DISPATCH_RESOURCES`. Add the import, the `get` branches (same shape as Task 1's, using `formatDaemonSetRow`/`formatStatefulSetRow` with columns `['NAME', 'DESIRED', 'CURRENT', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'NODE SELECTOR', 'AGE']` for daemonsets and `['NAME', 'READY', 'AGE']` for statefulsets), and the `describe` cases (NotFound messages: `daemonsets.apps "${name}" not found`, `statefulsets.apps "${name}" not found`).

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/workloadsFormat.ts src/lib/engine/formatter.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: real kubectl-shaped get/describe output for DaemonSets and StatefulSets"
```

---

## Task 3: HorizontalPodAutoscaler — real `get`/`describe`

**Files:**
- Create: `src/lib/engine/autoscalingFormat.ts`
- Modify: `src/lib/engine/formatter.ts` (add `formatDescribeHpa`)
- Modify: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:** `formatHpaRow`/`formatDescribeHpa` need the target Deployment's current `replicas` — read directly from `state.namespaces[ns].deployments[hpa.targetName]` at the call site in `simulator.ts` (matching how `handleGetDeployments` already cross-references Pods), passing it in as a parameter rather than having the formatter reach into `state` itself (keeps the formatter pure).

- [ ] **Step 1: Write the failing tests**

```ts

describe('applyCommand — real HPA get and describe output', () => {
  it('get hpa shows REFERENCE/TARGETS/MINPODS/MAXPODS/REPLICAS columns', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0 --replicas=2').state
    state = run(state, 'kubectl autoscale deployment api --min=2 --max=6 --cpu-percent=75').state
    const result = run(state, 'kubectl get hpa')
    expect(result.output).toContain('Deployment/api')
    expect(result.output).toContain('<unknown>/75%')
    expect(result.output).toContain('REPLICAS')
  })

  it('describe hpa shows real field names, not targetCPUPercent', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0').state
    state = run(state, 'kubectl autoscale deployment api --min=1 --max=3 --cpu-percent=50').state
    const result = run(state, 'kubectl describe hpa api')
    expect(result.output).toContain('Min replicas:')
    expect(result.output).not.toContain('targetCPUPercent')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

- [ ] **Step 3: Create `src/lib/engine/autoscalingFormat.ts`**

```ts
import type { HorizontalPodAutoscaler } from './resources'
import { formatAge } from './formatter'

/**
 * TARGETS is authentically "<unknown>/X%" — this is not a placeholder, it's
 * exactly what real kubectl shows when the metrics pipeline isn't reporting
 * current usage, which is this engine's actual situation (no live metrics
 * simulated).
 */
export function formatHpaRow(hpa: HorizontalPodAutoscaler, targetReplicas: number, clusterTime: number): Record<string, string> {
  return {
    NAME: hpa.name,
    REFERENCE: `Deployment/${hpa.targetName}`,
    TARGETS: `<unknown>/${hpa.targetCPUPercent}%`,
    MINPODS: String(hpa.minReplicas),
    MAXPODS: String(hpa.maxReplicas),
    REPLICAS: String(targetReplicas),
    AGE: formatAge(clusterTime - hpa.createdAt),
  }
}
```

- [ ] **Step 4: Add `formatDescribeHpa` to `formatter.ts`**

```ts
export function formatDescribeHpa(hpa: HorizontalPodAutoscaler): string {
  return [
    `Name:                      ${hpa.name}`,
    `Namespace:                 ${hpa.namespace}`,
    `Reference:                 Deployment/${hpa.targetName}`,
    `Min replicas:              ${hpa.minReplicas}`,
    `Max replicas:              ${hpa.maxReplicas}`,
    `Target CPU utilization:    ${hpa.targetCPUPercent}%`,
  ].join('\n')
}
```

(Add `HorizontalPodAutoscaler` to `formatter.ts`'s type import.)

- [ ] **Step 5: Wire into `simulator.ts`**

Remove `'hpas'` from `GENERIC_DISPATCH_RESOURCES`. Add the import. `get` branch cross-references the target deployment:

```ts
      if (resource === 'hpas') {
        const list = Object.values(state.namespaces[ns].hpas)
        const rowFor = (hpa) => formatHpaRow(hpa, state.namespaces[ns].deployments[hpa.targetName]?.replicas ?? 0, state.time)
        if (cmd.name) {
          const hpa = state.namespaces[ns].hpas[cmd.name]
          if (!hpa) return { state, output: `Error from server (NotFound): horizontalpodautoscalers.autoscaling "${cmd.name}" not found`, error: true }
          return { state, output: formatGetTable([rowFor(hpa)], ['NAME', 'REFERENCE', 'TARGETS', 'MINPODS', 'MAXPODS', 'REPLICAS', 'AGE']) }
        }
        if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }
        return { state, output: formatGetTable(list.map(rowFor), ['NAME', 'REFERENCE', 'TARGETS', 'MINPODS', 'MAXPODS', 'REPLICAS', 'AGE']) }
      }
```

`describe` case:

```ts
    case 'hpas': {
      const hpa = state.namespaces[ns].hpas[name]
      if (!hpa) return { state, output: `Error from server (NotFound): horizontalpodautoscalers.autoscaling "${name}" not found`, error: true }
      return { state, output: formatDescribeHpa(hpa) }
    }
```

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/autoscalingFormat.ts src/lib/engine/formatter.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: real kubectl-shaped get/describe output for HorizontalPodAutoscaler"
```

---

## Task 4: Roles + RoleBindings + NetworkPolicies — real `get`/`describe`

**Files:**
- Create: `src/lib/engine/rbacFormat.ts`
- Modify: `src/lib/engine/formatter.ts` (add `formatDescribeRole`, `formatDescribeRoleBinding`, `formatDescribeNetworkPolicy`)
- Modify: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:** Roles/RoleBindings use `CREATED AT` as the column header (a real, verifiable kubectl quirk for RBAC resources — not `AGE`). The VALUE still renders via `formatAge` (this engine has no real wall-clock/date system to produce a genuine ISO timestamp) — real column name, simplified value, documented explicitly.

- [ ] **Step 1: Write the failing tests**

```ts

describe('applyCommand — real Role/RoleBinding/NetworkPolicy get and describe output', () => {
  function applyRoleFixture(state) {
    const parsed = parseCommand('kubectl apply -f role.yaml')
    return applyCommand(state, parsed, {
      'role.yaml': 'apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: pod-reader\nrules:\n- resources: ["pods"]\n  verbs: ["get", "list"]\n',
    })
  }

  it('get roles shows CREATED AT instead of AGE', () => {
    const result = applyRoleFixture(createClusterState())
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'roles', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('CREATED AT')
    expect(getResult.output).not.toContain('AGE')
  })

  it('describe role shows real rule fields, not raw JSON', () => {
    const result = applyRoleFixture(createClusterState())
    const describeResult = applyCommand(result.state, { verb: 'describe', resource: 'role', name: 'pod-reader', flags: {}, args: [] })
    expect(describeResult.output).toContain('Resources')
    expect(describeResult.output).toContain('Verbs')
    expect(describeResult.output).not.toContain('"resources":')
  })

  it('get networkpolicies shows POD-SELECTOR column', () => {
    const parsed = parseCommand('kubectl apply -f np.yaml')
    const result = applyCommand(createClusterState(), parsed, {
      'np.yaml': 'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: deny-all\nspec:\n  podSelector: {}\n  policyTypes:\n  - Ingress\n',
    })
    const getResult = applyCommand(result.state, { verb: 'get', resource: 'networkpolicies', name: undefined, flags: {}, args: [] })
    expect(getResult.output).toContain('POD-SELECTOR')
    expect(getResult.output).toContain('<none>')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

- [ ] **Step 3: Create `src/lib/engine/rbacFormat.ts`**

```ts
import type { Role, RoleBinding, NetworkPolicy } from './resources'
import { formatAge } from './formatter'

/**
 * Real kubectl labels the timestamp column "CREATED AT" for RBAC resources
 * specifically, not "AGE" — a genuine, verifiable kubectl quirk matched
 * here exactly. The value itself still uses formatAge's relative-duration
 * rendering (this engine has no real date/wall-clock system to produce a
 * genuine ISO timestamp, which is what real kubectl actually puts in this
 * column) — real column name, simplified value.
 */
export function formatRoleRow(role: Role, clusterTime: number): Record<string, string> {
  return { NAME: role.name, 'CREATED AT': formatAge(clusterTime - role.createdAt) }
}

export function formatRoleBindingRow(rb: RoleBinding, clusterTime: number): Record<string, string> {
  return { NAME: rb.name, ROLE: `Role/${rb.roleName}`, 'CREATED AT': formatAge(clusterTime - rb.createdAt) }
}

function formatSelector(selector: Record<string, string>): string {
  const entries = Object.entries(selector)
  if (entries.length === 0) return '<none>'
  return entries.map(([k, v]) => `${k}=${v}`).join(',')
}

export function formatNetworkPolicyRow(np: NetworkPolicy, clusterTime: number): Record<string, string> {
  return {
    NAME: np.name,
    'POD-SELECTOR': formatSelector(np.podSelector),
    AGE: formatAge(clusterTime - np.createdAt),
  }
}
```

- [ ] **Step 4: Add describe functions to `formatter.ts`**

```ts
export function formatDescribeRole(role: Role): string {
  const ruleLines = role.rules.map((r) => `  Resources: ${r.resources.join(', ')}  Verbs: ${r.verbs.join(', ')}`)
  return [`Name:         ${role.name}`, `Namespace:    ${role.namespace}`, `PolicyRule:`, ...ruleLines].join('\n')
}

export function formatDescribeRoleBinding(rb: RoleBinding): string {
  return [
    `Name:         ${rb.name}`,
    `Namespace:    ${rb.namespace}`,
    `Role:         ${rb.roleName}`,
    `Subject:      ${rb.subject}`,
  ].join('\n')
}

export function formatDescribeNetworkPolicy(np: NetworkPolicy): string {
  const selector = Object.entries(np.podSelector).map(([k, v]) => `${k}=${v}`).join(',') || '<none>'
  const allowFromLines = np.allowFrom && np.allowFrom.length > 0
    ? np.allowFrom.map((sel) => `    From: ${Object.entries(sel).map(([k, v]) => `${k}=${v}`).join(',')}`)
    : ['    <none> (default deny)']
  return [
    `Name:          ${np.name}`,
    `Namespace:     ${np.namespace}`,
    `Pod Selector:  ${selector}`,
    `Policy Types:  ${np.policyTypes.join(', ')}`,
    `Allow Ingress From:`,
    ...allowFromLines,
  ].join('\n')
}
```

(Add `Role, RoleBinding, NetworkPolicy` to `formatter.ts`'s type import.)

- [ ] **Step 5: Wire into `simulator.ts`**

Remove `'roles'`, `'rolebindings'`, `'networkpolicies'` from `GENERIC_DISPATCH_RESOURCES`. Add the import, `get` branches (columns `['NAME', 'CREATED AT']` for roles, `['NAME', 'ROLE', 'CREATED AT']` for rolebindings, `['NAME', 'POD-SELECTOR', 'AGE']` for networkpolicies), and `describe` cases (NotFound messages: `roles.rbac.authorization.k8s.io "${name}" not found`, `rolebindings.rbac.authorization.k8s.io "${name}" not found`, `networkpolicies.networking.k8s.io "${name}" not found`).

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/rbacFormat.ts src/lib/engine/formatter.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: real kubectl-shaped get/describe output for Roles, RoleBindings, and NetworkPolicies"
```

---

## Task 5: ReplicaSets — real `get`/`describe`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (add `formatReplicaSetRow` inline or in a small new function — this is the last kind, and unlike the others it needs a live Pod cross-reference exactly like `handleGetDeployments` already does, so co-locate it near that function)
- Modify: `src/lib/engine/formatter.ts` (add `formatDescribeReplicaSet`)
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:** Unlike StatefulSets, ReplicaSets in this engine DO have real linked Pods (created via the owning Deployment's `reconcilePods`, filterable by `labels['app'] === rs.name`) — reuse the exact technique `handleGetDeployments` already uses for its own READY column.

- [ ] **Step 1: Write the failing tests**

```ts

describe('applyCommand — real ReplicaSet get and describe output (real counts, not constants)', () => {
  it('get replicasets shows real DESIRED/CURRENT/READY counts from linked pods', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest --replicas=3').state
    const result = run(state, 'kubectl get replicasets')
    expect(result.output).toContain('3')
  })

  it('describe replicaset shows real field names', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    const result = run(state, 'kubectl describe replicaset web')
    expect(result.output).toContain('Replicas:')
    expect(result.output).not.toContain('"template":')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

- [ ] **Step 3: Add `formatReplicaSetRow` directly in `simulator.ts`** (co-located with `handleGetDeployments`, since it needs the same Pod cross-reference pattern already established there — no new file needed for one function)

```ts
function formatReplicaSetRow(state: ClusterState, ns: string, rs: ReplicaSet): Record<string, string> {
  const pods = Object.values(state.namespaces[ns].pods).filter((p) => p.labels['app'] === rs.name)
  const ready = pods.filter((p) => p.ready).length
  return {
    NAME: rs.name,
    DESIRED: String(rs.replicas),
    CURRENT: String(pods.length),
    READY: String(ready),
    AGE: formatAge(state.time - rs.createdAt),
  }
}
```

(`ReplicaSet` is already imported in `simulator.ts` — confirm, don't re-add if present.)

- [ ] **Step 4: Add `formatDescribeReplicaSet` to `formatter.ts`**

```ts
export function formatDescribeReplicaSet(rs: ReplicaSet, readyCount: number): string {
  const labels = Object.entries(rs.labels).map(([k, v]) => `${k}=${v}`).join(',')
  const selector = Object.entries(rs.selector).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:         ${rs.name}`,
    `Namespace:    ${rs.namespace}`,
    `Labels:       ${labels}`,
    `Selector:     ${selector}`,
    `Replicas:     ${rs.replicas} current / ${readyCount} ready`,
    `Image:        ${rs.template.image}`,
  ].join('\n')
}
```

(Add `ReplicaSet` to `formatter.ts`'s type import.)

- [ ] **Step 5: Wire into `simulator.ts`** — remove `'replicasets'` from `GENERIC_DISPATCH_RESOURCES` (it should now be empty — confirm and note this in the report). Add `get` branch:

```ts
      if (resource === 'replicasets') {
        const list = Object.values(state.namespaces[ns].replicasets)
        if (cmd.name) {
          const rs = state.namespaces[ns].replicasets[cmd.name]
          if (!rs) return { state, output: `Error from server (NotFound): replicasets.apps "${cmd.name}" not found`, error: true }
          return { state, output: formatGetTable([formatReplicaSetRow(state, ns, rs)], ['NAME', 'DESIRED', 'CURRENT', 'READY', 'AGE']) }
        }
        if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }
        return { state, output: formatGetTable(list.map((rs) => formatReplicaSetRow(state, ns, rs)), ['NAME', 'DESIRED', 'CURRENT', 'READY', 'AGE']) }
      }
```

`describe` case:

```ts
    case 'replicasets': {
      const rs = state.namespaces[ns].replicasets[name]
      if (!rs) return { state, output: `Error from server (NotFound): replicasets.apps "${name}" not found`, error: true }
      const readyCount = Object.values(state.namespaces[ns].pods).filter((p) => p.labels['app'] === rs.name && p.ready).length
      return { state, output: formatDescribeReplicaSet(rs, readyCount) }
    }
```

- [ ] **Step 6: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts && pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/formatter.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "feat: real kubectl-shaped get/describe output for ReplicaSets with real pod-derived counts"
```

---

## Task 6: Remove dead generic code, fix `delete`'s singular-kind message

**Files:**
- Modify: `src/lib/engine/simulator.ts` (remove the now-empty `GENERIC_DISPATCH_RESOURCES` set and its `get`/`describe` fallback branches)
- Modify: `src/lib/engine/genericResource.ts` (remove `handleGenericGet`, no longer called; fix `handleGenericDelete`'s success message)
- Modify: `src/lib/engine/formatter.ts` (remove `formatDescribeGeneric`, no longer called — confirm via grep first)
- Test: `src/lib/engine/simulatorAdvanced.test.ts` (remove tests that exercised the now-deleted generic `get`/`describe` path for these 9 kinds — the bespoke tests from Tasks 1-5 already cover the same commands)

**Interfaces:** `handleGenericDelete` stays (still the real `delete` handler for all 9 kinds) but its success message changes from `${collectionKey} "${name}" deleted` (bare plural key) to use a NEW singular-kind-plus-group mapping — real kubectl's delete success uses the singular form (`job.batch "x" deleted`, not `jobs.batch "x" deleted`), matching this codebase's own convention for every bespoke-handled kind (`deployment.apps "x" deleted`, `ingress.networking.k8s.io "x" deleted`).

**Plan update (post-Task-1 emergency fix):** a `GENERIC_DELETE_RESOURCES` Set (fixed, all 9 kinds, independent of `GENERIC_DISPATCH_RESOURCES`'s shrinking membership) was introduced immediately after Task 1 landed, to stop `delete` from silently breaking for each kind as it graduated get/describe — don't reintroduce it here, it should already exist by the time this task runs. This task's job is now just: confirm `GENERIC_DISPATCH_RESOURCES` is empty (get/describe fully graduated for all 9), remove the dead generic get/describe code, and fix `handleGenericDelete`'s message.

- [ ] **Step 1: Confirm what's actually dead before deleting anything**

```bash
grep -rn "handleGenericGet\b" src/
grep -rn "formatDescribeGeneric\b" src/
grep -n "GENERIC_DISPATCH_RESOURCES\|GENERIC_DELETE_RESOURCES" src/lib/engine/simulator.ts
```

Expected: `handleGenericGet` and `formatDescribeGeneric` have zero remaining call sites (only their own definitions), `GENERIC_DISPATCH_RESOURCES` is an empty `Set([])` with its only remaining use in the `describe` default branch, and `GENERIC_DELETE_RESOURCES` already exists (from the post-Task-1 fix) with all 9 kinds, used by the `delete` case. If any of these assumptions are wrong, STOP and report — do not delete code that's still in use.

- [ ] **Step 2: Add a singular-kind-plus-group lookup to `genericResource.ts`, and use it in `handleGenericDelete`'s success message**

```ts
const SINGULAR_API_GROUP_SUFFIX: Record<string, string> = {
  jobs: 'job.batch',
  cronjobs: 'cronjob.batch',
  daemonsets: 'daemonset.apps',
  statefulsets: 'statefulset.apps',
  hpas: 'horizontalpodautoscaler.autoscaling',
  roles: 'role.rbac.authorization.k8s.io',
  rolebindings: 'rolebinding.rbac.authorization.k8s.io',
  networkpolicies: 'networkpolicy.networking.k8s.io',
  replicasets: 'replicaset.apps',
}

function singularApiGroupSuffix(kind: string): string {
  return SINGULAR_API_GROUP_SUFFIX[kind] ?? kind
}
```

Change `handleGenericDelete`'s return:

```ts
  return { state: newState, output: `${collectionKey} "${name}" deleted` }
```

to:

```ts
  return { state: newState, output: `${singularApiGroupSuffix(collectionKey)} "${name}" deleted` }
```

- [ ] **Step 3: Write a test for the fixed delete message**

Add to `simulatorAdvanced.test.ts`:

```ts
  it('delete job success message uses the singular kind name, matching every other bespoke-handled kind', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create job cleanup --image=busybox').state
    const result = run(state, 'kubectl delete job cleanup')
    expect(result.output).toBe('job.batch "cleanup" deleted')
  })
```

- [ ] **Step 4: Run it to verify it fails (RED), then confirm the fix passes (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

- [ ] **Step 5: Remove dead code**

Delete `handleGenericGet` from `genericResource.ts` (confirmed dead in Step 1). Delete `formatDescribeGeneric` from `formatter.ts` (confirmed dead in Step 1). Remove the now-empty `GENERIC_DISPATCH_RESOURCES` set and its two remaining consumers in `simulator.ts`:
- The `get` case's `if (GENERIC_DISPATCH_RESOURCES.has(resource)) return handleGenericGet(...)` line — delete it (dead, the set is empty).
- `handleDescribe`'s `default:` branch's `if (GENERIC_DISPATCH_RESOURCES.has(resource)) {...}` block — delete it, leaving `default: return { state, output: `error: describe not supported for ${resource}`, error: true }`.
- The `delete` case's `if (GENERIC_DISPATCH_RESOURCES.has(resource)) return handleGenericDelete(...)` — **keep this one**, but change the condition to a new, non-empty set naming the 9 kinds explicitly (since `GENERIC_DISPATCH_RESOURCES` is being removed as a name — call the new one `GENERIC_DELETE_RESOURCES` since delete is the only remaining generic consumer):

```ts
const GENERIC_DELETE_RESOURCES = new Set([
  'jobs', 'cronjobs', 'daemonsets', 'statefulsets', 'hpas', 'roles', 'rolebindings', 'networkpolicies', 'replicasets',
])
```

Remove any now-obsolete `simulatorAdvanced.test.ts` tests from Wave 2a/2b-i that specifically asserted on the OLD generic `get`/`describe` output shape for these 9 kinds (e.g. a bare NAME/AGE table or a raw-JSON describe dump) — those behaviors no longer exist, replaced by Tasks 1-5's bespoke tests covering the same commands with the new real output. Do NOT remove the generic `delete` tests (still accurate) or anything about the 9 kinds' NotFound-message consistency (still accurate, just now living across more call sites).

- [ ] **Step 6: Full verification**

```bash
pnpm check && pnpm exec vitest run
```

Expected: 0 errors, full suite green.

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/genericResource.ts src/lib/engine/formatter.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "refactor: remove dead generic get/describe code, fix delete's singular-kind success message"
```

---

## Task 7: Full regression check + push

**Files:** none (verification + repository operation only)

- [ ] **Step 1: Level solvability + registry guards**

```bash
pnpm exec vitest run src/lib/game/levelSolvability.test.ts src/lib/game/levelRegistry.test.ts
```

Expected: all 40 levels still solvable, registry guard clean — empirical confirmation of the spec's risk check, not an assumption.

- [ ] **Step 2: Full suite + push**

```bash
pnpm check && pnpm exec vitest run
git log origin/master..HEAD --oneline
git push
```

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** all 9 kinds' `get` columns and `describe` formats from the spec are covered, one kind-group per task, in an order with no cross-task dependencies except each task independently shrinking the same shared `GENERIC_DISPATCH_RESOURCES` set (Task 6 assumes it's empty by then — if a task is skipped or reordered, Task 6's Step 1 assumption check will catch it rather than silently deleting still-used code).

**Placeholder scan:** every step has complete, real code matching the actual current state of each file (verified live before writing this plan).

**Type consistency check:** every new `formatXRow` function takes `(item, clusterTime)` (or `(item, targetReplicas, clusterTime)` for HPA, or `(state, ns, rs)` for ReplicaSet, which uniquely needs live cross-namespace lookup) and returns `Record<string, string>`, matching `formatGetTable`'s existing `Array<Record<string, string>>` parameter shape used by every Wave 1 kind already. Every new `formatDescribeX` takes the resource object directly (plus `readyCount` for ReplicaSet) and returns `string`, matching every existing bespoke `formatDescribeX` signature in `formatter.ts`.
