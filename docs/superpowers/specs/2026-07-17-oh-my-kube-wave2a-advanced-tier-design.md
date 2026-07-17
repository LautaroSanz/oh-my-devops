# oh-my-kube: Wave 2a — Advanced Tier (Jobs, Autoscaling, RBAC, NetworkPolicy)

## Context

`oh-my-devops` is running a "make every game a robust product" expansion across its 10 games. Wave 1 (progression/engagement: achievements, save/load, star scoring, 5-tier unlock, onboarding) is complete and audited for `oh-my-kube` — the reference implementation the other 9 games copied. The ecosystem is now switching from driving this expansion across all 10 repos in parallel to working one game at a time, starting with whichever is furthest along: `oh-my-kube`.

Wave 2 for `oh-my-kube` covers two independent fronts, run as separate specs/plans in sequence:

- **2a (this doc)** — deepen K8s content: a new `advanced` category covering topics the current 30 levels don't touch.
- **2b (future, separate spec)** — a fidelity/realism pass over the *entire* engine (existing resources + whatever 2a adds), once 2a's new resources exist to audit.

Current catalog: 30 levels / 5 categories (basics 5, workloads 7, config 6, debugging 6, challenges 6), per `2026-06-30-oh-my-kube-design.md` and `2026-07-01-oh-my-kube-levels-13-30-design.md`.

## Scope: new `advanced` category, 10 levels

One concept per level (same pattern as `workloads`/`config`/`debugging`), plus a capstone. Chains linearly off `challenges-06` via the existing `unlocks: string[]` mechanism — no change to the unlock system itself.

| ID | Title | Teaches | New mechanic used |
|---|---|---|---|
| advanced-01 | Run It Once | `create job --image` (run-to-completion task) | job |
| advanced-02 | On a Schedule | `create cronjob --image --schedule` | cronjob |
| advanced-03 | One Per Node | `apply -f` a DaemonSet manifest | daemonset |
| advanced-04 | Stable Identity | `apply -f` a StatefulSet manifest | statefulset |
| advanced-05 | Mind Your Limits | `set resources deployment --requests --limits` | resources |
| advanced-06 | Are You Ready | `apply -f` a Deployment manifest with liveness/readiness probes | probes |
| advanced-07 | Scale With Demand | `autoscale deployment --min --max --cpu-percent` | hpa |
| advanced-08 | Who Can Do What | `apply -f` Role + RoleBinding manifests, verify with `auth can-i` | rbac |
| advanced-09 | Default Deny | `apply -f` a default-deny NetworkPolicy, then one allowing a specific selector | networkpolicy |
| advanced-10 | Cluster Architect | capstone: combines job/hpa/rbac/networkpolicy in one broken-ish namespace | combination, no new mechanic |

## Data model extensions (`resources.ts`)

New resource interfaces, one collection each in `NamespaceState`:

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
```

`allowFrom` is a list of pod-label selectors permitted to reach `podSelector`-matched pods; an empty/absent `allowFrom` combined with `policyTypes: ['Ingress']` is the standard default-deny shape (an ingress policy naming no allowed sources blocks all ingress).

`Pod` and `Deployment` gain two optional fields, reused across both:

```ts
export interface ResourceRequirements {
  requests?: { cpu?: string; memory?: string }
  limits?: { cpu?: string; memory?: string }
}

export interface ProbeSpec {
  path?: string
  initialDelaySeconds?: number
}

