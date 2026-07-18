# oh-my-kube: Wave 2b-i Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix five independent, low-risk engine defects/gaps found by the Wave 2b fidelity audit: a NaN-replicas bug, the inaccessible `replicasets` resource, inconsistent NotFound messages across the 8 Wave 2a resource kinds, four missing "already exists" guards, and unwired `-o yaml`/`-o json` support for `get pod`.

**Architecture:** No new files, no new abstractions. Each fix is a small, additive change to existing functions, following patterns the codebase already uses elsewhere (e.g. `handleScale`'s `isNaN` guard, `handleCreateIngress`'s AlreadyExists check).

**Tech Stack:** TypeScript, Vitest, pnpm.

## Global Constraints

- No semicolons, single quotes, 2-space indent — matches 100% of existing `src/lib/engine/*.ts`.
- Fix #4 (AlreadyExists guards) MUST be verified against `levelSolvability.test.ts` (all 40 levels) before committing — confirm no shipped level relies on silent double-create/double-expose/double-autoscale.
- Fix #2 (replicasets) intentionally does NOT add real per-kind `get` columns or bespoke `describe` formatting — it only wires the existing generic dispatch mechanism. Real fidelity for `replicasets` (and the 8 Wave 2a kinds) is out of scope, deferred to a future "Wave 2b-iii" spec.
- Fix #5 (`-o yaml`/`-o json`) is scoped to `kubectl get pod NAME -o yaml|json` only — no other resource kind, no list-form output.

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-kube/docs/superpowers/specs/2026-07-17-oh-my-kube-wave2b-i-fidelity-fixes-design.md`

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-kube` first.

---

## Task 1: Fix `handleCreateDeployment`'s unvalidated `--replicas`

**Files:**
- Modify: `src/lib/engine/simulator.ts:277-296` (`handleCreateDeployment`)
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- No signature changes — `handleCreateDeployment(state, ns, cmd)` still returns `CommandResult`.

- [ ] **Step 1: Write the failing test**

Add to `src/lib/engine/simulator.test.ts`, inside the existing `describe('applyCommand — deployments', ...)` block (find it via `grep -n "describe('applyCommand — deployments'" src/lib/engine/simulator.test.ts`), near the other `create deployment` tests:

```ts
  it('rejects a non-numeric --replicas on create', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest', replicas: 'abc' }, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.state.namespaces['default'].deployments['web']).toBeUndefined()
  })

  it('rejects a negative --replicas on create', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest', replicas: '-1' }, args: [],
    })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

Expected: FAIL — today `--replicas=abc` silently succeeds with `replicas: NaN`.

- [ ] **Step 3: Add the guard**

In `src/lib/engine/simulator.ts`, inside `handleCreateDeployment`, change:

```ts
  const replicas = parseInt(cmd.flags['replicas'] ?? '1', 10)
  const labels = { app: name }
```

to:

```ts
  const replicas = parseInt(cmd.flags['replicas'] ?? '1', 10)
  if (isNaN(replicas) || replicas < 0) {
    return {
      state,
      output: 'error: --replicas must be a non-negative integer',
      error: true,
    }
  }

  const labels = { app: name }
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

Expected: PASS, all tests in the file green (this only rejects a previously-silent-corruption input; every existing valid-`--replicas` test continues to pass unchanged).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "fix: reject non-numeric or negative --replicas on kubectl create deployment"
```

---

## Task 2: Wire up `replicasets` (get/describe/delete)

**Files:**
- Modify: `src/lib/engine/simulator.ts:74-76` (rename `ADVANCED_GENERIC_RESOURCES`, add `'replicasets'`)
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Consumes: `handleGenericGet`/`handleGenericDelete` from `genericResource.ts` (Wave 2a), `formatDescribeGeneric` from `formatter.ts` (Wave 2a) — no changes to either, `replicasets` just becomes a new caller via the same Set membership check.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`, a new `describe` block at the end of the file:

```ts

describe('applyCommand — replicasets (joins generic dispatch)', () => {
  it('lists a replicaset created as a side effect of a deployment', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest --replicas=2').state
    const result = run(state, 'kubectl get replicasets')
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('web')
  })

  it('describes a replicaset', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    const result = run(state, 'kubectl describe replicaset web')
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('web')
  })

  it('deletes a replicaset directly', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    const result = run(state, 'kubectl delete rs web')
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].replicasets['web']).toBeUndefined()
  })

  it('returns NotFound for a missing replicaset', () => {
    const state = createClusterState()
    const result = run(state, 'kubectl get replicaset ghost')
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — `replicasets` isn't in the generic-dispatch set yet, so `get`/`describe`/`delete` all fall through to their "not supported"/"No resources found" branches instead of routing to the real (already-existing) `ReplicaSet` data.

- [ ] **Step 3: Add `replicasets` to the generic-dispatch resource set, renaming it**

In `src/lib/engine/simulator.ts`, change:

```ts
// ---------------------------------------------------------------------------
// Advanced generic resource kinds
// ---------------------------------------------------------------------------

