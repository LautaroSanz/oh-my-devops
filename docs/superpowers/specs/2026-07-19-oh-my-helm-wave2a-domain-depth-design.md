# oh-my-helm: Wave 2a — Domain Depth (Values Overrides, Chart Repositories, Chart Dependencies, Namespaces, Lifecycle Hooks)

## Context

`oh-my-helm` just finished Wave 1 (progression/engagement: achievements, save/load via localStorage, star scoring, incremental hints, a basics/challenges level-tier lock, and — closed out just before this Wave 2a effort as a small standalone commit — an onboarding overlay) with 8 levels total (4 "basics" + 4 "challenges", the latter living in `src/levels/challenges/` as a subdirectory, not a flat `challenges-*.json` prefix). Its engine (~521 lines across `releases.ts`/`parser.ts`/`simulator.ts`) simulates `helm install/upgrade/rollback/uninstall/list/history` over a single global chart catalog (`availableCharts: Record<string, string[]>`) and a flat release map (`releases: Record<string, ReleaseState>`), each release carrying a linear revision history. `Revision` already has an (until now unused-by-players) `values: Record<string, string>` field, auto-populated today with just `{ version }`.

This document covers Wave 2a for `oh-my-helm`, following the same cross-project convention already applied this session to `oh-my-kube`, `oh-my-docker`, and `oh-my-monitoring`: additive domain-depth mechanics plus a new level tier, with zero changes to any of the 8 shipped levels' JSON.

## Scope

### 1. Chart values overrides (`--set key=value`)

`helm install`/`helm upgrade` gain a repeatable `--set key=value` flag. Parsed values merge into the **already-existing** `Revision.values` field — no type change needed, since `values: Record<string, string>` already exists and is currently only ever populated with `{ version }`:

```ts
// simulator.ts — inside handleInstall/handleUpgrade, replacing the current
// `values: { version: resolved.version }` with:
const values = { version: resolved.version, ...(cmd.values ?? {}) }
```

`ParsedCommand` gains an optional field:

```ts
export interface ParsedCommand {
  verb: HelmVerb
  name?: string
  chart?: string
  revision?: number
  values?: Record<string, string>   // NEW — parsed from repeated --set key=value
  namespace?: string                // NEW — see §4
  allNamespaces?: boolean           // NEW — see §4, list only
  url?: string                      // NEW — see §2, repo add only
}
```

When no `--set` flag is present, `cmd.values` is `undefined` and the merge above is a no-op (`{ ...(undefined ?? {}) }` contributes nothing) — every existing install/upgrade call produces byte-identical `values` to today.

New `ObjectiveCheck` variant:

```ts
| { type: 'releaseValue'; name: string; key: string; value: string; namespace?: string }
```

### 2. Chart repositories (`helm repo add|list|remove`)

New optional top-level state collection:

```ts
export interface HelmState {
  releases: Record<string, ReleaseState>
  availableCharts: Record<string, string[]>
  repositories?: Record<string, string>   // NEW — repo name -> URL, absent/empty for existing levels
}
```

New verbs: `HelmVerb` gains `'repoAdd' | 'repoList' | 'repoRemove'`.

- `helm repo add <name> <url>` — adds to `state.repositories`, rejects a duplicate name.
- `helm repo list` — read-only dump of `name  url` lines.
- `helm repo remove <name>` — removes, rejects if the name doesn't exist.

**Chart references stay exactly as they are today** (`availableCharts` keyed by a plain chart-name string, e.g. `"nginx"`) for every existing level. The new mechanic is **opt-in per chart name**: a chart reference containing a `/` (e.g. `bitnami/nginx`) is treated as `repoName/chartName` and requires the repo to already be added:

```ts
// simulator.ts — new guard, called from handleInstall/handleUpgrade only
function requireRepoIfQualified(chartRef: string, repositories: Record<string, string>): string | undefined {
  if (!chartRef.includes('/')) return undefined
  const [repoName] = chartRef.split('/')
  if (!repositories[repoName]) {
    return `Error: repository "${repoName}" not found. Run "helm repo add ${repoName} <url>" first.`
  }
  return undefined
}
```

`resolveChartRef` (existing function) is **untouched** — `availableCharts` is looked up by the literal chart string either way (`"nginx"` or `"bitnami/nginx"` are both just string keys), so no signature or behavior change to existing resolution.

No new `ObjectiveCheck` variant needed — a level teaching this reuses the existing `commandRan` check (verb `repoAdd`, name = repo name) plus `releaseStatus` on the resulting install to prove the whole flow worked.

### 3. Chart dependencies

New optional top-level state collection:

```ts
chartDependencies?: Record<string, string[]>   // chart name -> chart names that must already be deployed
```

`handleInstall`/`handleUpgrade` gain a pre-resolution guard. Dependency satisfaction is checked by **reverse-resolving** each currently-deployed release's `revisions[current].chart` string against the `availableCharts` catalog (no new field on `Revision` needed — this reuses the two fields that already fully determine a chart's identity):

