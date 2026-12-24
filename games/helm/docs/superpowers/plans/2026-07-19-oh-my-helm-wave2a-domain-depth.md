# oh-my-helm: Wave 2a Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `--set` values overrides, chart repositories, chart dependencies, namespaces, and pre-install/post-upgrade lifecycle hooks to the engine, plus 9-10 new `advanced`-tier levels teaching them.

**Architecture:** One function per verb in `simulator.ts` (existing convention, unchanged), a flag-extraction helper added to the parser (additive — every new `ParsedCommand` field defaults to `undefined` when unused, which `toEqual` treats as absent), new `ObjectiveCheck` variants and extended fields following the existing hand-written-guard convention in `levelManager.ts`.

**Tech Stack:** TypeScript, Svelte 5, Vitest, pnpm, svelte-check.

## Global Constraints

- **No semicolons, single quotes** — confirmed via `grep -c ';$' src/lib/engine/simulator.ts src/lib/engine/parser.ts` (both 0) and existing quote usage. Match this in every new line of code.
- `install`/`upgrade`/etc. must stay fully synchronous/deterministic — no `Date.now()`/`Math.random()`/timers anywhere in new code. Hooks fire synchronously as part of the same command that triggers them.
- **THE #1 RULE, called out forcefully because it caused real regressions in sibling repos this session:** `src/lib/game/levelValidation.ts`'s `assertValidLevel` does NOT reconstruct level objects field-by-field (it's a type-assertion guard over the live object, so it never silently strips fields) — but it validates via explicit allow-lists (`VALID_CHECK_TYPES`, `VALID_VERBS`, `VALID_CATEGORIES`) and per-type field checks, and it does **not** deep-validate `initialState` beyond checking `releases`/`availableCharts` are objects. **Every task below that adds a new field, verb, or `ObjectiveCheck` variant MUST, in that same task, also update `levelValidation.ts`** — otherwise a malformed new-mechanic level will pass validation silently and only misbehave at play-time. Do not defer this to Task 7. Each task's steps below include the exact validation edit required — do not skip it.
- **`ReleaseState`/`Revision`'s new optional fields (`namespace`, `hooksRun`) must never be included in an object literal unless truly non-default** (namespace !== 'default', a hook actually fired). This is what keeps every existing `simulator.test.ts` `toEqual` assertion passing unchanged — `toEqual` ignores `undefined` properties, but it does NOT ignore a present-but-empty-seeming key, so the code must literally omit the key via conditional spread (`...(cond ? { key: val } : {})`), not set it to a falsy value.
- `createHelmState()` in `simulator.ts` stays **exactly** `{ releases: {}, availableCharts: {} }` — do not eagerly add the new optional collections there. Every handler reads them defensively via `state.repositories ?? {}` / `state.chartDependencies ?? {}` / `state.chartHooks ?? {}`. This keeps the existing `'createHelmState returns an empty releases map and catalog'` test passing with zero edits.
- `src/levels/index.test.ts` is a **level-solvability harness** — it replays a scripted solution through the real engine for every registered level and asserts every objective passes, plus hardcodes the level counts (`8` total, `4`/`4` by category). Task 7 must add a real, verified solution for every new level and update these hardcoded counts. This is the project's actual regression test for "levels are internally solvable" — do not skip verifying it.
- Zero edits needed to any of the 8 existing shipped level JSON files (`basics-01..04.json`, `challenges/challenges-01..04.json`) — confirmed safe since no shipped level's `initialState`/`ObjectiveCheck` references any new field/verb/check-type.
- One existing test is **expected to need an update, not a sign of a bug**: `levelValidation.test.ts`'s `'rejects an invalid category'` test uses `'advanced'` as its example bogus category — once Task 1 makes `'advanced'` valid, swap that example for a different, still-actually-invalid string (e.g. `'legendary'`).

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-helm/docs/superpowers/specs/2026-07-19-oh-my-helm-wave2a-domain-depth-design.md`

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-helm` first.

---

## Task 1: Data model + parser flag extraction + validation acceptance

**Files:**
- Modify: `src/lib/engine/releases.ts`
- Modify: `src/lib/engine/parser.ts`
- Modify: `src/lib/engine/simulator.ts` (`applyCommand` — add stub cases for the 3 new verbs so the exhaustive switch compiles)
- Modify: `src/lib/game/objectives.ts` (`LevelCategory`)
- Modify: `src/lib/game/levelValidation.ts` (`VALID_VERBS`, `VALID_CATEGORIES`)
- Test: `src/lib/engine/parser.test.ts`, `src/lib/game/levelValidation.test.ts`

**Interfaces produced:** `ChartHooks`, extended `Revision` (`hooksRun?`), extended `ReleaseState` (`namespace?`), extended `HelmState` (`repositories?`, `chartDependencies?`, `chartHooks?`), extended `HelmVerb` (3 new members), extended `ParsedCommand` (`values?`, `namespace?`, `allNamespaces?`, `url?`), extended `LevelCategory` (`'advanced'`).

- [ ] **Step 1: Write the failing parser tests**

Add to `src/lib/engine/parser.test.ts`:

```ts
  it('parses helm install with a --set value', () => {
    const cmd = parseCommand('helm install web nginx --set replicas=3')
    expect(cmd?.values).toEqual({ replicas: '3' })
  })

  it('parses helm install with multiple --set values', () => {
    const cmd = parseCommand('helm install web nginx --set replicas=3 --set tier=frontend')
    expect(cmd?.values).toEqual({ replicas: '3', tier: 'frontend' })
  })

  it('parses helm install with a namespace flag', () => {
    const cmd = parseCommand('helm install web nginx -n staging')
    expect(cmd?.namespace).toBe('staging')
  })

  it('parses helm list with --all-namespaces', () => {
    const cmd = parseCommand('helm list --all-namespaces')
    expect(cmd?.allNamespaces).toBe(true)
  })

  it('parses helm list with -A', () => {
    const cmd = parseCommand('helm list -A')
    expect(cmd?.allNamespaces).toBe(true)
  })

  it('leaves values and namespace undefined when no flags are given', () => {
    const cmd = parseCommand('helm install web nginx')
    expect(cmd?.values).toBeUndefined()
    expect(cmd?.namespace).toBeUndefined()
  })

  it('parses helm repo add with a name and url', () => {
    const cmd = parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')
    expect(cmd).toEqual({ verb: 'repoAdd', name: 'bitnami', url: 'https://charts.bitnami.com/bitnami' })
  })

  it('parses helm repo list', () => {
    expect(parseCommand('helm repo list')).toEqual({ verb: 'repoList' })
  })

  it('parses helm repo remove', () => {
    expect(parseCommand('helm repo remove bitnami')).toEqual({ verb: 'repoRemove', name: 'bitnami' })
  })

  it('still rejects bare "helm repo" with no subcommand', () => {
    expect(parseCommand('helm repo')).toBeNull()
  })
```

Note: `'rejects unknown helm verbs'`'s existing `expect(parseCommand('helm repo')).toBeNull()` assertion already covers the bare-`repo` case — the new test above is a defensive duplicate near the new repo tests for readability; both must pass.

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts
```

- [ ] **Step 3: Extend `releases.ts`**

```ts
export type RevisionStatus = 'deployed' | 'superseded'
export type ReleaseStatus = 'deployed' | 'uninstalled'

export interface Revision {
  number: number
  chart: string
  values: Record<string, string>
  status: RevisionStatus
  hooksRun?: string[]
}

export interface ReleaseState {
  name: string
  status: ReleaseStatus
  revisions: Revision[]
  namespace?: string
}

export interface ChartHooks {
  preInstall?: string
  postUpgrade?: string
}

export interface HelmState {
  releases: Record<string, ReleaseState>
  availableCharts: Record<string, string[]>
  repositories?: Record<string, string>
  chartDependencies?: Record<string, string[]>
  chartHooks?: Record<string, ChartHooks>
}

export type HelmVerb =
  | 'install'
  | 'upgrade'
  | 'rollback'
  | 'uninstall'
  | 'list'
  | 'history'
  | 'repoAdd'
  | 'repoList'
  | 'repoRemove'

export interface ParsedCommand {
  verb: HelmVerb
  name?: string
  chart?: string
  revision?: number
  values?: Record<string, string>
  namespace?: string
  allNamespaces?: boolean
  url?: string
}

export interface CommandResult {
  state: HelmState
  output: string
  error?: boolean
  clear?: boolean
}
```

- [ ] **Step 4: Add flag extraction to `parser.ts`**

Add above `parseCommand`:

```ts
interface ExtractedFlags {
  positional: string[]
  values: Record<string, string>
  namespace?: string
  allNamespaces: boolean
}

function extractFlags(tokens: string[]): ExtractedFlags {
  const positional: string[] = []
  const values: Record<string, string> = {}
  let namespace: string | undefined
  let allNamespaces = false

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === '--set') {
      const pair = tokens[++i]
      if (pair) {
        const eqIdx = pair.indexOf('=')
        if (eqIdx !== -1) values[pair.slice(0, eqIdx)] = pair.slice(eqIdx + 1)
      }
    } else if (token === '-n' || token === '--namespace') {
      namespace = tokens[++i]
    } else if (token === '-A' || token === '--all-namespaces') {
      allNamespaces = true
    } else {
      positional.push(token)
    }
  }

  return { positional, values, namespace, allNamespaces }
}

function parseRepoCommand(rest: string[]): ParsedCommand | null {
  const sub = rest[0]
  if (sub === 'add') return { verb: 'repoAdd', name: rest[1], url: rest[2] }
  if (sub === 'list') return { verb: 'repoList' }
  if (sub === 'remove') return { verb: 'repoRemove', name: rest[1] }
  return null
}
```

Change `parseCommand` from:

```ts
export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'helm') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(2)

  switch (verb as HelmVerb) {
    case 'install':
      return { verb: 'install', name: rest[0], chart: rest[1] }
    case 'upgrade':
      return { verb: 'upgrade', name: rest[0], chart: rest[1] }
    case 'rollback': {
      const parsed = rest[1] !== undefined ? Number(rest[1]) : NaN
      return { verb: 'rollback', name: rest[0], revision: Number.isInteger(parsed) ? parsed : undefined }
    }
    case 'uninstall':
      return { verb: 'uninstall', name: rest[0] }
    case 'list':
      return { verb: 'list' }
    case 'history':
      return { verb: 'history', name: rest[0] }
  }
}
```

to:

```ts
export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'helm') return null
  if (tokens.length < 2) return null

  if (tokens[1] === 'repo') {
    return parseRepoCommand(tokens.slice(2))
  }

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const { positional, values, namespace, allNamespaces } = extractFlags(tokens.slice(2))
  const hasValues = Object.keys(values).length > 0

  switch (verb as HelmVerb) {
    case 'install':
      return { verb: 'install', name: positional[0], chart: positional[1], values: hasValues ? values : undefined, namespace }
    case 'upgrade':
      return { verb: 'upgrade', name: positional[0], chart: positional[1], values: hasValues ? values : undefined, namespace }
    case 'rollback': {
      const parsed = positional[1] !== undefined ? Number(positional[1]) : NaN
      return { verb: 'rollback', name: positional[0], revision: Number.isInteger(parsed) ? parsed : undefined, namespace }
    }
    case 'uninstall':
      return { verb: 'uninstall', name: positional[0], namespace }
    case 'list':
      return { verb: 'list', namespace, allNamespaces: allNamespaces ? true : undefined }
    case 'history':
      return { verb: 'history', name: positional[0], namespace }
  }
}
```

- [ ] **Step 5: Add stub cases to `applyCommand` in `simulator.ts`**

```ts
    case 'repoAdd': return { state, output: 'not yet implemented', error: true }
    case 'repoList': return { state, output: 'not yet implemented', error: true }
    case 'repoRemove': return { state, output: 'not yet implemented', error: true }