const ADVANCED_GENERIC_RESOURCES = new Set([
  'jobs', 'cronjobs', 'daemonsets', 'statefulsets', 'hpas', 'roles', 'rolebindings', 'networkpolicies',
])
```

to:

```ts
// ---------------------------------------------------------------------------
// Generic dispatch resource kinds — resource kinds whose get/delete/describe
// route through genericResource.ts's shared handlers instead of bespoke
// per-kind ones. Not just the Wave 2a "advanced" kinds any more — replicasets
// (an original Wave 1 resource that was never wired to get/describe/delete)
// joined via Wave 2b-i.
// ---------------------------------------------------------------------------

const GENERIC_DISPATCH_RESOURCES = new Set([
  'jobs', 'cronjobs', 'daemonsets', 'statefulsets', 'hpas', 'roles', 'rolebindings', 'networkpolicies',
  'replicasets',
])
```

Then update all 3 call sites in the same file — search and replace `ADVANCED_GENERIC_RESOURCES` with `GENERIC_DISPATCH_RESOURCES` (they appear in the `get` case, the `delete` case, and `handleDescribe`'s `default` branch — use `grep -n "ADVANCED_GENERIC_RESOURCES" src/lib/engine/simulator.ts` to find all 3 and confirm all are updated, none missed).

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

```bash
pnpm check
```

Expected: no errors (confirms no stale reference to the old `ADVANCED_GENERIC_RESOURCES` name remains anywhere).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "fix: wire replicasets into generic get/delete/describe dispatch"
```

---

## Task 3: Consistent API-group-suffixed NotFound messages

**Files:**
- Modify: `src/lib/engine/genericResource.ts`
- Modify: `src/lib/engine/simulator.ts` (generic `describe` branch)
- Test: `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- Produces: `apiGroupSuffix(kind: string): string`, exported from `genericResource.ts` — used by `handleGenericGet`, `handleGenericDelete`, and (imported into `simulator.ts`) the generic `describe` branch.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulatorAdvanced.test.ts`, a new `describe` block at the end:

```ts

describe('applyCommand — API-group-suffixed NotFound messages for generic-dispatch kinds', () => {
  it('get job NotFound includes the .batch suffix', () => {
    const result = run(createClusterState(), 'kubectl get job ghost')
    expect(result.output).toContain('jobs.batch "ghost" not found')
  })

  it('delete hpa NotFound includes the real plural + .autoscaling suffix', () => {
    const result = run(createClusterState(), 'kubectl delete hpa ghost')
    expect(result.output).toContain('horizontalpodautoscalers.autoscaling "ghost" not found')
  })

  it('describe role NotFound includes the .rbac.authorization.k8s.io suffix', () => {
    const result = run(createClusterState(), 'kubectl describe role ghost')
    expect(result.output).toContain('roles.rbac.authorization.k8s.io "ghost" not found')
  })

  it('get replicaset NotFound includes the .apps suffix', () => {
    const result = run(createClusterState(), 'kubectl get replicaset ghost')
    expect(result.output).toContain('replicasets.apps "ghost" not found')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL — today these messages use the bare internal key (`jobs`, `hpas`, `roles`, `replicasets`), not the real Kubernetes API-group-suffixed name.

- [ ] **Step 3: Add `apiGroupSuffix` to `genericResource.ts` and use it in both handlers**

In `src/lib/engine/genericResource.ts`, add this after the `type NamedItem = { name: string }` line:

```ts
const API_GROUP_SUFFIX: Record<string, string> = {
  jobs: 'jobs.batch',
  cronjobs: 'cronjobs.batch',
  daemonsets: 'daemonsets.apps',
  statefulsets: 'statefulsets.apps',
  hpas: 'horizontalpodautoscalers.autoscaling',
  roles: 'roles.rbac.authorization.k8s.io',
  rolebindings: 'rolebindings.rbac.authorization.k8s.io',
  networkpolicies: 'networkpolicies.networking.k8s.io',
  replicasets: 'replicasets.apps',
}