// added to Pod and Deployment:
resources?: ResourceRequirements
probes?: { liveness?: ProbeSpec; readiness?: ProbeSpec }
```

`NamespaceState` gains: `jobs`, `cronjobs`, `daemonsets`, `statefulsets`, `hpas`, `roles`, `rolebindings`, `networkpolicies` — all `Record<string, T>`, same shape as every existing collection.

## Determinism decisions (why these, not "real" async behavior)

The engine is synchronous and deterministic — a `scale` or `run` already takes effect instantly rather than modeling real rollout time. Two new resource kinds would otherwise imply real-world async behavior; both are resolved by extending that same existing simplification instead of inventing a fake clock:

- **Jobs** complete immediately on creation (`status: 'Complete'`, `completions: 1`) unless the level's `initialState` seeds a failed one — consistent with pods reaching `Running` instantly elsewhere in this engine.
- **HPA** does not simulate live CPU metrics or auto-scale over time. The objective is that the HPA object is *configured* correctly (`kubectl get hpa` shows the right target/min/max). This is a real, teachable skill on its own (the config is what most engineers actually write) without inventing a metrics simulator.
- **CronJob** creates the schedule object only — it does not spawn Job instances on a simulated timer. Objective is a correctly-configured CronJob, same rationale as HPA.

## Command grammar (real kubectl, no invented verbs)

- `kubectl create job NAME --image=IMG [-- CMD...]`
- `kubectl create cronjob NAME --image=IMG --schedule="..."`
- `kubectl autoscale deployment NAME --min=N --max=M --cpu-percent=P`
- `kubectl set resources deployment NAME --requests=cpu=X,memory=Y --limits=cpu=X,memory=Y`
- `kubectl auth can-i VERB RESOURCE [--as=SUBJECT]` — read-only, no state mutation; resolves against `roles`/`rolebindings` in the current namespace, outputs `yes`/`no` matching real kubectl.
- `get` / `describe` / `delete` extended to all 8 new resource kinds, reusing the existing generic per-resource dispatch already in place for every other kind.
- `kubectl apply -f <manifest>` gains `kind` support for `DaemonSet`, `StatefulSet`, `NetworkPolicy`, `Role`, `RoleBinding` — same virtual-filesystem mechanism the `config` tier already uses for `Pod`/`Deployment`/`Service`/`ConfigMap`/`Secret`/`Ingress`.

## Objective checks

The existing generic checks (`resourceExists`, `resourceNotExists`, `resourceCount`) already cover plain existence/count for all 8 new resource kinds with zero changes — they key off `NamespaceState` generically. Four new checks are needed for state that isn't just "does it exist":

```ts
| { type: 'jobStatus'; namespace: string; name: string; status: 'Complete' | 'Failed' | 'Running' }
| { type: 'hpaConfigured'; namespace: string; name: string; targetName: string; minReplicas: number; maxReplicas: number }
| { type: 'rbacCanI'; namespace: string; verb: string; resource: string; subject: string; expected: boolean }
| { type: 'networkPolicyDefaultDeny'; namespace: string; name: string }
| { type: 'networkPolicyAllowsFrom'; namespace: string; name: string; fromSelector: Record<string, string> }
```

`rbacCanI` resolution: exact string match on `resource` and `verb` against a subject's bound `Role.rules` — no `*` wildcard support (real RBAC has it; out of scope here per YAGNI, add later if a level genuinely needs it).

## Level structural validation (folds in a known Wave 1 gap)

The Wave 1 audit (`2026-07-16-oh-my-kube-wave1-audit.md`) flagged "no automated level-structure validation guard" as a minor, non-blocking observation at 30 levels. Growing to 40 makes it worth closing now: a new `levelRegistry.test.ts` asserts (a) every level `id` is unique across all categories and (b) every `unlocks` target references an `id` that actually exists in the registry. Nothing more — matches the audit's own framing, not a bigger validation system.

## Testing

- Each new simulator handler (job/cronjob/daemonset/statefulset/hpa/role/rolebinding/networkpolicy create/get/describe/delete, `autoscale`, `set resources`, `auth can-i`, and the 5 new `apply -f` kinds) gets unit tests in `parser.test.ts`/`simulator.test.ts`, following the existing one-area-at-a-time TDD pattern.
- `levelSolvability.test.ts` covers all 10 new levels automatically — it iterates `getAllLevels()`. Its hardcoded `EXPECTED_LEVEL_COUNT` constant must be bumped from `30` to `40` as part of this work, or its own "registers all N levels" assertion starts failing.
- New `levelRegistry.test.ts` per the section above.
- `Menu.svelte`'s `categoryColors` map needs an `advanced` entry (falls back to `var(--text)` today, which renders but isn't the intended per-tier color).

## Rollout order

1. Data model extensions (`resources.ts`) — foundational, everything else depends on it.
2. Parser + simulator: the 8 new resource kinds' verbs, plus the 5 new `apply -f` kinds. TDD, unit-tested.
3. New `ObjectiveCheck` variants in `levelManager.ts`.
4. `advanced` added to `LevelCategory`; `categoryColors` entry in `Menu.svelte`.
5. 10 level JSON files (`advanced-01`..`advanced-10`) + `levelRegistry.test.ts` + bump `EXPECTED_LEVEL_COUNT` to 40.

Steps 2-3 are prerequisites for step 5; step 4 is independent and can land anytime after step 1.

## Explicitly out of scope (YAGNI, revisit only if a later wave needs it)

- Real/simulated CPU or memory metrics feeding live HPA behavior.
- Real cron scheduling / time-based Job spawning.
- Multi-node topology (node names, node affinity, actual per-node DaemonSet placement) — `daemonsets` are modeled as a single namespaced resource, not one-pod-per-simulated-node.
- Engine realism/fidelity hardening (flags, output formatting, edge-case error messages) across existing or new resources — that is Wave 2b, a separate spec.