```

(Task 3 replaces these with real handlers. This only exists to satisfy the exhaustive switch after Step 3's `HelmVerb` extension.)

- [ ] **Step 6: Extend `LevelCategory` in `objectives.ts`**

```ts
export type LevelCategory = 'basics' | 'challenges' | 'advanced'
```

- [ ] **Step 7: Update `levelValidation.ts`'s allow-lists**

```ts
const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges', 'advanced'])
const VALID_VERBS: ReadonlySet<string> = new Set([
  'install', 'upgrade', 'rollback', 'uninstall', 'list', 'history',
  'repoAdd', 'repoList', 'repoRemove',
])
```

- [ ] **Step 8: Fix the now-incorrect existing category test**

In `src/lib/game/levelValidation.test.ts`, change:

```ts
  it('rejects an invalid category', () => {
    expect(() => assertValidLevel(validLevel({ category: 'advanced' }))).toThrow(/category/)
  })
```

to:

```ts
  it('rejects an invalid category', () => {
    expect(() => assertValidLevel(validLevel({ category: 'legendary' }))).toThrow(/category/)
  })
```

- [ ] **Step 9: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts && pnpm check
```

- [ ] **Step 10: Commit**

```bash
git add src/lib/engine/releases.ts src/lib/engine/parser.ts src/lib/engine/simulator.ts src/lib/game/objectives.ts src/lib/game/levelValidation.ts src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add data model for values/repos/dependencies/namespaces/hooks, parser flag extraction, advanced category"
```

---

## Task 2: Namespaces

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`releaseKey` + wire into all 6 existing handlers)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` — extend `releaseStatus`/`releaseRevision` with optional `namespace`)
- Modify: `src/lib/game/levelManager.ts` (`checkObjective`)
- Modify: `src/lib/game/levelValidation.ts` (`validateObjectiveCheck` — validate optional `namespace` on both types)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `simulator.test.ts` (inside `describe('install', ...)`, plus a new top-level `describe('namespaces', ...)`):

```ts
  describe('namespaces', () => {
    it('installs the same release name into two different namespaces independently', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm install web nginx -n staging')!).state
      state = applyCommand(state, parseCommand('helm install web nginx -n production')!).state

      expect(state.releases['staging/web'].status).toBe('deployed')
      expect(state.releases['production/web'].status).toBe('deployed')
    })

    it('uninstalling a release in one namespace does not affect the same name in another', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm install web nginx -n staging')!).state
      state = applyCommand(state, parseCommand('helm install web nginx -n production')!).state
      state = applyCommand(state, parseCommand('helm uninstall web -n staging')!).state

      expect(state.releases['staging/web'].status).toBe('uninstalled')
      expect(state.releases['production/web'].status).toBe('deployed')
    })

    it('a release installed without -n uses the plain name as its key, unchanged from today', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.releases['web']).toBeDefined()
      expect(result.state.releases['web'].namespace).toBeUndefined()
    })

    it('helm list only shows the current namespace by default', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm install web nginx -n staging')!).state
      const result = applyCommand(state, parseCommand('helm list -n staging')!)
      expect(result.output).toContain('web')
      const productionResult = applyCommand(state, parseCommand('helm list -n production')!)
      expect(productionResult.output).not.toContain('web')
    })

    it('helm list --all-namespaces shows releases across every namespace', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm install web nginx -n staging')!).state
      const result = applyCommand(state, parseCommand('helm list --all-namespaces')!)
      expect(result.output).toContain('web')
    })
  })