```ts
function chartNameOf(chartRef: string, availableCharts: Record<string, string[]>): string | undefined {
  for (const [name, versions] of Object.entries(availableCharts)) {
    if (versions.some((v) => `${name}-${v}` === chartRef)) return name
  }
  return undefined
}

function missingDependencies(chartName: string, state: HelmState): string[] {
  const deps = (state.chartDependencies ?? {})[chartName] ?? []
  const deployed = new Set(
    Object.values(state.releases)
      .filter((r) => r.status === 'deployed')
      .map((r) => chartNameOf(r.revisions[r.revisions.length - 1].chart, state.availableCharts))
      .filter((n): n is string => n !== undefined),
  )
  return deps.filter((d) => !deployed.has(d))
}
```

If `missingDependencies` is non-empty, install/upgrade errors: `Error: chart "X" requires <deps> to be installed first.` No new `ObjectiveCheck` needed — levels verify both releases end up `deployed` via the existing `releaseStatus` check, which implicitly proves the player resolved the dependency in the right order (the error path never produces a deployed release).

**Known accepted limitation:** `chartNameOf` matches by exact `${name}-${version}` string reconstruction, so it could theoretically misattribute a chart if two entries in the same level's `availableCharts` happen to produce an identical concatenated string for different name/version pairs (e.g. name `"foo"` version `"1-0"` vs name `"foo-1"` version `"0"`). This is a pre-existing style of engineering approximation in this codebase (chart refs are already just `${name}-${version}` strings with no delimiter escaping) and is not worth solving with a breaking format change; level authors must not construct colliding catalogs. Documented, not fixed.

### 4. Namespaces

New optional field on the existing `ReleaseState`:

```ts
export interface ReleaseState {
  name: string
  status: ReleaseStatus
  revisions: Revision[]
  namespace?: string   // NEW — absent means 'default', matching every existing level
}
```

`install`/`upgrade`/`rollback`/`uninstall`/`list`/`history` all gain an optional `-n <namespace>` / `--namespace <namespace>` flag (parsed into `cmd.namespace`), and `list` additionally gains `-A` / `--all-namespaces` (`cmd.allNamespaces`).

Internal release lookup switches from a plain `state.releases[name]` to a namespace-aware key, with a **default-namespace fast path that is byte-identical to today's plain-name keying**:

```ts
export function releaseKey(name: string, namespace: string): string {
  return namespace === 'default' ? name : `${namespace}/${name}`
}
```

Every handler resolves `const namespace = cmd.namespace ?? 'default'` and looks up/writes `state.releases[releaseKey(cmd.name, namespace)]`. For every existing level (no `-n` ever used, no `namespace` field ever set), `namespace` is always `'default'` and `releaseKey` returns the bare name — **identical behavior to today, zero observable change**. `ReleaseState.namespace` is only ever set (and only ever needs to be read) for non-default namespaces — releases created without `-n` never gain the key at all, so no existing `toEqual` assertion in `simulator.test.ts` sees a new field.

`handleList` filters by `cmd.allNamespaces || (release.namespace ?? 'default') === namespace`; when `cmd.allNamespaces` is falsy and `cmd.namespace` is undefined, this reduces to today's "show every deployed release" behavior exactly (output format for the non-`-A` case stays byte-identical to today).

Existing `ObjectiveCheck` variants gain an optional `namespace` field (not a new variant — an additive field on two existing ones):

```ts
| { type: 'releaseStatus'; name: string; status: ReleaseStatus; namespace?: string }
| { type: 'releaseRevision'; name: string; revision: number; namespace?: string }
```

`checkObjective` resolves `releaseKey(check.name, check.namespace ?? 'default')` — for every existing level (no `namespace` on any shipped objective check), this is `releaseKey(name, 'default')` = `name`, identical to today's direct `state.releases[check.name]` lookup.

### 5. Lifecycle hooks (pre-install / post-upgrade)

New optional top-level state collection:

```ts
export interface ChartHooks {
  preInstall?: string
  postUpgrade?: string
}

// on HelmState:
chartHooks?: Record<string, ChartHooks>   // chart name -> canned hook messages
```

New optional field on the existing `Revision`:

```ts
export interface Revision {
  number: number
  chart: string
  values: Record<string, string>
  status: RevisionStatus
  hooksRun?: string[]   // NEW — only ever present when a hook actually fired
}
```

`handleInstall` looks up `(state.chartHooks ?? {})[cmd.chart]?.preInstall`; if present, the output gains a second line with the hook's canned message and the new revision is built with `hooksRun: ['pre-install']` **spread in conditionally** — the key is entirely absent from the object literal when no hook fires, so no existing revision-shape `toEqual` assertion is affected (none of the 8 shipped levels' charts have any `chartHooks` entry). Symmetric handling in `handleUpgrade` for `postUpgrade` / `'post-upgrade'`. Hooks fire synchronously as part of the same command — no timers, no async Job/Pod execution model, consistent with this engine's deterministic-only architecture.

New `ObjectiveCheck` variant:

```ts
| { type: 'hookRan'; name: string; hook: 'pre-install' | 'post-upgrade'; namespace?: string }
```

### 6. New level tier: `advanced`