export function apiGroupSuffix(kind: string): string {
  return API_GROUP_SUFFIX[kind] ?? kind
}
```

Then update both NotFound messages in the same file. In `handleGenericGet`, change:

```ts
      return { state, output: `Error from server (NotFound): ${collectionKey} "${name}" not found`, error: true }
```

to:

```ts
      return { state, output: `Error from server (NotFound): ${apiGroupSuffix(collectionKey)} "${name}" not found`, error: true }
```

In `handleGenericDelete`, change:

```ts
  if (!collection[name]) {
    return { state, output: `Error from server (NotFound): ${collectionKey} "${name}" not found`, error: true }
  }
```

to:

```ts
  if (!collection[name]) {
    return { state, output: `Error from server (NotFound): ${apiGroupSuffix(collectionKey)} "${name}" not found`, error: true }
  }
```

- [ ] **Step 4: Use the same helper in `simulator.ts`'s generic `describe` branch**

Add `apiGroupSuffix` to the existing import from `./genericResource`:

```ts
import { handleGenericGet, handleGenericDelete, apiGroupSuffix } from './genericResource'
```

In `handleDescribe`'s `default` branch, change:

```ts
    default:
      if (GENERIC_DISPATCH_RESOURCES.has(resource)) {
        const collection = state.namespaces[ns][resource as keyof NamespaceState] as unknown as Record<string, Record<string, unknown>>
        const item = collection[name]
        if (!item) return { state, output: `Error from server (NotFound): ${resource} "${name}" not found`, error: true }
        return { state, output: formatDescribeGeneric(resource, item) }
      }
      return { state, output: `error: describe not supported for ${resource}`, error: true }
```

to:

```ts
    default:
      if (GENERIC_DISPATCH_RESOURCES.has(resource)) {
        const collection = state.namespaces[ns][resource as keyof NamespaceState] as unknown as Record<string, Record<string, unknown>>
        const item = collection[name]
        if (!item) return { state, output: `Error from server (NotFound): ${apiGroupSuffix(resource)} "${name}" not found`, error: true }
        return { state, output: formatDescribeGeneric(resource, item) }
      }
      return { state, output: `error: describe not supported for ${resource}`, error: true }
```

(Note: this task depends on Task 2 having already renamed `ADVANCED_GENERIC_RESOURCES` to `GENERIC_DISPATCH_RESOURCES` and added `replicasets` — implement Task 2 first.)

- [ ] **Step 5: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

```bash
pnpm check && pnpm exec vitest run
```

Expected: no errors, full suite green (this only changes NotFound error text for the 9 generic-dispatch kinds — no existing test should have asserted the OLD bare-key wording for a NotFound case on any of these kinds; if one does, update that assertion to the new, correct wording, don't revert the fix).

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/genericResource.ts src/lib/engine/simulator.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "fix: use real Kubernetes API-group-suffixed names in generic-dispatch NotFound messages"
```

---

## Task 4: Missing "already exists" guards (ConfigMap, Secret, Service, HPA)

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleCreateConfigMap`, `handleCreateSecret`)
- Modify: `src/lib/engine/deploymentVerbs.ts` (`handleExpose`)
- Modify: `src/lib/engine/autoscaling.ts` (`handleAutoscale`)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/engine/simulatorAdvanced.test.ts`

**Interfaces:**
- No signature changes to any of the four functions.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulator.test.ts`, inside `describe('applyCommand — configmaps and secrets', ...)`:

```ts
  it('rejects creating a configmap that already exists', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'cfg',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'cfg',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('rejects creating a secret that already exists', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'sec',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'sec',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })
```

Add to `src/lib/engine/simulatorAdvanced.test.ts`, new tests in the existing `describe('applyCommand — autoscale', ...)` block and a new one for expose (find the autoscale block with `grep -n "describe('applyCommand — autoscale'" src/lib/engine/simulatorAdvanced.test.ts`):

```ts
  it('rejects autoscaling a deployment that already has an HPA', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment api --image=api:1.0').state
    state = run(state, 'kubectl autoscale deployment api --min=1 --max=3 --cpu-percent=50').state
    const result = run(state, 'kubectl autoscale deployment api --min=2 --max=6 --cpu-percent=75')
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })
```

And a new standalone block at the end of `simulatorAdvanced.test.ts`:

```ts

