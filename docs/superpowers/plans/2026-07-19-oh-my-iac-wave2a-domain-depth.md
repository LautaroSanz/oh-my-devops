# oh-my-iac: Wave 2a Implementation Plan

**Goal:** Add resource dependencies (+ destroy/apply ordering), variables (validation + interpolation), modules (grouping), workspaces (isolated state), and state locking to the engine, plus 9 new `advanced-*` levels teaching them, gated behind completing all `challenges-*` levels — closing the domain-depth gap identified in the Wave 2a design.

**Architecture:** One guard/handler addition per verb in `simulator.ts` (existing convention, unchanged), additive-only fields on `resources.ts` types, new `ObjectiveCheck` variants following the existing hand-written-switch convention in `levelManager.ts`, two-token verb matching in `parser.ts` (same technique already used by sibling repo `oh-my-docker`).

**Tech Stack:** TypeScript, Vitest, pnpm, SvelteKit.

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-iac` first. Confirmed style: no semicolons, single quotes (grep-verified against `simulator.ts`/`parser.ts`/`levelManager.ts` before writing this plan).

## Global Constraints (apply to every task below)

1. **No timers, no `Math.random()`, no real elapsed time anywhere in new code.** The "second operator" holding a state lock is simulated purely via level-authored `initialState.lock` — never a real second session.
2. **Every existing required field on every existing type keeps its exact shape.** All new fields (`dependsOn`, `module` on `ResourceState`; `variables`, `workspaces`, `currentWorkspace`, `lock` on `IacState`) are optional and default to absent/undefined. All new logic branches must be unreachable no-ops when the field is absent — verify this empirically against the full test suite after every task, not just by inspection.
3. **Validator risk (read this before every task that adds a field/verb/check-type):** `assertValidLevel` in `src/lib/game/levelValidation.ts` returns the original object (`data as Level`) rather than reconstructing a literal, so the classic "silently stripped field" regression from sibling repos does NOT apply here. The real risk in THIS repo is different: the validator has **two separate, hand-maintained enum sets that are easy to forget** —
   - `VALID_VERBS` (line 4 of `levelValidation.ts`) — a **second, independent copy** of the verb list, NOT imported from `parser.ts`'s own `VALID_VERBS`. Every new verb added to `IacVerb` in this plan MUST be added to both places.
   - `VALID_CHECK_TYPES` (line 5-10) — every new `ObjectiveCheck` variant's `type` string MUST be added here, with a matching branch in `validateObjectiveCheck`.
   Additionally, every new optional field on `ResourceState`/`IacState` needs a validation branch (accepting absence, validating shape when present) in `validateResourceState`/`validateInitialState`. **Do this in the SAME task/commit that introduces the field** — do not defer to a later "validator sweep" task.
4. **No shipped level JSON file changes required.** Confirmed by design: none of the 8 existing levels use any new field/verb/check-type. Verify per-task via `pnpm exec vitest run src/levels/index.test.ts` (checks all 8 still register and solve).
5. **`ParsedCommand.value` is conditionally set (only for `varSet`), never unconditionally defaulted.** This means, unlike `oh-my-docker`'s `repeatedFlags` precedent, existing `toEqual({ verb, flags, args })`-shape assertions in `parser.test.ts` do NOT need updating — confirm this stays true as you add each verb (run the existing parser tests after each parser change).
6. **Run the full suite + typecheck after every task:** `pnpm exec vitest run` and `pnpm check`. Both must be 0 failures/0 errors before moving to the next task or committing.
7. **Commit after each task** with a conventional-commit message (`feat:`/`test:`/`docs:`), matching this repo's existing history style (imperative, present tense, no attribution trailer needed).

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-iac/docs/superpowers/specs/2026-07-19-oh-my-iac-wave2a-domain-depth-design.md`

---

## Task 1: Types + parser foundation (compound verbs, `value` field, new state fields)