`LevelCategory` gains `'advanced'`, unlocked once **every** `challenges` level is completed (same one-tier-further extension of the existing basics→challenges lock in `getUnlockedLevels`). New levels live in `src/levels/advanced/` (a subdirectory, mirroring the existing `src/levels/challenges/` convention — not a flat `advanced-*.json` prefix at the top level).

Roughly 9-10 new levels (one concept-cluster per level, building to a capstone): first repo add, install from a qualified `repo/chart` reference, `--set` on install, `--set` on upgrade, chart dependency ordering, two namespaces for the same release name, namespace-scoped uninstall (proving isolation), a pre-install hook, a post-upgrade hook, and a capstone combining repo + dependency + namespace + values + hook. Exact hint sequences and JSON are plan/authoring work, not spec work.

## Explicitly out of scope

- **Auto-installing missing chart dependencies.** The starting-ideas doc floated this as an alternative; this spec requires the dependency to already be deployed and errors otherwise — clearer error paths, no implicit side-effect installs, and it teaches "installation order matters," which is the more common real-world Helm lesson (`helm install` does NOT auto-install missing chart dependencies in real Helm either — that's `helm dependency update`, a build-time step, out of scope for a runtime simulator).
- **Real `Chart.yaml`/`requirements.yaml` dependency declarations, real repo index/`index.yaml` fetching, real HTTP for `helm repo add`.** `chartDependencies`/`repositories` stay level-authored, static, in-memory maps — no network model, matching this engine's existing "no real filesystem, no real cluster" scope.
- **Hooks with real weight/ordering/deletion-policy semantics, hook failure, `helm.sh/hook-delete-policy`.** Hooks here are a single canned string per lifecycle point, fired unconditionally and synchronously — no hook Job simulation, no timers (hard constraint).
- **Namespace CRUD (`kubectl create namespace` equivalent), namespace deletion, RBAC.** A namespace here is just a string tag used for release keying/filtering — there is no separate `Namespace` resource to create or delete.
- **`helm search repo`, `helm show values`, `helm template`, `helm diff`, `--dry-run`.** Real, valuable Helm commands, but out of scope for this wave's depth budget — candidates for a future wave.
- **Reworking `resolveChartRef`'s ref-string format** (e.g. to avoid the theoretical dependency-matching collision in §3) — the existing `${name}-${version}` format is pinned by every shipped level's exact-string assertions in `simulator.test.ts` and level `history`/`list` output; not touched.

## Risk check

**`levelValidation.ts`'s `assertValidLevel` is a type-assertion guard, not a field-by-field reconstruction function** — it validates the raw parsed JSON in place and lets the *same object reference* flow into `registerLevel`, so (unlike the reconstruction-pattern regression seen in sibling repos this session) new fields are never silently stripped. However, it **also never deep-validates `initialState.releases`/`revisions` contents**, and it validates `ObjectiveCheck` shapes via an explicit `VALID_CHECK_TYPES` allow-list plus per-type field checks. This means the *same failure class* still applies here in a different form: any new optional top-level state collection (`repositories`, `chartDependencies`, `chartHooks`) or any new `ObjectiveCheck` variant (`releaseValue`, `hookRan`) or extended-verb (`repoAdd`/`repoList`/`repoRemove`) that is **not** also added to `levelValidation.ts` in the same task will not crash — it will just silently pass validation while being wrong (a malformed `chartDependencies` typo'd as an array instead of a record, or a level author's `hookRan` check using an unrecognized `hook` string) and fail only at play-time, not at registration/test-time. **Every task below that introduces a new field/verb/check-type MUST, in that same task, add the matching validation to `levelValidation.ts`** (`VALID_CHECK_TYPES`, `VALID_VERBS`, `validateObjectiveCheck`'s per-type field checks, and the optional-collection shape checks on `initialState`). This is the single most important cross-cutting rule for this implementation — do not let it slip to "later."

Additionally: `src/levels/index.test.ts` already contains a **level-solvability harness** (scripted per-level solutions replayed through the real engine, asserting every objective passes) — every new level added in Task 7 needs a real, verified-working solution added to that `SOLUTIONS` map, and the harness itself needs its hardcoded level-count assertions (`registers exactly 8 levels`, `has exactly 4 basics levels and 4 challenges levels`) updated. This is not optional cleanup — it is the project's actual regression test for "levels are internally solvable," and it will fail loudly (in a good way) if a new level's JSON has an unreachable objective.

Two existing tests are **expected to require updates, not signs of a bug**:
- `levelValidation.test.ts`'s `'rejects an invalid category'` test currently uses `'advanced'` as its example of a bogus category string — once `'advanced'` becomes valid (§6), this specific example must be swapped for a different, still-actually-invalid string (e.g. `'legendary'`), preserving the test's actual intent (rejecting unknown categories).
- No existing `simulator.test.ts` revision-shape `toEqual` assertions need updates under this design (confirmed by construction in §1-§5 above — every new field is either always-`undefined`-when-unused, hence ignored by `toEqual`, or only ever spread in when a level actually exercises the new mechanic, which none of the 8 shipped levels do). Verify this empirically per-task via the full suite, not just by this argument.