describe('applyCommand — expose already-exists guard', () => {
  it('rejects exposing a deployment that already has a service of the same name', () => {
    let state = createClusterState()
    state = run(state, 'kubectl create deployment web --image=nginx:latest').state
    state = run(state, 'kubectl expose deployment web --port=80').state
    const result = run(state, 'kubectl expose deployment web --port=8080')
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })
})
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
```

Expected: FAIL on all 4 new tests — today each of these silently overwrites instead of rejecting.

- [ ] **Step 3: Add the four guards**

In `src/lib/engine/simulator.ts`, `handleCreateConfigMap` — change:

```ts
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const data: Record<string, string> = {}
  for (const [k, v] of Object.entries(cmd.flags)) {
    if (k === 'from-literal') {
      const eqIdx = v.indexOf('=')
      if (eqIdx !== -1) data[v.slice(0, eqIdx)] = v.slice(eqIdx + 1)
    }
  }

  const cm: ConfigMap = { name, namespace: ns, data }
```

to:

```ts
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (state.namespaces[ns].configmaps[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): configmaps "${name}" already exists`,
      error: true,
    }
  }

  const data: Record<string, string> = {}
  for (const [k, v] of Object.entries(cmd.flags)) {
    if (k === 'from-literal') {
      const eqIdx = v.indexOf('=')
      if (eqIdx !== -1) data[v.slice(0, eqIdx)] = v.slice(eqIdx + 1)
    }
  }

  const cm: ConfigMap = { name, namespace: ns, data }
```

`handleCreateSecret` — change:

```ts
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const data: Record<string, string> = {}
  for (const [k, v] of Object.entries(cmd.flags)) {
    if (k === 'from-literal') {
      const eqIdx = v.indexOf('=')
      if (eqIdx !== -1) data[v.slice(0, eqIdx)] = v.slice(eqIdx + 1)
    }
  }

  const secret: Secret = {
```

to:

```ts
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (state.namespaces[ns].secrets[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): secrets "${name}" already exists`,
      error: true,
    }
  }

  const data: Record<string, string> = {}
  for (const [k, v] of Object.entries(cmd.flags)) {
    if (k === 'from-literal') {
      const eqIdx = v.indexOf('=')
      if (eqIdx !== -1) data[v.slice(0, eqIdx)] = v.slice(eqIdx + 1)
    }
  }

  const secret: Secret = {
```

In `src/lib/engine/deploymentVerbs.ts`, `handleExpose` — change:

```ts
  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return {
      state,
      output: `Error from server (NotFound): deployments.apps "${name}" not found`,
      error: true,
    }
  }

  const port = parseInt(cmd.flags['port'] ?? '', 10)