**Files:**
- Modify: `src/lib/engine/resources.ts`
- Modify: `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Produces:** `VariableState`, extended `ResourceState` (`dependsOn?`, `module?`), extended `IacState` (`variables?`, `workspaces?`, `currentWorkspace?`, `lock?`), extended `IacVerb` (7 new members), extended `ParsedCommand` (`value?`). Every later task depends on these.

- [ ] **Step 1: Write the failing parser tests**

Add to `src/lib/engine/parser.test.ts`:

```ts
  it('parses iac var set with name and value', () => {
    expect(parseCommand('iac var set size large')).toEqual({
      verb: 'varSet', name: 'size', value: 'large', flags: {}, args: ['size', 'large'],
    })
  })

  it('parses iac var list', () => {
    expect(parseCommand('iac var list')).toEqual({ verb: 'varList', flags: {}, args: [] })
  })

  it('parses iac workspace new with a name', () => {
    const cmd = parseCommand('iac workspace new prod')
    expect(cmd?.verb).toBe('workspaceNew')
    expect(cmd?.name).toBe('prod')
  })

  it('parses iac workspace select with a name', () => {
    const cmd = parseCommand('iac workspace select prod')
    expect(cmd?.verb).toBe('workspaceSelect')
    expect(cmd?.name).toBe('prod')
  })

  it('parses iac workspace list', () => {
    expect(parseCommand('iac workspace list')).toEqual({ verb: 'workspaceList', flags: {}, args: [] })
  })

  it('parses iac state lock', () => {
    expect(parseCommand('iac state lock')).toEqual({ verb: 'stateLock', flags: {}, args: [] })
  })

  it('parses iac state unlock with --force', () => {
    const cmd = parseCommand('iac state unlock --force')
    expect(cmd?.verb).toBe('stateUnlock')
    expect(cmd?.flags['force']).toBe(true)
  })

  it('plain iac state (no subcommand) still parses as the state verb', () => {
    expect(parseCommand('iac state')).toEqual({ verb: 'state', flags: {}, args: [] })
  })

  it('rejects "iac var" and "iac workspace" with no subcommand', () => {
    expect(parseCommand('iac var')).toBeNull()
    expect(parseCommand('iac workspace')).toBeNull()
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts
```

- [ ] **Step 3: Add the new types to `resources.ts`**

```ts
export interface ResourceState {
  type: string
  name: string
  attributes: Record<string, string>
  status: ResourceStatus
  desiredAttributes: Record<string, string>
  dependsOn?: string[]
  module?: string
}

export interface VariableState {
  value: string
  allowedValues?: string[]
}

export interface IacState {
  resources: Record<string, ResourceState>
  variables?: Record<string, VariableState>
  workspaces?: Record<string, Record<string, ResourceState>>
  currentWorkspace?: string
  lock?: { holder: string } | null
}

export type IacVerb =
  | 'plan' | 'apply' | 'destroy' | 'state' | 'show' | 'import'
  | 'varSet' | 'varList'
  | 'workspaceNew' | 'workspaceSelect' | 'workspaceList'
  | 'stateLock' | 'stateUnlock'

export interface ParsedCommand {
  verb: IacVerb
  name?: string
  value?: string
  flags: Record<string, string | boolean>
  args: string[]
}
```

- [ ] **Step 4: Add two-token verb matching to `parser.ts`**

Replace the flat `VALID_VERBS`-only check with a `matchVerb` helper (same technique as `oh-my-docker`'s parser):

```ts
const SINGLE_WORD_VERBS: ReadonlySet<string> = new Set(['plan', 'apply', 'destroy', 'state', 'show', 'import'])

interface VerbMatch {
  verb: IacVerb
  nextIndex: number
}

function matchVerb(tokens: string[]): VerbMatch | null {
  const first = tokens[1]

  if (first === 'var' && tokens[2] === 'set') return { verb: 'varSet', nextIndex: 3 }
  if (first === 'var' && tokens[2] === 'list') return { verb: 'varList', nextIndex: 3 }
  if (first === 'workspace' && tokens[2] === 'new') return { verb: 'workspaceNew', nextIndex: 3 }
  if (first === 'workspace' && tokens[2] === 'select') return { verb: 'workspaceSelect', nextIndex: 3 }
  if (first === 'workspace' && tokens[2] === 'list') return { verb: 'workspaceList', nextIndex: 3 }
  if (first === 'state' && tokens[2] === 'lock') return { verb: 'stateLock', nextIndex: 3 }
  if (first === 'state' && tokens[2] === 'unlock') return { verb: 'stateUnlock', nextIndex: 3 }
  if (SINGLE_WORD_VERBS.has(first)) return { verb: first as IacVerb, nextIndex: 2 }

  return null
}
```

Update `parseCommand` to use `matchVerb(tokens)` instead of the current `VALID_VERBS.has(verb)` check, starting flag/positional parsing at `match.nextIndex` instead of the hardcoded `2`. After building `cmd`, extend the name/value wiring:

```ts
  if (VERBS_WITH_NAME_ARG.has(verb)) {
    cmd.name = positional[0]
  } else if (verb === 'varSet') {
    cmd.name = positional[0]
    cmd.value = positional[1]
  } else if (verb === 'workspaceNew' || verb === 'workspaceSelect') {
    cmd.name = positional[0]
  }
```

(`VERBS_WITH_NAME_ARG` stays `destroy`/`show`/`import`, unchanged.)

- [ ] **Step 5: Run to verify it passes (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts
pnpm check
```

- [ ] **Step 6: Full suite sanity check + commit**

```bash
pnpm exec vitest run
pnpm check
git add src/lib/engine/resources.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add dependency/module/variable/workspace/lock types and compound verb parsing"
```

---

## Task 2: Resource dependencies + destroy/apply ordering

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/game/levelValidation.ts` (`validateResourceState` — `dependsOn`)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Write failing simulator tests**

Add to `src/lib/engine/simulator.test.ts` (inside `describe('apply', ...)` and `describe('destroy', ...)`):

```ts
    it('blocks apply when a dependency is unmanaged', () => {
      const state = stateWith(
        resource({ type: 'network', name: 'vpc', status: 'unmanaged', attributes: { cidr: '10.0.0.0/16' }, desiredAttributes: { cidr: '10.0.0.0/16' } }),
        resource({ type: 'instance', name: 'web', status: 'planned', dependsOn: ['network.vpc'] }),
      )
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('instance.web')
    })

    it('applies a resource once its dependency is already applied', () => {
      const state = stateWith(
        resource({ type: 'network', name: 'vpc', status: 'applied' }),
        resource({ type: 'instance', name: 'web', status: 'planned', dependsOn: ['network.vpc'] }),
      )
      const result = applyCommand(state, parseCommand('iac apply')!)
      expect(result.error).toBeUndefined()
      expect(result.state.resources['instance.web'].status).toBe('applied')
    })
```

```ts
    it('blocks destroying a resource that another still depends on', () => {
      const state = stateWith(
        resource({ type: 'network', name: 'vpc', status: 'applied' }),
        resource({ type: 'instance', name: 'web', status: 'applied', dependsOn: ['network.vpc'] }),
      )
      const result = applyCommand(state, parseCommand('iac destroy network.vpc')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('instance.web')
    })

    it('allows destroying a resource once its dependent is gone', () => {
      const state = stateWith(resource({ type: 'network', name: 'vpc', status: 'applied' }))
      const result = applyCommand(state, parseCommand('iac destroy network.vpc')!)
      expect(result.error).toBeUndefined()
    })
```

- [ ] **Step 2: RED**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Implement in `simulator.ts`**

```ts
function handleApply(state: IacState): CommandResult {
  const toApply = Object.values(state.resources).filter((r) => r.status === 'planned' || r.status === 'drifted')
  if (toApply.length === 0) return { state, output: 'Nothing to apply.', error: true }

  const blocked = toApply.filter((r) =>
    (r.dependsOn ?? []).some((depKey) => {
      const dep = state.resources[depKey]
      return !dep || dep.status === 'unmanaged'
    }),
  )
  if (blocked.length > 0) {
    const names = blocked.map(resourceKey).join(', ')
    return { state, output: `Error: cannot apply ${names}: unmet dependencies. Resolve them first (e.g. import them).`, error: true }
  }

  const resources = { ...state.resources }
  for (const r of toApply) {
    resources[resourceKey(r)] = { ...r, attributes: { ...r.desiredAttributes }, status: 'applied' }
  }
  return { state: { ...state, resources }, output: `Applied ${toApply.length} resource(s).` }
}
```

```ts
function handleDestroy(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac destroy" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }
  if (resource.status === 'unmanaged') {
    return { state, output: `Error: ${cmd.name} is not managed. Use import first.`, error: true }
  }

  const dependents = Object.values(state.resources).filter((r) => (r.dependsOn ?? []).includes(cmd.name!))
  if (dependents.length > 0) {
    const names = dependents.map(resourceKey).join(', ')
    return { state, output: `Error: cannot destroy ${cmd.name}: still depended on by ${names}. Destroy those first.`, error: true }
  }

  const { [cmd.name]: _removed, ...rest } = state.resources
  return { state: { ...state, resources: rest }, output: `Destroyed ${cmd.name}.` }
}
```

(Note: `handleApply`/`handleDestroy` now spread `...state` instead of returning `{ resources }` bare — required so `variables`/`workspaces`/`currentWorkspace`/`lock` survive unchanged across every command. Apply this `{ ...state, resources }` spread pattern consistently in every handler touched from here on, including `handleImport` in Task 3.)

- [ ] **Step 4: Add validator coverage — `dependsOn` on `ResourceState`**

In `levelValidation.ts`'s `validateResourceState`, add:

```ts
  if (value.dependsOn !== undefined) {
    if (!Array.isArray(value.dependsOn) || !value.dependsOn.every((d) => typeof d === 'string')) {
      errors.push(`resources.${key}.dependsOn must be an array of strings when present`)
    }
  }
```

Add to `levelValidation.test.ts`:

```ts
  it('accepts a resource with a valid dependsOn array', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].dependsOn = ['network.vpc']
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a resource with a non-array dependsOn', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].dependsOn = 'network.vpc'
    expect(validateLevel(level).some((e) => e.includes('dependsOn'))).toBe(true)
  })
```

- [ ] **Step 5: GREEN + full suite + typecheck**

```bash
pnpm exec vitest run
pnpm check
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: enforce resource dependency ordering on apply and destroy"
```

---

## Task 3: Variables — validation + interpolation

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/game/objectives.ts` (`ObjectiveCheck` — `variableEquals`)
- Modify: `src/lib/game/levelManager.ts` (`checkObjective` — `variableEquals` branch)
- Modify: `src/lib/game/levelValidation.ts` (`variables` on `initialState`, `variableEquals` check, `varSet`/`varList` verbs)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Write failing simulator tests**

Add a new `describe('variables', ...)` block to `simulator.test.ts`:

```ts
describe('variables', () => {
  function stateWithVar(variables: Record<string, { value: string; allowedValues?: string[] }>, ...resources: ResourceState[]): IacState {
    return { ...stateWith(...resources), variables }
  }

  it('var set overwrites a declared variable\'s value', () => {
    const state = stateWithVar({ size: { value: 'small' } })
    const result = applyCommand(state, parseCommand('iac var set size large')!)
    expect(result.error).toBeUndefined()
    expect(result.state.variables?.size.value).toBe('large')
  })

  it('var set rejects an undeclared variable', () => {
    const state = stateWithVar({})
    const result = applyCommand(state, parseCommand('iac var set size large')!)
    expect(result.error).toBe(true)
  })

  it('var set rejects a value outside allowedValues', () => {
    const state = stateWithVar({ size: { value: 'small', allowedValues: ['small', 'large'] } })
    const result = applyCommand(state, parseCommand('iac var set size huge')!)
    expect(result.error).toBe(true)
  })

  it('var list prints every declared variable', () => {
    const state = stateWithVar({ size: { value: 'small' } })
    const result = applyCommand(state, parseCommand('iac var list')!)
    expect(result.output).toContain('size = small')
  })

  it('apply resolves a ${var.NAME} token in desiredAttributes', () => {
    const state = stateWithVar(
      { size: { value: 'large' } },
      resource({ status: 'planned', desiredAttributes: { size: '${var.size}' } }),
    )
    const result = applyCommand(state, parseCommand('iac apply')!)
    expect(result.error).toBeUndefined()
    expect(result.state.resources['instance.web'].attributes.size).toBe('large')
  })

  it('apply errors when a referenced variable is not declared', () => {
    const state = stateWithVar({}, resource({ status: 'planned', desiredAttributes: { size: '${var.size}' } }))
    const result = applyCommand(state, parseCommand('iac apply')!)
    expect(result.error).toBe(true)
  })
})
```

- [ ] **Step 2: RED**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Implement `simulator.ts`**

Add a shared resolver above the handlers:

```ts
const VAR_TOKEN = /^\$\{var\.([a-zA-Z0-9_-]+)\}$/

function resolveAttributes(
  attrs: Record<string, string>,
  variables: Record<string, { value: string }> | undefined,
): { resolved: Record<string, string>; missing?: string } {
  const resolved: Record<string, string> = {}
  for (const [k, v] of Object.entries(attrs)) {
    const match = VAR_TOKEN.exec(v)
    if (!match) {
      resolved[k] = v
      continue
    }
    const variable = variables?.[match[1]]
    if (!variable) return { resolved, missing: match[1] }
    resolved[k] = variable.value
  }
  return { resolved }
}
```

Update `handleApply` to resolve before copying (replacing the plain `{ ...r.desiredAttributes }` copy from Task 2):

```ts
function handleApply(state: IacState): CommandResult {
  const toApply = Object.values(state.resources).filter((r) => r.status === 'planned' || r.status === 'drifted')
  if (toApply.length === 0) return { state, output: 'Nothing to apply.', error: true }

  const blocked = toApply.filter((r) =>
    (r.dependsOn ?? []).some((depKey) => {
      const dep = state.resources[depKey]
      return !dep || dep.status === 'unmanaged'
    }),
  )
  if (blocked.length > 0) {
    const names = blocked.map(resourceKey).join(', ')
    return { state, output: `Error: cannot apply ${names}: unmet dependencies. Resolve them first (e.g. import them).`, error: true }
  }

  const resolvedAttrs: Record<string, Record<string, string>> = {}
  for (const r of toApply) {
    const { resolved, missing } = resolveAttributes(r.desiredAttributes, state.variables)
    if (missing) {
      return { state, output: `Error: variable "${missing}" is not set. Use "iac var set ${missing} <value>" first.`, error: true }
    }
    resolvedAttrs[resourceKey(r)] = resolved
  }

  const resources = { ...state.resources }
  for (const r of toApply) {
    resources[resourceKey(r)] = { ...r, attributes: resolvedAttrs[resourceKey(r)], status: 'applied' }
  }
  return { state: { ...state, resources }, output: `Applied ${toApply.length} resource(s).` }
}
```

Update `handleImport` similarly (resolve before the `attributesMatch` comparison):

```ts
function handleImport(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac import" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }
  if (resource.status !== 'unmanaged') {
    return { state, output: `Error: ${cmd.name} is already managed.`, error: true }
  }

  const { resolved, missing } = resolveAttributes(resource.desiredAttributes, state.variables)
  if (missing) {
    return { state, output: `Error: variable "${missing}" is not set. Use "iac var set ${missing} <value>" first.`, error: true }
  }

  const newStatus = attributesMatch(resource.attributes, resolved) ? 'applied' : 'drifted'
  return {
    state: { ...state, resources: { ...state.resources, [cmd.name]: { ...resource, status: newStatus } } },
    output: `Imported ${cmd.name} (${newStatus}).`,
  }
}
```

Add the two new handlers and wire them into `applyCommand`'s switch:

```ts
function handleVarSet(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac var set" requires a variable name.', error: true }
  if (cmd.value === undefined) return { state, output: '"iac var set" requires a value.', error: true }

  const existing = state.variables?.[cmd.name]
  if (!existing) {
    return { state, output: `Error: unknown variable "${cmd.name}". It must be declared in the configuration.`, error: true }
  }
  if (existing.allowedValues && !existing.allowedValues.includes(cmd.value)) {
    return { state, output: `Error: invalid value for variable "${cmd.name}". Allowed values: ${existing.allowedValues.join(', ')}.`, error: true }
  }

  const variables = { ...state.variables, [cmd.name]: { ...existing, value: cmd.value } }
  return { state: { ...state, variables }, output: `Set variable "${cmd.name}" = "${cmd.value}".` }
}

function handleVarList(state: IacState): CommandResult {
  const entries = Object.entries(state.variables ?? {})
  if (entries.length === 0) return { state, output: 'No variables declared.' }
  return { state, output: entries.map(([k, v]) => `${k} = ${v.value}`).join('\n') }
}
```

Add `case 'varSet': return handleVarSet(state, cmd)` and `case 'varList': return handleVarList(state)` to `applyCommand`'s switch.

- [ ] **Step 4: Add the `variableEquals` check type**

In `objectives.ts`:

```ts
export type ObjectiveCheck =
  | { type: 'resourceStatus'; name: string; status: ResourceStatus }
  | { type: 'allSynced' }
  | { type: 'resourceNotExists'; name: string }
  | { type: 'commandRan'; verb: IacVerb; name?: string }
  | { type: 'variableEquals'; name: string; value: string }
```

In `levelManager.ts`'s `checkObjective` switch:

```ts
    case 'variableEquals':
      return state.variables?.[check.name]?.value === check.value
```

Add to `levelManager.test.ts`:

```ts
  it('variableEquals matches a variable\'s current value', () => {
    const state: IacState = { resources: {}, variables: { size: { value: 'large' } } }
    expect(checkObjective({ type: 'variableEquals', name: 'size', value: 'large' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'variableEquals', name: 'size', value: 'small' }, state, [])).toBe(false)
  })

  it('variableEquals is false when the variable is undeclared', () => {
    expect(checkObjective({ type: 'variableEquals', name: 'size', value: 'large' }, { resources: {} }, [])).toBe(false)
  })
```

- [ ] **Step 5: Validator coverage — `variables` on `initialState`, `varSet`/`varList` verbs, `variableEquals` check type**

In `levelValidation.ts`:

```ts
const VALID_VERBS: ReadonlySet<string> = new Set([
  'plan', 'apply', 'destroy', 'state', 'show', 'import',
  'varSet', 'varList', 'workspaceNew', 'workspaceSelect', 'workspaceList', 'stateLock', 'stateUnlock',
])

const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'resourceStatus', 'allSynced', 'resourceNotExists', 'commandRan',
  'moduleSynced', 'variableEquals', 'workspaceIs',
])
```

(Adding the full final verb/check-type sets now, in this task, since they're simple string constants — but the corresponding `validateObjectiveCheck`/`validateInitialState` BRANCHES for `moduleSynced`/`workspaceIs` are only added in Tasks 4/5 respectively, when those mechanics land. Until then, `moduleSynced`/`workspaceIs` pass the `VALID_CHECK_TYPES` gate but fall through `validateObjectiveCheck`'s `if/else if` chain with no extra field validation — acceptable as a strictly-narrower-than-final intermediate state, since no level uses them yet.)

Add a `validateVariables` helper, called from `validateInitialState`:

```ts
function isVariableState(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (typeof value.value !== 'string') return false
  if (value.allowedValues !== undefined) {
    if (!Array.isArray(value.allowedValues) || !value.allowedValues.every((v) => typeof v === 'string')) return false
  }
  return true
}

function validateVariables(value: unknown, errors: string[]): void {
  if (value === undefined) return
  if (!isRecord(value)) {
    errors.push('initialState.variables must be an object when present')
    return
  }
  for (const [key, v] of Object.entries(value)) {
    if (!isVariableState(v)) errors.push(`initialState.variables.${key} must be { value: string; allowedValues?: string[] }`)
  }
}
```

Call `validateVariables(value.variables, errors)` inside `validateInitialState` (after the existing `resources` validation).

Add the `variableEquals` branch to `validateObjectiveCheck`:

```ts
  } else if (checkType === 'variableEquals') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
    if (typeof value.value !== 'string') {
      errors.push(`objectives[${index}].check.value must be a string`)
    }
```

Add to `levelValidation.test.ts`:

```ts
  it('accepts a level with declared variables', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.variables = { size: { value: 'small', allowedValues: ['small', 'large'] } }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a malformed variable declaration', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.variables = { size: { allowedValues: ['small'] } }
    expect(validateLevel(level).some((e) => e.includes('initialState.variables.size'))).toBe(true)
  })

  it('accepts a variableEquals check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'variableEquals', name: 'size', value: 'large' }
    expect(validateLevel(level)).toEqual([])
  })

  it('accepts a commandRan check referencing the new verbs', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'varSet' }
    expect(validateLevel(level)).toEqual([])
  })
```

- [ ] **Step 6: GREEN + full suite + typecheck**

```bash
pnpm exec vitest run
pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add declared variables with validation and desiredAttributes interpolation"
```

---

## Task 4: Modules (grouping + `moduleSynced`)

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleState` gains `--module` filtering)
- Modify: `src/lib/game/objectives.ts` (`moduleSynced`)
- Modify: `src/lib/game/levelManager.ts` (`checkObjective` branch)
- Modify: `src/lib/game/levelValidation.ts` (`module` field, `moduleSynced` check branch)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Failing tests**

Add to `simulator.test.ts` inside `describe('state', ...)`:

```ts
    it('filters by --module when given', () => {
      const state = stateWith(
        resource({ type: 'instance', name: 'web', status: 'applied', module: 'frontend' }),
        resource({ type: 'database', name: 'main', status: 'applied', module: 'backend' }),
      )
      const result = applyCommand(state, parseCommand('iac state --module frontend')!)
      expect(result.output).toContain('instance.web')
      expect(result.output).not.toContain('database.main')
    })

    it('reports no resources for an empty module filter', () => {
      const state = stateWith(resource({ status: 'applied', module: 'frontend' }))
      const result = applyCommand(state, parseCommand('iac state --module backend')!)
      expect(result.output).toContain('No resources in module')
    })
```

- [ ] **Step 2: RED**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Implement**

Update `handleState`'s signature to accept `cmd` and update its call site in `applyCommand`'s switch (`case 'state': return handleState(state, cmd)`):

```ts
function handleState(state: IacState, cmd: ParsedCommand): CommandResult {
  const moduleFilter = typeof cmd.flags['module'] === 'string' ? cmd.flags['module'] : undefined
  const entries = Object.values(state.resources).filter((r) => !moduleFilter || r.module === moduleFilter)

  if (entries.length === 0) {
    return { state, output: moduleFilter ? `No resources in module "${moduleFilter}".` : 'No resources.' }
  }
  return { state, output: entries.map((r) => `${resourceKey(r).padEnd(20)}${r.status}`).join('\n') }
}
```

`objectives.ts`:

```ts
  | { type: 'moduleSynced'; module: string }
```

`levelManager.ts`'s `checkObjective`:

```ts
    case 'moduleSynced': {
      const inModule = Object.values(state.resources).filter((r) => r.module === check.module)
      return inModule.length > 0 && inModule.every((r) => r.status === 'applied')
    }
```

Add to `levelManager.test.ts`:

```ts
  it('moduleSynced is true when every resource in the module is applied', () => {
    const state: IacState = {
      resources: {
        'instance.web': resource({ status: 'applied', module: 'frontend' }),
        'database.main': resource({ name: 'main', type: 'database', status: 'planned', module: 'backend' }),
      },
    }
    expect(checkObjective({ type: 'moduleSynced', module: 'frontend' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'moduleSynced', module: 'backend' }, state, [])).toBe(false)
  })

  it('moduleSynced is false for a module with no resources', () => {
    expect(checkObjective({ type: 'moduleSynced', module: 'nope' }, { resources: {} }, [])).toBe(false)
  })
```

- [ ] **Step 4: Validator coverage**

`validateResourceState` in `levelValidation.ts`:

```ts
  if (value.module !== undefined && (typeof value.module !== 'string' || value.module === '')) {
    errors.push(`resources.${key}.module must be a non-empty string when present`)
  }
```

`validateObjectiveCheck`'s `moduleSynced` branch:

```ts
  } else if (checkType === 'moduleSynced') {
    if (typeof value.module !== 'string' || value.module === '') {
      errors.push(`objectives[${index}].check.module must be a non-empty string`)
    }
```

Add to `levelValidation.test.ts`:

```ts
  it('accepts a resource with a module tag', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].module = 'frontend'
    expect(validateLevel(level)).toEqual([])
  })

  it('flags an empty module tag', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].module = ''
    expect(validateLevel(level).some((e) => e.includes('module'))).toBe(true)
  })

  it('accepts a moduleSynced check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'moduleSynced', module: 'frontend' }
    expect(validateLevel(level)).toEqual([])
  })