```

Add to `levelManager.test.ts`:

```ts
  it('releaseStatus is namespace-scoped when a namespace is given', () => {
    const state: HelmState = {
      releases: { 'staging/web': release({ namespace: 'staging' }) },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed', namespace: 'staging' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(false)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts
```

- [ ] **Step 3: Add `releaseKey` and wire it through every handler in `simulator.ts`**

```ts
export function releaseKey(name: string, namespace: string): string {
  return namespace === 'default' ? name : `${namespace}/${name}`
}
```

In `handleInstall`, `handleUpgrade`, `handleRollback`, `handleUninstall`, `handleHistory`: replace every `const existing = state.releases[cmd.name]` (and the corresponding write `state.releases[cmd.name]`) with:

```ts
  const namespace = cmd.namespace ?? 'default'
  const key = releaseKey(cmd.name, namespace)
  const existing = state.releases[key]
```

...and the final `state: { ...state, releases: { ...state.releases, [key]: release } }` (was `[cmd.name]`).

In `handleInstall`'s release construction, add the conditional namespace field:

```ts
  const release: ReleaseState = {
    name: cmd.name,
    status: 'deployed',
    revisions: [/* ... */],
    ...(namespace !== 'default' ? { namespace } : {}),
  }
```

In `handleList`, change signature to accept `cmd` and filter/format by namespace:

```ts
function handleList(state: HelmState, cmd: ParsedCommand): CommandResult {
  const namespace = cmd.namespace ?? 'default'
  const deployed = Object.values(state.releases).filter(
    (r) => r.status === 'deployed' && (cmd.allNamespaces || (r.namespace ?? 'default') === namespace),
  )
  if (deployed.length === 0) return { state, output: 'No releases deployed.' }

  const lines = deployed.map((r) => {
    const current = currentRevision(r)
    if (cmd.allNamespaces) {
      return `${r.name.padEnd(20)}${(r.namespace ?? 'default').padEnd(15)}${current.chart.padEnd(20)}revision ${current.number}`
    }
    return `${r.name.padEnd(20)}${current.chart.padEnd(20)}revision ${current.number}`
  })
  return { state, output: lines.join('\n') }
}
```

Update `applyCommand`'s `case 'list':` to `return handleList(state, cmd)`.

- [ ] **Step 4: Extend `ObjectiveCheck` in `objectives.ts`**

Change:

```ts
export type ObjectiveCheck =
  | { type: 'releaseStatus'; name: string; status: ReleaseStatus }
  | { type: 'releaseRevision'; name: string; revision: number }
  | { type: 'commandRan'; verb: HelmVerb; name?: string }
```

to:

```ts
export type ObjectiveCheck =
  | { type: 'releaseStatus'; name: string; status: ReleaseStatus; namespace?: string }
  | { type: 'releaseRevision'; name: string; revision: number; namespace?: string }
  | { type: 'commandRan'; verb: HelmVerb; name?: string }
```

- [ ] **Step 5: Update `checkObjective` in `levelManager.ts`**

```ts
import { releaseKey } from '../engine/simulator'

// ...
    case 'releaseStatus': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      return release?.status === check.status
    }
    case 'releaseRevision': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return current.number === check.revision
    }
```

- [ ] **Step 6: Add `namespace` validation to `levelValidation.ts`**

In `validateObjectiveCheck`, inside the `if (type === 'releaseStatus')` and `if (type === 'releaseRevision')` blocks, add:

```ts
    if (check.namespace !== undefined && (typeof check.namespace !== 'string' || check.namespace.length === 0)) {
      fail(levelId, `objectives[${index}].check.namespace`, 'must be a non-empty string when present')
    }
```

(Add this line at the end of both blocks.)

- [ ] **Step 7: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts && pnpm check
```

Also run the full suite once here to confirm the `releaseKey` refactor didn't regress any existing default-namespace behavior:

```bash
pnpm exec vitest run
```

- [ ] **Step 8: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelValidation.ts src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add namespace-scoped releases (-n, --all-namespaces, namespace-aware objective checks)"
```

---

## Task 3: Chart repositories

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleRepoAdd`/`handleRepoList`/`handleRepoRemove`, `requireRepoIfQualified` gate in `handleInstall`/`handleUpgrade`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  describe('repositories', () => {
    it('adds a repository', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!)
      expect(result.error).toBeUndefined()
      expect(result.state.repositories?.['bitnami']).toBe('https://charts.bitnami.com/bitnami')
    })

    it('rejects adding a repository name that already exists', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm repo add bitnami https://a.example')!).state
      const result = applyCommand(state, parseCommand('helm repo add bitnami https://b.example')!)
      expect(result.error).toBe(true)
    })

    it('lists added repositories', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      const result = applyCommand(state, parseCommand('helm repo list')!)
      expect(result.output).toContain('bitnami')
    })

    it('removes a repository', () => {
      let state = stateWith({})
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      const result = applyCommand(state, parseCommand('helm repo remove bitnami')!)
      expect(result.error).toBeUndefined()
      expect(result.state.repositories?.['bitnami']).toBeUndefined()
    })

    it('rejects removing a repository that does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm repo remove ghost')!)
      expect(result.error).toBe(true)
    })

    it('rejects installing from a repo/chart reference when the repo was never added', () => {
      const state = stateWith({}, { 'bitnami/nginx': ['1.0.0'] })
      const result = applyCommand(state, parseCommand('helm install web bitnami/nginx')!)
      expect(result.error).toBe(true)
    })

    it('installs from a repo/chart reference once the repo has been added', () => {
      let state = stateWith({}, { 'bitnami/nginx': ['1.0.0'] })
      state = applyCommand(state, parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')!).state
      const result = applyCommand(state, parseCommand('helm install web bitnami/nginx')!)
      expect(result.error).toBeUndefined()
      expect(result.state.releases['web'].revisions[0].chart).toBe('bitnami/nginx-1.0.0')
    })
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add the repo handlers and the install/upgrade gate in `simulator.ts`**

```ts
function requireRepoIfQualified(chartRef: string, repositories: Record<string, string>): string | undefined {
  if (!chartRef.includes('/')) return undefined
  const [repoName] = chartRef.split('/')
  if (!repositories[repoName]) {
    return `Error: repository "${repoName}" not found. Run "helm repo add ${repoName} <url>" first.`
  }
  return undefined
}

function handleRepoAdd(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.url) {
    return { state, output: '"helm repo add" requires a repository name and a URL.', error: true }
  }
  const repositories = state.repositories ?? {}
  if (repositories[cmd.name]) {
    return { state, output: `Error: repository name "${cmd.name}" already exists.`, error: true }
  }
  return {
    state: { ...state, repositories: { ...repositories, [cmd.name]: cmd.url } },
    output: `"${cmd.name}" has been added to your repositories.`,
  }
}

function handleRepoList(state: HelmState): CommandResult {
  const repositories = state.repositories ?? {}
  const names = Object.keys(repositories)
  if (names.length === 0) return { state, output: 'No repositories to show.' }
  return { state, output: names.map((name) => `${name.padEnd(20)}${repositories[name]}`).join('\n') }
}

function handleRepoRemove(state: HelmState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"helm repo remove" requires a repository name.', error: true }
  const repositories = state.repositories ?? {}
  if (!repositories[cmd.name]) return { state, output: `Error: no repo named "${cmd.name}" found.`, error: true }
  const { [cmd.name]: _removed, ...rest } = repositories
  return { state: { ...state, repositories: rest }, output: `"${cmd.name}" has been removed from your repositories.` }
}
```

In `handleInstall` and `handleUpgrade`, right after the existing/not-installed guard and before `resolveChartRef` is called, add:

```ts
  const repoError = requireRepoIfQualified(cmd.chart, state.repositories ?? {})
  if (repoError) return { state, output: repoError, error: true }
```

Replace the 3 stub cases in `applyCommand` from Task 1:

```ts
    case 'repoAdd': return handleRepoAdd(state, cmd)
    case 'repoList': return handleRepoList(state)
    case 'repoRemove': return handleRepoRemove(state, cmd)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add helm repo add/list/remove and repo/chart-qualified install gating"
```

---

## Task 4: Chart values overrides (`--set`)

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleInstall`/`handleUpgrade` — merge `cmd.values` into the existing `values` object)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` — new `releaseValue` variant)
- Modify: `src/lib/game/levelManager.ts` (`checkObjective`)
- Modify: `src/lib/game/levelValidation.ts` (`VALID_CHECK_TYPES`, `validateObjectiveCheck`)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `simulator.test.ts`:

```ts
  describe('--set values', () => {
    it('install --set merges into the revision values, alongside the auto-populated version', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx --set replicas=3')!)
      expect(result.state.releases['web'].revisions[0].values).toEqual({ version: '1.0.0', replicas: '3' })
    })

    it('upgrade --set merges into the new revision values', () => {
      const state = stateWith({ web: release() }, { nginx: ['1.0.0', '1.2.0'] })
      const result = applyCommand(state, parseCommand('helm upgrade web nginx --set replicas=5')!)
      expect(result.state.releases['web'].revisions[1].values).toEqual({ version: '1.2.0', replicas: '5' })
    })
  })
```

Add to `levelManager.test.ts`:

```ts
  it('releaseValue matches the current revision values', () => {
    const state: HelmState = {
      releases: {
        web: release({
          revisions: [{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0', replicas: '3' }, status: 'deployed' }],
        }),
      },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'releaseValue', name: 'web', key: 'replicas', value: '3' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseValue', name: 'web', key: 'replicas', value: '5' }, state, [])).toBe(false)
  })
```

Add to `levelValidation.test.ts`:

```ts
  it('rejects a releaseValue check missing key or value', () => {
    const bad = validLevel({
      objectives: [{ description: 'x', check: { type: 'releaseValue', name: 'web', key: 'replicas' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/check\.value/)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts
```

- [ ] **Step 3: Merge `cmd.values` in `simulator.ts`**

In `handleInstall`, change:

```ts
    revisions: [{ number: 1, chart: resolved.ref, values: { version: resolved.version }, status: 'deployed' }],
```

to:

```ts
    revisions: [{ number: 1, chart: resolved.ref, values: { version: resolved.version, ...(cmd.values ?? {}) }, status: 'deployed' }],
```

In `handleUpgrade`, change:

```ts
    { number: nextNumber, chart: resolved.ref, values: { version: resolved.version }, status: 'deployed' },
```

to:

```ts
    { number: nextNumber, chart: resolved.ref, values: { version: resolved.version, ...(cmd.values ?? {}) }, status: 'deployed' },
```

(These are inline literals today — if Task 2/3's edits already pulled them into local `values`/`revision` variables, apply the equivalent merge at whichever point the `values` object is constructed.)

- [ ] **Step 4: Add `releaseValue` to `ObjectiveCheck` in `objectives.ts`**

```ts
  | { type: 'releaseValue'; name: string; key: string; value: string; namespace?: string }
```

- [ ] **Step 5: Add the case to `checkObjective` in `levelManager.ts`**

```ts
    case 'releaseValue': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return current.values[check.key] === check.value
    }
```

- [ ] **Step 6: Update `levelValidation.ts`**

Add `'releaseValue'` to `VALID_CHECK_TYPES`, and in `validateObjectiveCheck`:

```ts
  if (type === 'releaseValue') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (typeof check.key !== 'string' || check.key.length === 0) {
      fail(levelId, `objectives[${index}].check.key`, 'must be a non-empty string')
    }
    if (typeof check.value !== 'string') {
      fail(levelId, `objectives[${index}].check.value`, `must be a string (got ${JSON.stringify(check.value)})`)
    }
  }
```

- [ ] **Step 7: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts && pnpm check
```

- [ ] **Step 8: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelValidation.ts src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add --set values overrides and the releaseValue objective check"
```

---

## Task 5: Chart dependencies

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`chartNameOf`, `missingDependencies`, gate in `handleInstall`/`handleUpgrade`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  describe('chart dependencies', () => {
    it('rejects installing a chart whose dependency is not yet deployed', () => {
      const state: HelmState = {
        releases: {},
        availableCharts: { mysql: ['1.0.0'], wordpress: ['1.0.0'] },
        chartDependencies: { wordpress: ['mysql'] },
      }
      const result = applyCommand(state, parseCommand('helm install site wordpress')!)
      expect(result.error).toBe(true)
    })

    it('allows installing a chart once its dependency is deployed', () => {
      let state: HelmState = {
        releases: {},
        availableCharts: { mysql: ['1.0.0'], wordpress: ['1.0.0'] },
        chartDependencies: { wordpress: ['mysql'] },
      }
      state = applyCommand(state, parseCommand('helm install db mysql')!).state
      const result = applyCommand(state, parseCommand('helm install site wordpress')!)
      expect(result.error).toBeUndefined()
    })

    it('charts with no declared dependency are unaffected', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.error).toBeUndefined()
    })
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add the dependency helpers and gate in `simulator.ts`**

```ts
function chartNameOf(chartRef: string, availableCharts: Record<string, string[]>): string | undefined {
  for (const [name, versions] of Object.entries(availableCharts)) {
    if (versions.some((v) => `${name}-${v}` === chartRef)) return name
  }
  return undefined
}

function missingDependencies(chartName: string, state: HelmState): string[] {
  const deps = (state.chartDependencies ?? {})[chartName] ?? []
  if (deps.length === 0) return []
  const deployed = new Set(
    Object.values(state.releases)
      .filter((r) => r.status === 'deployed')
      .map((r) => chartNameOf(currentRevision(r).chart, state.availableCharts))
      .filter((n): n is string => n !== undefined),
  )
  return deps.filter((d) => !deployed.has(d))
}
```

In `handleInstall` and `handleUpgrade`, right after the `requireRepoIfQualified` check (Task 3) and before `resolveChartRef`, add:

```ts
  const missing = missingDependencies(cmd.chart, state)
  if (missing.length > 0) {
    return { state, output: `Error: chart "${cmd.chart}" requires ${missing.join(', ')} to be installed first.`, error: true }
  }
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add chart dependency gating (install/upgrade require dependency charts already deployed)"
```

---

## Task 6: Lifecycle hooks

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleInstall`/`handleUpgrade` — look up `chartHooks`, conditionally set `hooksRun`)
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` — new `hookRan` variant)
- Modify: `src/lib/game/levelManager.ts` (`checkObjective`)
- Modify: `src/lib/game/levelValidation.ts` (`VALID_CHECK_TYPES`, `validateObjectiveCheck`, `initialState.chartHooks`/`chartDependencies`/`repositories` optional-shape checks)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `simulator.test.ts`:

```ts
  describe('lifecycle hooks', () => {
    it('a preInstall hook fires on install and is recorded on the revision', () => {
      const state: HelmState = {
        releases: {},
        availableCharts: { redis: ['1.0.0'] },
        chartHooks: { redis: { preInstall: 'Ejecutando backup previo...' } },
      }
      const result = applyCommand(state, parseCommand('helm install cache redis')!)
      expect(result.output).toContain('Ejecutando backup previo...')
      expect(result.state.releases['cache'].revisions[0].hooksRun).toEqual(['pre-install'])
    })

    it('a postUpgrade hook fires on upgrade and is recorded on the new revision', () => {
      let state: HelmState = {
        releases: {},
        availableCharts: { nginx: ['1.0.0', '1.2.0'] },
        chartHooks: { nginx: { postUpgrade: 'Recargando configuración...' } },
      }
      state = applyCommand(state, parseCommand('helm install web nginx')!).state
      const result = applyCommand(state, parseCommand('helm upgrade web nginx')!)
      expect(result.output).toContain('Recargando configuración...')
      expect(result.state.releases['web'].revisions[1].hooksRun).toEqual(['post-upgrade'])
    })

    it('a chart with no declared hook never gets a hooksRun key', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('helm install web nginx')!)
      expect(result.state.releases['web'].revisions[0].hooksRun).toBeUndefined()
    })
  })
```

Add to `levelManager.test.ts`:

```ts
  it('hookRan matches when the current revision recorded the hook', () => {
    const state: HelmState = {
      releases: {
        web: release({
          revisions: [{ number: 1, chart: 'redis-1.0.0', values: { version: '1.0.0' }, status: 'deployed', hooksRun: ['pre-install'] }],
        }),
      },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'hookRan', name: 'web', hook: 'pre-install' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'hookRan', name: 'web', hook: 'post-upgrade' }, state, [])).toBe(false)
  })
```

Add to `levelValidation.test.ts`:

```ts
  it('rejects a hookRan check with an invalid hook name', () => {
    const bad = validLevel({ objectives: [{ description: 'x', check: { type: 'hookRan', name: 'web', hook: 'mid-flight' } }] })
    expect(() => assertValidLevel(bad)).toThrow(/check\.hook/)
  })

  it('accepts optional initialState.repositories/chartDependencies/chartHooks when they are objects', () => {
    expect(() =>
      assertValidLevel(
        validLevel({
          initialState: {
            releases: {},
            availableCharts: {},
            repositories: {},
            chartDependencies: {},
            chartHooks: {},
          },
        }),
      ),
    ).not.toThrow()
  })

  it('rejects a non-object initialState.chartHooks when present', () => {
    expect(() =>
      assertValidLevel(validLevel({ initialState: { releases: {}, availableCharts: {}, chartHooks: [] } })),
    ).toThrow(/chartHooks/)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts
```

- [ ] **Step 3: Wire hooks into `handleInstall`/`handleUpgrade` in `simulator.ts`**

In `handleInstall`, right before constructing the revision:

```ts
  const hook = (state.chartHooks ?? {})[cmd.chart]?.preInstall
```

Revision literal becomes:

```ts
  const revision: Revision = {
    number: 1,
    chart: resolved.ref,
    values: { version: resolved.version, ...(cmd.values ?? {}) },
    status: 'deployed',
    ...(hook ? { hooksRun: ['pre-install'] } : {}),
  }
```

Output becomes:

```ts
  const output = hook
    ? `Release "${cmd.name}" installed (${resolved.ref}, revision 1).\n${hook}`
    : `Release "${cmd.name}" installed (${resolved.ref}, revision 1).`
```

Symmetric change in `handleUpgrade` using `postUpgrade` / `'post-upgrade'`.

- [ ] **Step 4: Add `hookRan` to `ObjectiveCheck` in `objectives.ts`**

```ts
  | { type: 'hookRan'; name: string; hook: 'pre-install' | 'post-upgrade'; namespace?: string }
```

- [ ] **Step 5: Add the case to `checkObjective` in `levelManager.ts`**

```ts
    case 'hookRan': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return !!current.hooksRun?.includes(check.hook)
    }
```

- [ ] **Step 6: Update `levelValidation.ts`**