```

(this exact block appears once, inside `handleExpose` — do not confuse with the identical-looking block inside `handleScale` earlier in the same file; this one is immediately followed by the `port` parsing line, `handleScale`'s NotFound is followed by `replicas` parsing) to:

```ts
  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return {
      state,
      output: `Error from server (NotFound): deployments.apps "${name}" not found`,
      error: true,
    }
  }

  if (state.namespaces[ns].services[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): services "${name}" already exists`,
      error: true,
    }
  }

  const port = parseInt(cmd.flags['port'] ?? '', 10)
```

In `src/lib/engine/autoscaling.ts`, `handleAutoscale` — change:

```ts
  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return { state, output: `Error from server (NotFound): deployments.apps "${name}" not found`, error: true }
  }

  const minReplicas = parseInt(cmd.flags['min'] ?? '', 10)
```

to:

```ts
  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return { state, output: `Error from server (NotFound): deployments.apps "${name}" not found`, error: true }
  }

  if (state.namespaces[ns].hpas[name]) {
    return { state, output: `Error from server (AlreadyExists): horizontalpodautoscalers.autoscaling "${name}" already exists`, error: true }
  }

  const minReplicas = parseInt(cmd.flags['min'] ?? '', 10)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
```

Expected: PASS.

- [ ] **Step 5: Risk check — run the full level-solvability suite**

```bash
pnpm exec vitest run src/lib/game/levelSolvability.test.ts
```

Expected: all 40 levels still solvable. If any level's hints call `create configmap`/`create secret`/`expose`/`autoscale` twice against the same name expecting silent overwrite, this will show exactly which level and which command failed — fix that level's JSON (not the engine) if so, since the engine's new behavior is the correct one per this plan.

- [ ] **Step 6: Full verification**

```bash
pnpm check && pnpm exec vitest run
```

Expected: no errors, full suite green.

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/deploymentVerbs.ts src/lib/engine/autoscaling.ts src/lib/engine/simulator.test.ts src/lib/engine/simulatorAdvanced.test.ts
git commit -m "fix: reject duplicate create for configmaps, secrets, exposed services, and autoscaled HPAs"
```

---

## Task 5: Wire `-o yaml` / `-o json` for `kubectl get pod NAME`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleGetPods`)
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `formatPodAsYaml(pod: Pod): string`, `formatPodAsJson(pod: Pod): string` — both already exist and are already unit-tested in `formatter.test.ts`; this task only wires them into the dispatcher, it does not modify either serializer.

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/engine/simulator.test.ts`, inside the existing pods `describe` block (find via `grep -n "describe('applyCommand — pods'" src/lib/engine/simulator.test.ts`):

```ts
  it('supports -o yaml on a named pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get', resource: 'pod', name: 'nginx',
      flags: { o: 'yaml' }, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('kind: Pod')
    expect(result.output).toContain('image: nginx:latest')
  })

  it('supports -o json on a named pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get', resource: 'pod', name: 'nginx',
      flags: { o: 'json' }, args: [],
    })
    expect(result.error).toBeFalsy()
    const parsed = JSON.parse(result.output)
    expect(parsed.kind).toBe('Pod')
    expect(parsed.spec.containers[0].image).toBe('nginx:latest')
  })

  it('-o yaml on a missing pod still returns NotFound, not YAML of nothing', () => {
    const result = applyCommand(createClusterState(), {
      verb: 'get', resource: 'pod', name: 'ghost',
      flags: { o: 'yaml' }, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

Expected: FAIL on the two `-o` tests (today `-o yaml`/`-o json` are silently ignored and the normal table prints instead); the NotFound test should already pass (unaffected).

- [ ] **Step 3: Wire `-o` into `handleGetPods`**

Add `formatPodAsYaml, formatPodAsJson` to the existing formatter import in `src/lib/engine/simulator.ts`:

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
  formatPodAsYaml,
  formatPodAsJson,
} from './formatter'
```

`handleGetPods` currently takes `(state, ns, name?)` — it needs the `-o` flag too. Change its signature and the one call site:

```ts
function handleGetPods(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  const pods = state.namespaces[ns].pods

  if (name) {
    const pod = pods[name]
    if (!pod) {
      return {
        state,
        output: `Error from server (NotFound): pods "${name}" not found`,
        error: true,
      }
    }
    const header = 'NAME                 READY   STATUS                 RESTARTS   AGE'
    return { state, output: `${header}\n${formatPodRow(pod)}` }
  }
```

to:

```ts
function handleGetPods(
  state: ClusterState,
  ns: string,
  name: string | undefined,
  outputFormat?: string,
): CommandResult {
  const pods = state.namespaces[ns].pods

  if (name) {
    const pod = pods[name]
    if (!pod) {
      return {
        state,
        output: `Error from server (NotFound): pods "${name}" not found`,
        error: true,
      }
    }
    if (outputFormat === 'yaml') return { state, output: formatPodAsYaml(pod) }
    if (outputFormat === 'json') return { state, output: formatPodAsJson(pod) }
    const header = 'NAME                 READY   STATUS                 RESTARTS   AGE'
    return { state, output: `${header}\n${formatPodRow(pod)}` }
  }
```

Update the one call site (inside `applyCommand`'s `'get'` case) — change:

```ts
      if (resource === 'pods') return handleGetPods(state, ns, cmd.name)
```

to:

```ts
      if (resource === 'pods') return handleGetPods(state, ns, cmd.name, cmd.flags['o'])
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

Expected: PASS.

```bash
pnpm check && pnpm exec vitest run
```

Expected: no errors, full suite green (the new optional 4th parameter defaults to `undefined` at every other call site, so no existing behavior changes for plain `kubectl get pods`/`kubectl get pod NAME`).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: wire -o yaml/-o json into kubectl get pod NAME"
```

---

## Task 6: Push

**Files:** none (repository operation only)

- [ ] **Step 1: Confirm the full suite one more time and push**

```bash
pnpm check && pnpm exec vitest run
git log origin/master..HEAD --oneline
git push
```

Expected: fast-forward push succeeds.

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** all 5 fixes from the spec are covered, one per task, in dependency order (Task 3 depends on Task 2's rename landing first — noted inline in Task 3).

**Placeholder scan:** no TBD/handle-appropriately — every step has complete, real code matching the actual current state of each file (verified against the live repo, not guessed, before writing this plan).

**Type consistency check:** `apiGroupSuffix` (Task 3) takes a `string` (loosely typed, since `collectionKey`/`resource` arrive as `keyof NamespaceState`/plain `string` from two different call sites) and returns `string` — safe for both callers. `handleGetPods`'s new 4th parameter (Task 5) is optional (`string | undefined`) so it doesn't break the 3-argument call convention anywhere else in the file (confirmed only one call site exists).