```

- [ ] **Step 5: GREEN + full suite + typecheck**

```bash
pnpm exec vitest run
pnpm check
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add module grouping tag with --module state filtering and moduleSynced check"
```

---

## Task 5: Workspaces (isolated state per workspace)

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/game/objectives.ts` (`workspaceIs`)
- Modify: `src/lib/game/levelManager.ts` (`checkObjective` branch)
- Modify: `src/lib/game/levelValidation.ts` (`workspaces`/`currentWorkspace` fields, `workspaceIs` check branch)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Failing tests**

Add a `describe('workspaces', ...)` block to `simulator.test.ts`:

```ts
describe('workspaces', () => {
  it('workspace new archives the current resources and switches to an empty one', () => {
    const state = stateWith(resource({ status: 'applied' }))
    const result = applyCommand(state, parseCommand('iac workspace new prod')!)
    expect(result.error).toBeUndefined()
    expect(result.state.currentWorkspace).toBe('prod')
    expect(result.state.resources).toEqual({})
    expect(result.state.workspaces?.default['instance.web'].status).toBe('applied')
  })

  it('workspace new rejects a name that already exists', () => {
    const state: IacState = { resources: {}, workspaces: { prod: {} } }
    const result = applyCommand(state, parseCommand('iac workspace new prod')!)
    expect(result.error).toBe(true)
  })

  it('workspace select swaps active and archived resource maps', () => {
    const state: IacState = {
      resources: {},
      currentWorkspace: 'default',
      workspaces: { prod: { 'instance.web': resource({ status: 'applied' }) } },
    }
    const result = applyCommand(state, parseCommand('iac workspace select prod')!)
    expect(result.error).toBeUndefined()
    expect(result.state.currentWorkspace).toBe('prod')
    expect(result.state.resources['instance.web'].status).toBe('applied')
    expect(result.state.workspaces?.default).toEqual({})
  })

  it('workspace select errors for an unknown workspace', () => {
    const state = stateWith(resource())
    const result = applyCommand(state, parseCommand('iac workspace select nope')!)
    expect(result.error).toBe(true)
  })

  it('workspace select errors when already in that workspace', () => {
    const state = stateWith(resource())
    const result = applyCommand(state, parseCommand('iac workspace select default')!)
    expect(result.error).toBe(true)
  })

  it('workspace list marks the current workspace and always includes default', () => {
    const state = stateWith(resource())
    const result = applyCommand(state, parseCommand('iac workspace list')!)
    expect(result.output).toContain('* default')
  })
})
```