Add `'hookRan'` to `VALID_CHECK_TYPES`. In `validateObjectiveCheck`:

```ts
  if (type === 'hookRan') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (check.hook !== 'pre-install' && check.hook !== 'post-upgrade') {
      fail(levelId, `objectives[${index}].check.hook`, `must be one of pre-install|post-upgrade (got ${JSON.stringify(check.hook)})`)
    }
  }
```

In `assertValidLevel`, right after the existing `initialState.availableCharts` check, add the optional-collection shape checks called out in the spec's Risk Check (this is the step that closes the exact gap flagged for this repo):

```ts
  if (initialState.repositories !== undefined && !isRecord(initialState.repositories)) {
    fail(id, 'initialState.repositories', 'must be an object when present')
  }
  if (initialState.chartDependencies !== undefined && !isRecord(initialState.chartDependencies)) {
    fail(id, 'initialState.chartDependencies', 'must be an object when present')
  }
  if (initialState.chartHooks !== undefined && !isRecord(initialState.chartHooks)) {
    fail(id, 'initialState.chartHooks', 'must be an object when present')
  }
```

- [ ] **Step 7: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts && pnpm check && pnpm exec vitest run
```

- [ ] **Step 8: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelValidation.ts src/lib/engine/simulator.test.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add pre-install/post-upgrade lifecycle hooks, hookRan check, and initialState optional-collection validation"
```

---

## Task 7: The `advanced` tier — unlock gating, UI, and 9-10 new levels

**Files:**
- Modify: `src/lib/game/levelManager.ts` (`getUnlockedLevels` — gate `advanced` behind all `challenges` completed)
- Modify: `src/screens/LevelSelect.svelte` (lock message — category-aware)
- Create: `src/levels/advanced/advanced-01.json` .. `advanced-10.json` (adjust count during authoring; write complete JSON, no placeholders)
- Modify: `src/levels/index.ts`
- Test: `src/lib/game/levelManager.unlock.test.ts`, `src/levels/index.test.ts`

- [ ] **Step 1: Write the failing unlock tests**

In `levelManager.unlock.test.ts`, widen the local `level()` helper's category union to `'basics' | 'challenges' | 'advanced'`, and add:

```ts
  it('keeps advanced locked until every challenges level is completed, even if all basics are done', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))
    registerLevel(level('advanced-a', 'advanced'))

    const basicsOnlyComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(basicsOnlyComplete).not.toContain('advanced-a')
  })

  it('unlocks advanced once every basics and challenges level is completed', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))
    registerLevel(level('advanced-a', 'advanced'))

    const allComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-a': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(allComplete).toContain('advanced-a')
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/game/levelManager.unlock.test.ts
```

- [ ] **Step 3: Update `getUnlockedLevels` in `levelManager.ts`**

Change:

```ts
export function getUnlockedLevels(progress: Record<string, LevelProgress>): string[] {
  const allLevels = getAllLevels()
  const basics = allLevels.filter((l) => l.category === 'basics')
  const allBasicsComplete = basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)

  return allLevels
    .filter((l) => l.category === 'basics' || allBasicsComplete)
    .map((l) => l.id)
}
```

to:

```ts
export function getUnlockedLevels(progress: Record<string, LevelProgress>): string[] {
  const allLevels = getAllLevels()
  const basics = allLevels.filter((l) => l.category === 'basics')
  const challenges = allLevels.filter((l) => l.category === 'challenges')
  const allBasicsComplete = basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
  const allChallengesComplete = challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)

  return allLevels
    .filter((l) => {
      if (l.category === 'basics') return true
      if (l.category === 'challenges') return allBasicsComplete
      return allBasicsComplete && allChallengesComplete
    })
    .map((l) => l.id)
}
```