- [ ] **Step 2: RED**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Implement**

```ts
function handleWorkspaceNew(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac workspace new" requires a name.', error: true }

  const current = state.currentWorkspace ?? 'default'
  if (cmd.name === current) return { state, output: `Error: already in workspace "${cmd.name}".`, error: true }
  if (state.workspaces?.[cmd.name]) return { state, output: `Error: workspace "${cmd.name}" already exists.`, error: true }

  const workspaces = { ...state.workspaces, [current]: state.resources }
  return {
    state: { ...state, resources: {}, workspaces, currentWorkspace: cmd.name },
    output: `Created and switched to workspace "${cmd.name}".`,
  }
}

function handleWorkspaceSelect(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac workspace select" requires a name.', error: true }

  const current = state.currentWorkspace ?? 'default'
  if (cmd.name === current) return { state, output: `Error: already in workspace "${cmd.name}".`, error: true }

  const target = state.workspaces?.[cmd.name]
  if (!target) {
    return { state, output: `Error: workspace "${cmd.name}" does not exist. Use "iac workspace new ${cmd.name}" to create it.`, error: true }
  }

  const archived = { ...state.workspaces, [current]: state.resources }
  const { [cmd.name]: _activated, ...workspaces } = archived
  return {
    state: { ...state, resources: target, workspaces, currentWorkspace: cmd.name },
    output: `Switched to workspace "${cmd.name}".`,
  }
}

function handleWorkspaceList(state: IacState): CommandResult {
  const current = state.currentWorkspace ?? 'default'
  const names = new Set([current, ...Object.keys(state.workspaces ?? {})])
  const lines = [...names].sort().map((n) => (n === current ? `* ${n}` : `  ${n}`))
  return { state, output: lines.join('\n') }
}
```

Wire into `applyCommand`'s switch: `case 'workspaceNew'`, `case 'workspaceSelect'`, `case 'workspaceList'`.

- [ ] **Step 4: `workspaceIs` check**

`objectives.ts`:

```ts
  | { type: 'workspaceIs'; name: string }
```

`levelManager.ts`:

```ts
    case 'workspaceIs':
      return (state.currentWorkspace ?? 'default') === check.name
```

Add to `levelManager.test.ts`:

```ts
  it('workspaceIs matches the active workspace, defaulting to "default"', () => {
    expect(checkObjective({ type: 'workspaceIs', name: 'default' }, { resources: {} }, [])).toBe(true)
    expect(checkObjective({ type: 'workspaceIs', name: 'prod' }, { resources: {}, currentWorkspace: 'prod' }, [])).toBe(true)
    expect(checkObjective({ type: 'workspaceIs', name: 'prod' }, { resources: {} }, [])).toBe(false)
  })
```

- [ ] **Step 5: Validator coverage**

`validateInitialState` in `levelValidation.ts` gains, alongside the existing `resources`/`variables` calls:

```ts
  if (value.currentWorkspace !== undefined && (typeof value.currentWorkspace !== 'string' || value.currentWorkspace === '')) {
    errors.push('initialState.currentWorkspace must be a non-empty string when present')
  }
  validateWorkspaces(value.workspaces, errors)
```