- [ ] **Step 4: Run the unlock tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/game/levelManager.unlock.test.ts
```

- [ ] **Step 5: Update the lock message in `LevelSelect.svelte`**

Change:

```svelte
          {#if !isUnlocked}
            <span class="lock">🔒 Completá todos los niveles básicos para desbloquear</span>
          {/if}
```

to:

```svelte
          {#if !isUnlocked}
            <span class="lock">
              🔒 {level.category === 'advanced'
                ? 'Completá todos los niveles de challenges para desbloquear'
                : 'Completá todos los niveles básicos para desbloquear'}
            </span>
          {/if}
```

- [ ] **Step 6: Author 9-10 `advanced` level JSON files in `src/levels/advanced/`**

One concept-cluster per level, hints revealed incrementally (matching the existing `hints: string[]` + `maxCommands` convention). Suggested breakdown — adjust exact commands/wording during authoring, but keep every level a complete, real, solvable JSON file:

1. **advanced-01** — first repo add. `initialState`: empty releases, `availableCharts: { nginx: ['1.0.0'] }`, no repos yet. Objective: `commandRan` verb `repoAdd` name `bitnami`.
2. **advanced-02** — install from a `repo/chart` reference. `availableCharts: { 'bitnami/nginx': ['1.0.0'] }`. Objectives: `releaseStatus` web deployed + `releaseRevision` web 1 (solution requires `helm repo add bitnami <url>` first, then `helm install web bitnami/nginx`).
3. **advanced-03** — `--set` on install. Objective: `releaseValue` web `replicas` `3` + `releaseStatus` web deployed.
4. **advanced-04** — `--set` on upgrade. Pre-seed a deployed release at revision 1; solution is `helm upgrade web nginx --set replicas=5`. Objectives: `releaseValue` web `replicas` `5` + `releaseRevision` web 2.
5. **advanced-05** — chart dependency ordering. `availableCharts: { mysql: [...], wordpress: [...] }`, `chartDependencies: { wordpress: ['mysql'] }`. Objectives: `releaseStatus` db deployed + `releaseStatus` site deployed (solution must install mysql before wordpress).
6. **advanced-06** — two namespaces, same release name. Objectives: `releaseStatus` web deployed namespace `staging` + `releaseStatus` web deployed namespace `production`.
7. **advanced-07** — namespace-scoped uninstall proving isolation. Pre-seed both namespaced releases via `initialState`; solution `helm uninstall web -n staging`. Objectives: `releaseStatus` web uninstalled namespace `staging` + `releaseStatus` web deployed namespace `production`.
8. **advanced-08** — pre-install hook. `chartHooks: { redis: { preInstall: '...' } }`. Objectives: `hookRan` cache `pre-install` + `releaseStatus` cache deployed.
9. **advanced-09** — post-upgrade hook. `chartHooks: { nginx: { postUpgrade: '...' } }`, pre-seed a deployed release. Objectives: `hookRan` web `post-upgrade` + `releaseRevision` web 2.
10. **advanced-10 (capstone)** — combine repo + dependency + namespace + values + hook: chart `bitnami/wordpress` depends on `bitnami/mysql`, both behind the `bitnami` repo, `bitnami/wordpress` has a `preInstall` hook, install both into namespace `prod` with a `--set` value on the dependent chart. Objectives spanning `commandRan` (repoAdd), `releaseStatus` (both releases, namespace `prod`), `releaseValue`, and `hookRan`.

Every level JSON must fully enumerate `initialState` exactly like the 8 shipped levels do (`releases`, `availableCharts`, plus whichever of `repositories`/`chartDependencies`/`chartHooks` that level needs — omit the ones it doesn't need, since they're optional).

- [ ] **Step 7: Wire into `src/levels/index.ts`**

Add the 10 imports (from `./advanced/advanced-01.json` etc.) and 10 entries to `RAW_LEVELS`, following the exact existing pattern for `challenges01`..`challenges04`.

- [ ] **Step 8: Update `src/levels/index.test.ts`**

- Add a real, hand-verified solution for every new level to the `SOLUTIONS` map (each solution must be re-checked by actually tracing it through `applyCommand` — do not guess).
- Change `'registers exactly 8 levels'` to the new total (18, if all 10 are authored — adjust to the actual final count).
- Change `'has exactly 4 basics levels and 4 challenges levels'` to also assert the new `advanced` count:

```ts
  it('has exactly 4 basics levels, 4 challenges levels, and N advanced levels', () => {
    const basics = getAllLevels().filter((l) => l.category === 'basics')
    const challenges = getAllLevels().filter((l) => l.category === 'challenges')
    const advanced = getAllLevels().filter((l) => l.category === 'advanced')
    expect(basics.length).toBe(4)
    expect(challenges.length).toBe(4)
    expect(advanced.length).toBe(/* actual count */)
  })
```

- [ ] **Step 9: Run the full suite**

```bash
pnpm exec vitest run
```

Expected: every new level registers without a validation throw, and every new level's scripted solution satisfies all its objectives when replayed through the real engine (the solvability harness is the actual regression test here — do not consider Task 7 done until every one of the new `it(`solving ${level.id}...`)` cases is green).

- [ ] **Step 10: Commit**

```bash
git add src/lib/game/levelManager.ts src/screens/LevelSelect.svelte src/levels/advanced/*.json src/levels/index.ts src/levels/index.test.ts src/lib/game/levelManager.unlock.test.ts
git commit -m "feat: add advanced tier — N new levels (values, repos, dependencies, namespaces, hooks), gated behind all challenges"
```

---

## Task 8: Full regression check + push

**Files:** none (verification + repository operation only)

- [ ] **Step 1: Full verification**

```bash
pnpm check && pnpm exec vitest run
```

Confirm 0 type errors and every test passing, including all 8 pre-existing levels' solvability cases (unchanged) and every new `advanced` level's solvability case.

- [ ] **Step 2: Self-review pass**

Re-read the diff for the whole wave (`git diff origin/master..HEAD -- src/lib src/levels`) with the spec's Risk Check in hand: confirm every new `ObjectiveCheck` variant and every new optional `initialState` collection has a matching `levelValidation.ts` guard, and confirm no existing shipped level JSON was touched (`git diff origin/master..HEAD -- src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json src/levels/challenges/` should be empty).

- [ ] **Step 3: Push**

```bash
git log origin/master..HEAD --oneline
git push
```

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** all 5 mechanics (values overrides, repositories, dependencies, namespaces, hooks) plus the `advanced` tier are covered across 8 tasks. Explicit non-goals from the spec (auto-installing dependencies, real repo HTTP fetching, hook Job simulation, namespace CRUD, `helm search`/`template`/`diff`/`--dry-run`, reworking the chart-ref string format) are respected — no task implements any of them.

**Backward-compatibility verification built into each task:** Task 2 (namespaces) and Task 6 (hooks) both include an explicit test proving the no-flag/no-hook path is byte-identical to today's behavior, not just an argument in the spec. Task 1's parser changes rely on `toEqual`'s documented behavior of ignoring `undefined` properties — verified against the actual existing test literals during design, not assumed.

**The levelValidation risk is threaded through every task that needs it**, not deferred to one cleanup task: Task 1 (verbs/category), Task 2 (namespace field), Task 4 (releaseValue), Task 6 (hookRan + the three optional-collection shape checks). This directly follows the spec's Risk Check and the Global Constraints section above.

**Placeholder scan:** every task has real, complete code reflecting the actual current state of each file (verified live before writing this plan). Task 7's 10 level JSONs are described by topic/objective rather than literal JSON, matching how this pattern was already handled in the sibling `oh-my-docker` Wave 2a plan — hint wording and exact command sequences are an authoring judgment call, not a design decision.