```ts
function validateWorkspaces(value: unknown, errors: string[]): void {
  if (value === undefined) return
  if (!isRecord(value)) {
    errors.push('initialState.workspaces must be an object when present')
    return
  }
  for (const [wsName, resources] of Object.entries(value)) {
    if (!isRecord(resources)) {
      errors.push(`initialState.workspaces.${wsName} must be an object`)
      continue
    }
    for (const [key, resource] of Object.entries(resources)) {
      validateResourceState(resource, `workspaces.${wsName}.${key}`, errors)
    }
  }
}
```

`validateObjectiveCheck`'s `workspaceIs` branch:

```ts
  } else if (checkType === 'workspaceIs') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
```

Add to `levelValidation.test.ts`:

```ts
  it('accepts a level with pre-seeded workspaces', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.workspaces = { prod: {} }
    state.currentWorkspace = 'default'
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a malformed workspace resource map', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.workspaces = { prod: { 'instance.web': { type: 'instance' } } }
    expect(validateLevel(level).some((e) => e.includes('workspaces.prod.instance.web'))).toBe(true)
  })

  it('accepts a workspaceIs check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'workspaceIs', name: 'prod' }
    expect(validateLevel(level)).toEqual([])
  })
```

- [ ] **Step 6: GREEN + full suite + typecheck**

```bash
pnpm exec vitest run
pnpm check
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add isolated workspaces (new/select/list) and workspaceIs check"
```

---

## Task 6: State locking

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/game/levelValidation.ts` (`lock` field on `initialState`)
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelValidation.test.ts`

- [ ] **Step 1: Failing tests**

Add a `describe('state locking', ...)` block to `simulator.test.ts`:

```ts
describe('state locking', () => {
  it('state lock locks unlocked state as "you"', () => {
    const state = stateWith(resource())
    const result = applyCommand(state, parseCommand('iac state lock')!)
    expect(result.error).toBeUndefined()
    expect(result.state.lock).toEqual({ holder: 'you' })
  })

  it('state lock errors when already locked', () => {
    const state: IacState = { ...stateWith(resource()), lock: { holder: 'you' } }
    const result = applyCommand(state, parseCommand('iac state lock')!)
    expect(result.error).toBe(true)
  })

  it('state unlock releases your own lock without --force', () => {
    const state: IacState = { ...stateWith(resource()), lock: { holder: 'you' } }
    const result = applyCommand(state, parseCommand('iac state unlock')!)
    expect(result.error).toBeUndefined()
    expect(result.state.lock).toBeNull()
  })

  it('state unlock requires --force for someone else\'s lock', () => {
    const state: IacState = { ...stateWith(resource()), lock: { holder: 'ci-pipeline' } }
    const blocked = applyCommand(state, parseCommand('iac state unlock')!)
    expect(blocked.error).toBe(true)

    const forced = applyCommand(state, parseCommand('iac state unlock --force')!)
    expect(forced.error).toBeUndefined()
    expect(forced.state.lock).toBeNull()
  })

  it('apply/destroy/import are blocked while state is locked', () => {
    const locked: IacState = { ...stateWith(resource({ status: 'planned' })), lock: { holder: 'ci-pipeline' } }
    expect(applyCommand(locked, parseCommand('iac apply')!).error).toBe(true)
    expect(applyCommand(locked, parseCommand('iac destroy instance.web')!).error).toBe(true)
    expect(applyCommand(locked, parseCommand('iac import instance.web')!).error).toBe(true)
  })

  it('plan and state stay usable while locked', () => {
    const locked: IacState = { ...stateWith(resource({ status: 'planned' })), lock: { holder: 'ci-pipeline' } }
    expect(applyCommand(locked, parseCommand('iac plan')!).error).toBeUndefined()
    expect(applyCommand(locked, parseCommand('iac state')!).error).toBeUndefined()
  })
})
```

- [ ] **Step 2: RED**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Implement**

Add lock guards to the top of `handleApply`, `handleDestroy`, `handleImport`:

```ts
  if (state.lock) return { state, output: `Error: state is locked (held by ${state.lock.holder}). Run "iac state unlock" first.`, error: true }
```

Add the two handlers:

```ts
function handleStateLock(state: IacState): CommandResult {
  if (state.lock) return { state, output: `Error: state is already locked (held by ${state.lock.holder}).`, error: true }
  return { state: { ...state, lock: { holder: 'you' } }, output: 'State locked.' }
}

function handleStateUnlock(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!state.lock) return { state, output: 'Error: state is not locked.', error: true }

  const force = cmd.flags['force'] === true
  if (state.lock.holder !== 'you' && !force) {
    return { state, output: `Error: state is locked by "${state.lock.holder}". Use "iac state unlock --force" to override.`, error: true }
  }
  return { state: { ...state, lock: null }, output: 'State unlocked.' }
}
```

Wire into `applyCommand`'s switch: `case 'stateLock'`, `case 'stateUnlock'`.

- [ ] **Step 4: Validator coverage — `lock` on `initialState`**

`validateInitialState` gains:

```ts
  validateLock(value.lock, errors)
```

```ts
function validateLock(value: unknown, errors: string[]): void {
  if (value === undefined || value === null) return
  if (!isRecord(value) || typeof value.holder !== 'string' || value.holder === '') {
    errors.push('initialState.lock must be null or { holder: string } when present')
  }
}
```

Add to `levelValidation.test.ts`:

```ts
  it('accepts a level with a pre-seeded lock', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.lock = { holder: 'ci-pipeline' }
    expect(validateLevel(level)).toEqual([])
  })

  it('accepts a level with an explicit null lock', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.lock = null
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a malformed lock', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.lock = { holder: 42 }
    expect(validateLevel(level).some((e) => e.includes('lock'))).toBe(true)
  })
```

- [ ] **Step 5: GREEN + full suite + typecheck**

```bash
pnpm exec vitest run
pnpm check
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add simulated state locking with force-unlock"
```

---

## Task 7: Third level tier — `advanced-*` gated behind all `challenges-*`

**Files:**
- Modify: `src/lib/game/progression.ts`
- Modify: `src/screens/LevelSelect.svelte`
- Test: `src/lib/game/progression.test.ts`

- [ ] **Step 1: Failing tests**

Add to `progression.test.ts`:

```ts
const ALL_LEVELS_3TIER = [
  ...ALL_LEVELS,
  level('advanced-01'),
]

describe('isLevelUnlocked — advanced tier', () => {
  it('advanced levels are locked when no challenges are completed', () => {
    expect(isLevelUnlocked(level('advanced-01'), ALL_LEVELS_3TIER, {})).toBe(false)
  })

  it('advanced levels are locked when only some challenges are completed', () => {
    const p = progress({ 'challenges-01': { completed: true } })
    expect(isLevelUnlocked(level('advanced-01'), ALL_LEVELS_3TIER, p)).toBe(false)
  })

  it('advanced levels unlock once every challenges level is completed', () => {
    const p = progress({ 'challenges-01': { completed: true }, 'challenges-02': { completed: true } })
    expect(isLevelUnlocked(level('advanced-01'), ALL_LEVELS_3TIER, p)).toBe(true)
  })

  it('advanced levels stay locked when there are no challenges levels at all', () => {
    expect(isLevelUnlocked(level('advanced-01'), [level('advanced-01')], {})).toBe(false)
  })
})
```

- [ ] **Step 2: RED**

```bash
pnpm exec vitest run src/lib/game/progression.test.ts
```

- [ ] **Step 3: Implement**

```ts
const BASICS_PREFIX = 'basics'
const CHALLENGES_PREFIX = 'challenges'
const ADVANCED_PREFIX = 'advanced'

export function isLevelUnlocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (level.id.startsWith(ADVANCED_PREFIX)) {
    const challenges = allLevels.filter((l) => l.id.startsWith(CHALLENGES_PREFIX))
    return challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)
  }
  if (level.id.startsWith(CHALLENGES_PREFIX)) {
    const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
    return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
  }
  return true
}
```

- [ ] **Step 4: Update `LevelSelect.svelte`**

Add an `advanced` filtered list and an `anyAdvancedLocked` derived, mirroring the existing `challenges`/`anyChallengeLocked` pattern exactly, and a third `<section>` titled "Avanzado" placed after "Desafíos", using the same `<ul>`/lock-icon/disabled-button markup.

- [ ] **Step 5: GREEN + full suite + typecheck + build**

```bash
pnpm exec vitest run
pnpm check
pnpm build
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/game/progression.ts src/lib/game/progression.test.ts src/screens/LevelSelect.svelte
git commit -m "feat: add third level tier (advanced) gated behind completing all challenges"
```

---

## Task 8: 9 new `advanced-*` levels

**Files:**
- Create: `src/levels/advanced-01.json` through `advanced-09.json`
- Modify: `src/levels/index.ts` (imports + `RAW_LEVELS`)
- Modify: `src/levels/index.test.ts` (`SOLUTIONS` map, level count, `maxCommands` table)

- [ ] **Step 1: Write failing test expectations first**

Update `index.test.ts`:
- Change `expect(getAllLevels().length).toBe(8)` to `.toBe(17)`.
- Add all 9 `advanced-*` ids to the `SOLUTIONS` record with their canonical solutions (finalized alongside level authoring in Step 3 — write the map first with best-guess commands, then adjust to match the actual authored levels).
- Add a `maxCommands` expectations table for the 9 new levels mirroring the existing `challenges` block.

- [ ] **Step 2: RED**

```bash
pnpm exec vitest run src/levels/index.test.ts
```

(Fails: 9 levels not registered yet, imports don't exist.)

- [ ] **Step 3: Author the 9 level JSON files**

Each file follows the exact existing shape (`id`, `title`, `description` in Spanish matching existing levels' tone, `initialState`, `objectives`, `hints`, `maxCommands`). Suggested content per the design spec's table:

- **`advanced-01`** — dependency destroy-order: `network.vpc` (applied), `instance.web` (applied, `dependsOn: ["network.vpc"]`). Objectives: `resourceNotExists` for both. Canonical solution: `iac destroy instance.web`, `iac destroy network.vpc` (2 commands) — destroying `network.vpc` first must be shown to fail via a hint, not asserted in this test (the engine-level rejection is already covered in Task 2's simulator tests).
- **`advanced-02`** — dependency apply-gate: `network.vpc` (unmanaged, matching attributes), `instance.web` (planned, `dependsOn: ["network.vpc"]`). Objectives: `allSynced`. Canonical solution: `iac import network.vpc`, `iac apply` (2 commands).
- **`advanced-03`** — modules: `instance.web` (planned, `module: "frontend"`), `database.legacy` (applied, `module: "backend"`, decoy — already synced, must stay untouched). Objectives: `moduleSynced` for `frontend` only. Canonical solution: `iac apply` (1 command) — apply already only touches planned/drifted resources, so the applied decoy is untouched by construction.
- **`advanced-04`** — variables happy path: `initialState.variables = { instance_size: { value: "small", allowedValues: ["small", "large"] } }`, `instance.web` (planned, `desiredAttributes: { size: "${var.instance_size}" }`). Objectives: `variableEquals` (`instance_size`, `"large"`) + `resourceStatus` (`instance.web`, `applied`). Canonical solution: `iac var set instance_size large`, `iac apply` (2 commands).
- **`advanced-05`** — variable validation is load-bearing: same shape as `advanced-04` but hints explicitly walk the player through an invalid attempt first (`iac var set instance_size huge` — rejected) before the correct one; canonical solution recorded for the test is still just the valid path (`iac var set instance_size large`, `iac apply` — the invalid attempt is a hinted dead-end, not part of the scripted solution since `index.test.ts`'s solved-check only replays commands that must succeed toward objectives).
- **`advanced-06`** — new workspace: `initialState.resources` has one applied decoy in `default`; objectives require `workspaceIs: "prod"` + `resourceStatus` for a resource that must be planned-then-applied *inside* `prod`. Since `workspace new` starts the new workspace empty, this level's playable resource must be declared not in top-level `initialState.resources` but reachable only after `workspace new` — **reconsider during authoring**: since `workspace new` always creates an *empty* workspace, this level's real teaching moment is "switch to a fresh workspace" without any resource work, OR seed the target resource inside `initialState.workspaces.prod` instead and use `workspace select` (making this level effectively a variant of `advanced-07`). **Resolve by merging this into a single richer `advanced-06`**: pre-seed `initialState.workspaces = { prod: { "instance.web": <planned> } }`, objectives `workspaceIs: "prod"` + `resourceStatus` applied. Canonical solution: `iac workspace select prod`, `iac apply` (2 commands). (This supersedes the original "workspace new" framing — `workspace new`'s empty-workspace behavior doesn't pair well with an apply-something objective, so the pre-seeded-workspace-select framing is the correct one; use `workspace new` teaching purely via a `commandRan` objective in `advanced-07` instead, see below.)
- **`advanced-07`** — `workspace new` + `commandRan` proof: start in `default` with one applied decoy resource; objective is `commandRan` (`verb: 'workspaceNew', name: 'staging'`) + `workspaceIs: "staging"`. Canonical solution: `iac workspace new staging` (1 command).
- **`advanced-08`** — state locking: `initialState.lock = { holder: "ci-pipeline" }`, one planned resource. Objectives: `allSynced`. Canonical solution: `iac state unlock --force`, `iac apply` (2 commands).
- **`advanced-09`** — capstone: combine a dependency pair, a module tag, and a variable, mirroring `challenges-04`'s role. E.g. `network.vpc` (unmanaged, module `infra`, matching attrs), `instance.web` (planned, module `infra`, `dependsOn: ["network.vpc"]`, `desiredAttributes` using `${var.size}`), plus `initialState.variables = { size: { value: "small", allowedValues: ["small", "large"] } }`. Objectives: `variableEquals`, `moduleSynced: "infra"`. Canonical solution: `iac var set size large`, `iac import network.vpc`, `iac apply` (3 commands).

Set each level's `maxCommands` to its canonical solution's exact length (matching the existing retrofit convention).

- [ ] **Step 4: Wire into `index.ts`**

Add imports and push onto `RAW_LEVELS` for all 9 new files, following the exact existing pattern.

- [ ] **Step 5: Finalize `index.test.ts` expectations**

Update `SOLUTIONS` and the `maxCommands` table to match the exact levels authored in Step 3 (adjust wording above if authoring diverged).

- [ ] **Step 6: GREEN + full suite + typecheck**

```bash
pnpm exec vitest run
pnpm check
```

Confirm specifically: `getAllLevels().length === 17`, all 9 new levels solve, all 8 original levels still solve unchanged.

- [ ] **Step 7: Commit**

```bash
git add src/levels/
git commit -m "feat: add 9 advanced levels teaching dependencies, variables, modules, workspaces, and locking"
```

---

## Task 9: Final verification + README update

- [ ] **Step 1: Full verification**

```bash
pnpm exec vitest run
pnpm check
pnpm build
```

All must be clean: 0 test failures, 0 type errors, successful production build.

- [ ] **Step 2: Update `README.md`**

Update the level count (8 → 17) and the "Estado actual" bullet list to mention the `advanced` tier and its 5 mechanics (dependencies, variables, modules, workspaces, state locking), and add a reference line to this wave's design doc, matching the existing style of referencing both the MVP and Wave 1 docs.

- [ ] **Step 3: Self-review pass**

Re-read every diff since the start of this plan (`git diff <task-1-commit>~1..HEAD`) checking specifically for: any accidental mutation of an existing required field's meaning, any handler that forgot the `{ ...state, ... }` spread (which would silently drop `variables`/`workspaces`/`lock` on that command), any missing validator branch for a new field/verb/check-type per the Global Constraints. Fix anything found, with its own small commit, before proceeding.

- [ ] **Step 4: Commit (if the README update wasn't folded into Step 2's commit already) and push**

```bash
git add README.md
git commit -m "docs: update README for Wave 2a (profundidad de dominio)"
git push
```
