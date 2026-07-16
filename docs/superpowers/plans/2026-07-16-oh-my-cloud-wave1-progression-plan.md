# oh-my-cloud Wave 1 (Progresión y enganche) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 1-13 modify a shared, evolving set of files sequentially and MUST run in order, never in parallel** — later tasks import functions/types the earlier tasks introduce.

**Goal:** Add progression and engagement to the already-playable `oh-my-cloud` MVP: achievements over 4 lifetime stats, star-rated scoring, `localStorage` save/load, a category-level unlock rule (4 new `challenges` levels locked until the 4 `basics` are done), a one-time onboarding overlay, and a hand-written runtime guard that replaces the unchecked `as unknown as Level` casts.

**Architecture:** Same pure-reducer engine as the MVP (`parser.ts`/`simulator.ts`/`cloud.ts` are untouched — no new verbs, no new `ObjectiveCheck` types). This wave only adds a progression layer on top: `src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/lib/game/levelValidation.ts`, plus wiring into `src/lib/stores/game.ts` and the two existing screens, plus one new screen (`Onboarding.svelte`).

**Tech Stack:** Same as the MVP (SvelteKit 2, Svelte 5 runes, TypeScript, Vitest, `pnpm`) plus one new dev dependency: `jsdom` (Vitest's default `node` test environment has no `localStorage`, and `player.ts` needs one).

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-cloud-wave1-progression-design.md`
**Reference implementation (read, do not copy verbatim — different engine):** `/home/lautaro/Documentos/GitHub/oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`)

## Global Constraints

- No Tauri. `player.ts` reads/writes `localStorage` directly and synchronously — no `async`/`await`, no try-Tauri-then-fallback dance.
- No timers anywhere — no `setInterval`, no `setTimeout`, no `Math.random`. Hint reveal is manual/click-driven. There is no `bestTime`, no elapsed-time tracking, and `calculateScore` has no time bonus (only `hintsUsed` and `commandCount` vs. `level.maxCommands`).
- No new engine verbs and no new `ObjectiveCheck` types. The 4 new `challenges` levels recombine the 6 existing verbs (`instance create/stop/list`, `storage create`, `iam grant`, `autoscale set`) and reuse the 4 existing check types (including `commandRan`, used here for the first time in real level content to verify `storage create`).
- Unlock rule is category-level, not a per-level chain: `basics` levels are always unlocked; `challenges` levels unlock all together once every `basics` level is `completed`. No `unlocks: string[]` field is added to `Level`.
- No new `GameScreen` value beyond `'onboarding'` — no dedicated `Achievements` screen/route. Achievements surface as a compact strip on `LevelSelect.svelte`.
- Level JSON content must pass through `assertValidLevel()` when registered — no more `as unknown as Level`. The guard is hand-written (`levelValidation.ts`), no schema-validation library.
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Extend core types (`Level.category`, `Level.maxCommands`, new `LevelProgress`)

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelManager.test.ts`, `src/lib/stores/game.test.ts` (add the new required `category` field to existing inline `Level` literals so they keep compiling)

**Interfaces:**
- Produces: `LevelCategory`, `Level.category`, `Level.maxCommands?`, and a new `LevelProgress` interface, consumed by every later task.

This task only changes types and fixes the two existing test files that construct `Level` object literals directly (not through a JSON cast, so the compiler catches the missing field). `src/levels/index.ts`'s `as unknown as Level` casts stay untouched here — Task 3 replaces them.

- [ ] **Step 1: Run the existing suite as a baseline**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: everything passes (this is the state left by the MVP).

- [ ] **Step 2: Edit `src/lib/game/objectives.ts`**

```ts
import type { CloudState, CloudVerb, InstanceStatus } from '../engine/cloud'

export type ObjectiveCheck =
  | { type: 'instanceStatus'; name: string; status: InstanceStatus }
  | { type: 'iamGrantExists'; principal: string; role: string }
  | { type: 'autoscaleConfig'; min: number; max: number }
  | { type: 'commandRan'; verb: CloudVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export type LevelCategory = 'basics' | 'challenges'

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: CloudState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestCommands?: number
  hintsUsed: number
}
```

- [ ] **Step 3: Run `pnpm check` to see the expected compile failures**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: errors in `src/lib/game/levelManager.test.ts` and `src/lib/stores/game.test.ts` — `Property 'category' is missing in type ... but required in type 'Level'`.

- [ ] **Step 4: Fix `src/lib/game/levelManager.test.ts` (add `category: 'basics'` to every inline `Level` literal)**

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { CloudState, ParsedCommand, InstanceState } from '../engine/cloud'
import type { Level } from './objectives'

function instance(overrides: Partial<InstanceState> = {}): InstanceState {
  return { name: 'web', zone: 'us-east1', size: 'small', status: 'running', ...overrides }
}

function emptyState(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('checkObjective', () => {
  it('instanceStatus matches an instance in the expected status', () => {
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'stopped' }, state, [])).toBe(false)
  })

  it('instanceStatus is false when the instance does not exist', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(false)
  })

  it('iamGrantExists matches an existing principal/role pair', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'viewer' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'editor' }, state, [])).toBe(false)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'ana', role: 'viewer' }, state, [])).toBe(false)
  })

  it('autoscaleConfig matches only when both min and max equal the target', () => {
    const state = emptyState({ autoscale: { min: 2, max: 5 } })
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'autoscaleConfig', min: 1, max: 5 }, state, [])).toBe(false)
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 6 }, state, [])).toBe(false)
  })

  it('autoscaleConfig is false when autoscale has not been set', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'instance-stop', name: 'web' }]
    const state = emptyState()
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'web' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'cache' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-create' }, state, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: emptyState(),
      objectives: [
        { description: 'a', check: { type: 'instanceStatus', name: 'web', status: 'running' } },
        { description: 'b', check: { type: 'instanceStatus', name: 'web', status: 'stopped' } },
      ],
      hints: [],
    }
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test', title: 'RT', description: '', category: 'basics',
      initialState: emptyState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = {
      id: 'registry-test-2', title: 'RT2', description: '', category: 'basics',
      initialState: emptyState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 5: Fix `src/lib/stores/game.test.ts` (add `category: 'basics'` to `testLevel()`)**

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { cloudState } from './cloud'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      instances: {},
      buckets: {},
      iamGrants: [],
      autoscale: null,
    },
    objectives: [{ description: 'succeed', check: { type: 'instanceStatus', name: 'web', status: 'running' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets cloud state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cloud instance create web us-east1')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        instances: {
          cache: { name: 'cache', zone: 'us-west1', size: 'small', status: 'running' },
        },
        buckets: {},
        iamGrants: [],
        autoscale: null,
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(cloudState).instances['cache'].status).toBe('running')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cloud instance create web us-east1')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('cloud instance stop nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('cloud instance list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('instance-list')
  })

  it('handles the clear builtin without touching cloud state', () => {
    const before = get(cloudState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(cloudState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })
})
```

- [ ] **Step 6: Run tests and type-check to confirm green**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: all green, `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/game/objectives.ts src/lib/game/levelManager.test.ts src/lib/stores/game.test.ts
git commit -m "feat: add Level.category/maxCommands and LevelProgress types"
```

---

## Task 2: Level-content runtime validation guard

**Files:**
- Create: `src/lib/game/levelValidation.ts`, `src/lib/game/levelValidation.test.ts`

**Interfaces:**
- Produces: `collectLevelErrors(data: unknown): string[]`, `isValidLevel(data: unknown): data is Level`, `assertValidLevel(data: unknown): Level`.

This closes the transversal finding from the MVP review round (`docs/Roadmap.md` in the hub: level JSON is cast via `as unknown as Level` with zero runtime validation). Hand-written, no schema library. Error strings are in English (developer-facing diagnostics, matching the style of `simulator.ts`'s own error output — not player-facing level prose).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { collectLevelErrors, isValidLevel, assertValidLevel } from './levelValidation'

function validLevel(): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primera instancia',
    description: 'Creá tu primera instancia.',
    category: 'basics',
    initialState: {
      instances: {},
      buckets: {},
      iamGrants: [],
      autoscale: null,
    },
    objectives: [
      { description: 'Creá la instancia web', check: { type: 'instanceStatus', name: 'web', status: 'running' } },
    ],
    hints: ['Probá cloud instance create web us-east1'],
    maxCommands: 1,
  }
}

describe('collectLevelErrors', () => {
  it('returns no errors for a well-formed level', () => {
    expect(collectLevelErrors(validLevel())).toEqual([])
  })

  it('rejects a non-object value', () => {
    expect(collectLevelErrors(null)).toEqual(['level is not an object'])
    expect(collectLevelErrors('nope')).toEqual(['level is not an object'])
  })

  it('flags a missing or empty id', () => {
    const level = validLevel()
    delete level.id
    expect(collectLevelErrors(level).some((e) => e.includes("'id'"))).toBe(true)
  })

  it('flags a missing title', () => {
    const level = validLevel()
    delete level.title
    expect(collectLevelErrors(level).some((e) => e.includes("'title'"))).toBe(true)
  })

  it('flags an invalid category', () => {
    const level = { ...validLevel(), category: 'advanced' }
    expect(collectLevelErrors(level).some((e) => e.includes("'category'"))).toBe(true)
  })

  it('flags a non-positive maxCommands', () => {
    const level = { ...validLevel(), maxCommands: 0 }
    expect(collectLevelErrors(level).some((e) => e.includes("'maxCommands'"))).toBe(true)
  })

  it('flags a missing initialState.instances', () => {
    const level = validLevel()
    const initialState = level.initialState as Record<string, unknown>
    delete initialState.instances
    expect(collectLevelErrors(level).some((e) => e.includes('initialState.instances'))).toBe(true)
  })

  it('flags an instance with an invalid status', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).instances = {
      web: { name: 'web', zone: 'us-east1', size: 'small', status: 'sleeping' },
    }
    expect(collectLevelErrors(level).some((e) => e.includes('status'))).toBe(true)
  })

  it('flags initialState.autoscale that is not null or {min,max}', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).autoscale = { min: 1 }
    expect(collectLevelErrors(level).some((e) => e.includes('autoscale'))).toBe(true)
  })

  it('flags an empty objectives array', () => {
    const level = { ...validLevel(), objectives: [] }
    expect(collectLevelErrors(level).some((e) => e.includes("'objectives'"))).toBe(true)
  })

  it('flags an objective with an invalid check.type', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'bogus' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.type'))).toBe(true)
  })

  it('flags an autoscaleConfig check missing max', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'autoscaleConfig', min: 2 } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.max'))).toBe(true)
  })

  it('flags a commandRan check with an invalid verb', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'instance-delete' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.verb'))).toBe(true)
  })

  it('flags hints that is not an array', () => {
    const level = { ...validLevel(), hints: 'not-an-array' }
    expect(collectLevelErrors(level).some((e) => e.includes("'hints'"))).toBe(true)
  })
})

describe('isValidLevel', () => {
  it('returns true for a well-formed level', () => {
    expect(isValidLevel(validLevel())).toBe(true)
  })

  it('returns false for a malformed level', () => {
    expect(isValidLevel({ ...validLevel(), category: 'nope' })).toBe(false)
  })
})

describe('assertValidLevel', () => {
  it('returns the level unchanged when valid', () => {
    const level = validLevel()
    expect(assertValidLevel(level)).toEqual(level)
  })

  it('throws with the level id and the offending field when invalid', () => {
    const level = { ...validLevel(), category: 'nope' }
    expect(() => assertValidLevel(level)).toThrow(/basics-01/)
    expect(() => assertValidLevel(level)).toThrow(/category/)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- levelValidation
```

Expected: fails — `Failed to resolve import "./levelValidation"` (module does not exist yet).

- [ ] **Step 3: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level, ObjectiveCheck } from './objectives'

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges'])
const VALID_INSTANCE_STATUSES: ReadonlySet<string> = new Set(['running', 'stopped'])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'instanceStatus',
  'iamGrantExists',
  'autoscaleConfig',
  'commandRan',
])
const VALID_VERBS: ReadonlySet<string> = new Set([
  'instance-create',
  'instance-stop',
  'instance-list',
  'storage-create',
  'iam-grant',
  'autoscale-set',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function describeLevel(level: Record<string, unknown>): string {
  return typeof level.id === 'string' && level.id.length > 0 ? level.id : '<no id>'
}

function validateInstance(id: string, name: string, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': instance '${name}' is not an object`)
    return
  }
  if (typeof value.name !== 'string') errors.push(`level '${id}': instance '${name}'.name must be a string`)
  if (typeof value.zone !== 'string') errors.push(`level '${id}': instance '${name}'.zone must be a string`)
  if (typeof value.size !== 'string') errors.push(`level '${id}': instance '${name}'.size must be a string`)
  if (typeof value.status !== 'string' || !VALID_INSTANCE_STATUSES.has(value.status)) {
    errors.push(`level '${id}': instance '${name}'.status must be 'running' or 'stopped'`)
  }
}

function validateBucket(id: string, name: string, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': bucket '${name}' is not an object`)
    return
  }
  if (typeof value.name !== 'string') errors.push(`level '${id}': bucket '${name}'.name must be a string`)
  if (typeof value.region !== 'string') errors.push(`level '${id}': bucket '${name}'.region must be a string`)
}

function validateIamGrant(id: string, index: number, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': iamGrants[${index}] is not an object`)
    return
  }
  if (typeof value.principal !== 'string') errors.push(`level '${id}': iamGrants[${index}].principal must be a string`)
  if (typeof value.role !== 'string') errors.push(`level '${id}': iamGrants[${index}].role must be a string`)
}

function validateInitialState(id: string, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': 'initialState' must be an object`)
    return
  }

  if (!isRecord(value.instances)) {
    errors.push(`level '${id}': 'initialState.instances' must be an object`)
  } else {
    for (const [name, instance] of Object.entries(value.instances)) {
      validateInstance(id, name, instance, errors)
    }
  }

  if (!isRecord(value.buckets)) {
    errors.push(`level '${id}': 'initialState.buckets' must be an object`)
  } else {
    for (const [name, bucket] of Object.entries(value.buckets)) {
      validateBucket(id, name, bucket, errors)
    }
  }

  if (!Array.isArray(value.iamGrants)) {
    errors.push(`level '${id}': 'initialState.iamGrants' must be an array`)
  } else {
    value.iamGrants.forEach((grant, index) => validateIamGrant(id, index, grant, errors))
  }

  if (value.autoscale !== null) {
    const autoscale = value.autoscale
    if (!isRecord(autoscale) || typeof autoscale.min !== 'number' || typeof autoscale.max !== 'number') {
      errors.push(`level '${id}': 'initialState.autoscale' must be null or { min: number, max: number }`)
    }
  }
}

function validateObjectiveCheck(id: string, index: number, check: unknown, errors: string[]): void {
  if (!isRecord(check)) {
    errors.push(`level '${id}': objectives[${index}].check is not an object`)
    return
  }
  if (typeof check.type !== 'string' || !VALID_CHECK_TYPES.has(check.type)) {
    errors.push(`level '${id}': objectives[${index}].check.type is invalid: ${String(check.type)}`)
    return
  }

  switch (check.type as ObjectiveCheck['type']) {
    case 'instanceStatus':
      if (typeof check.name !== 'string') errors.push(`level '${id}': objectives[${index}].check.name must be a string`)
      if (typeof check.status !== 'string' || !VALID_INSTANCE_STATUSES.has(check.status)) {
        errors.push(`level '${id}': objectives[${index}].check.status must be 'running' or 'stopped'`)
      }
      break
    case 'iamGrantExists':
      if (typeof check.principal !== 'string') errors.push(`level '${id}': objectives[${index}].check.principal must be a string`)
      if (typeof check.role !== 'string') errors.push(`level '${id}': objectives[${index}].check.role must be a string`)
      break
    case 'autoscaleConfig':
      if (typeof check.min !== 'number') errors.push(`level '${id}': objectives[${index}].check.min must be a number`)
      if (typeof check.max !== 'number') errors.push(`level '${id}': objectives[${index}].check.max must be a number`)
      break
    case 'commandRan':
      if (typeof check.verb !== 'string' || !VALID_VERBS.has(check.verb)) {
        errors.push(`level '${id}': objectives[${index}].check.verb is invalid: ${String(check.verb)}`)
      }
      if (check.name !== undefined && typeof check.name !== 'string') {
        errors.push(`level '${id}': objectives[${index}].check.name must be a string when present`)
      }
      break
  }
}

function validateObjectives(id: string, value: unknown, errors: string[]): void {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`level '${id}': 'objectives' must be a non-empty array`)
    return
  }

  value.forEach((objective, index) => {
    if (!isRecord(objective)) {
      errors.push(`level '${id}': objectives[${index}] is not an object`)
      return
    }
    if (typeof objective.description !== 'string' || objective.description.length === 0) {
      errors.push(`level '${id}': objectives[${index}].description must be a non-empty string`)
    }
    validateObjectiveCheck(id, index, objective.check, errors)
  })
}

function validateHints(id: string, value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push(`level '${id}': 'hints' must be an array`)
    return
  }
  value.forEach((hint, index) => {
    if (typeof hint !== 'string') errors.push(`level '${id}': hints[${index}] must be a string`)
  })
}

export function collectLevelErrors(data: unknown): string[] {
  if (!isRecord(data)) return ['level is not an object']

  const errors: string[] = []
  const id = describeLevel(data)

  if (typeof data.id !== 'string' || data.id.length === 0) {
    errors.push(`level '${id}': 'id' must be a non-empty string`)
  }
  if (typeof data.title !== 'string' || data.title.length === 0) {
    errors.push(`level '${id}': 'title' must be a non-empty string`)
  }
  if (typeof data.description !== 'string') {
    errors.push(`level '${id}': 'description' must be a string`)
  }
  if (typeof data.category !== 'string' || !VALID_CATEGORIES.has(data.category)) {
    errors.push(`level '${id}': 'category' must be 'basics' or 'challenges'`)
  }
  if (data.maxCommands !== undefined && (typeof data.maxCommands !== 'number' || data.maxCommands <= 0)) {
    errors.push(`level '${id}': 'maxCommands' must be a positive number when present`)
  }

  validateInitialState(id, data.initialState, errors)
  validateObjectives(id, data.objectives, errors)
  validateHints(id, data.hints, errors)

  return errors
}

export function isValidLevel(data: unknown): data is Level {
  return collectLevelErrors(data).length === 0
}

export function assertValidLevel(data: unknown): Level {
  const errors = collectLevelErrors(data)
  if (errors.length > 0) {
    throw new Error(`Invalid level content:\n${errors.map((e) => `  - ${e}`).join('\n')}`)
  }
  return data as Level
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- levelValidation
```

Expected: all pass.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add hand-written runtime validation guard for level content"
```

---

## Task 3: Wire the guard into `src/levels/index.ts`; update the 4 `basics` levels

**Files:**
- Modify: `src/levels/index.ts`, `src/levels/basics-01.json`, `src/levels/basics-02.json`, `src/levels/basics-03.json`, `src/levels/basics-04.json`, `src/levels/index.test.ts`

**Interfaces:**
- Replaces the 4 `as unknown as Level` casts with `assertValidLevel()`. Adds `category`/`maxCommands` to the real level content so it satisfies the new required fields and the guard.

- [ ] **Step 1: Add a failing assertion to `src/levels/index.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { CloudState, ParsedCommand } from '../lib/engine/cloud'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['cloud instance create web us-east1'],
  'basics-02': ['cloud instance stop web'],
  'basics-03': ['cloud iam grant maria viewer'],
  'basics-04': ['cloud autoscale set 2 5'],
}

describe('level content', () => {
  it('registers exactly 4 levels', () => {
    expect(getAllLevels().length).toBe(4)
  })

  it('every level has a category of basics or challenges', () => {
    for (const level of getAllLevels()) {
      expect(['basics', 'challenges']).toContain(level.category)
    }
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: CloudState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const cmd = parseCommand(input)
        if (!cmd) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommand(state, cmd)
        state = result.state
        if (!result.error) ranCommands.push(cmd)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})
```

- [ ] **Step 2: Run tests to verify the new assertion fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- levels/index
```

Expected: `every level has a category of basics or challenges` fails — `category` is `undefined` on the real JSON content today.

- [ ] **Step 3: Add `category`/`maxCommands` to the 4 basics JSON files**

`src/levels/basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primera instancia",
  "description": "Todavía no hay nada corriendo en la nube. Creá tu primera instancia de cómputo.",
  "category": "basics",
  "initialState": {
    "instances": {},
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Creá la instancia 'web' en la zona 'us-east1'", "check": { "type": "instanceStatus", "name": "web", "status": "running" } }
  ],
  "hints": ["Probá cloud instance create web us-east1"],
  "maxCommands": 1
}
```

`src/levels/basics-02.json`:

```json
{
  "id": "basics-02",
  "title": "Apagar para ahorrar costos",
  "description": "La instancia 'web' quedó corriendo fuera de horario y está generando costo de más. Apagala.",
  "category": "basics",
  "initialState": {
    "instances": {
      "web": { "name": "web", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Apagá la instancia 'web'", "check": { "type": "instanceStatus", "name": "web", "status": "stopped" } }
  ],
  "hints": ["Probá cloud instance stop web"],
  "maxCommands": 1
}
```

`src/levels/basics-03.json`:

```json
{
  "id": "basics-03",
  "title": "Dar acceso",
  "description": "María se suma al equipo y necesita poder ver los recursos de la cuenta. Otorgale el rol correspondiente.",
  "category": "basics",
  "initialState": {
    "instances": {
      "web": { "name": "web", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Otorgale el rol 'viewer' a 'maria'", "check": { "type": "iamGrantExists", "principal": "maria", "role": "viewer" } }
  ],
  "hints": ["Probá cloud iam grant maria viewer"],
  "maxCommands": 1
}
```

`src/levels/basics-04.json`:

```json
{
  "id": "basics-04",
  "title": "Autoescalado",
  "description": "El tráfico de 'web' varía mucho durante el día. Configurá el autoescalado para no pagar de más ni quedarte corto de capacidad.",
  "category": "basics",
  "initialState": {
    "instances": {
      "web": { "name": "web", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Configurá el autoescalado entre 2 y 5 instancias", "check": { "type": "autoscaleConfig", "min": 2, "max": 5 } }
  ],
  "hints": ["Probá cloud autoscale set 2 5"],
  "maxCommands": 1
}
```

- [ ] **Step 4: Wire `assertValidLevel` into `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import { assertValidLevel } from '../lib/game/levelValidation'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const RAW_LEVELS: unknown[] = [basics01, basics02, basics03, basics04]

const ALL_LEVELS: Level[] = RAW_LEVELS.map((raw) => assertValidLevel(raw))

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
```

- [ ] **Step 5: Run the full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: all green. If any basics JSON has a typo, `assertValidLevel` throws at import time with the offending `id`/field — fix and re-run.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/levels/index.ts src/levels/index.test.ts src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json
git commit -m "feat: validate level content at registration, add category to basics levels"
```

---

## Task 4: `scoring.ts`

**Files:**
- Create: `src/lib/game/scoring.ts`, `src/lib/game/scoring.test.ts`

**Interfaces:**
- Produces: `calculateScore(level: Level, hintsUsed: number, commandCount: number): { score: number; stars: number }`.

No time bonus, no difficulty bonus (this engine has neither `timeLimit` nor `difficulty`) — stars depend only on `hintsUsed` and on `commandCount` vs. `level.maxCommands`, per the design spec.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/scoring.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: { instances: {}, buckets: {}, iamGrants: [], autoscale: null },
    objectives: [],
    hints: [],
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star and no bonus when hints were used and there is no maxCommands', () => {
    const level = testLevel()
    expect(calculateScore(level, 1, 5)).toEqual({ score: 100, stars: 1 })
  })

  it('gives 2 stars and a 1.5x bonus when no hints were used', () => {
    const level = testLevel()
    expect(calculateScore(level, 0, 5)).toEqual({ score: 150, stars: 2 })
  })

  it('gives 3 stars and a compounded bonus when no hints were used and commands are within budget', () => {
    const level = testLevel({ maxCommands: 3 })
    expect(calculateScore(level, 0, 3)).toEqual({ score: 195, stars: 3 })
  })

  it('applies the command-efficiency bonus even when hints were used, but caps stars at 1', () => {
    const level = testLevel({ maxCommands: 3 })
    expect(calculateScore(level, 1, 3)).toEqual({ score: 130, stars: 1 })
  })

  it('does not grant the command-efficiency bonus when over budget', () => {
    const level = testLevel({ maxCommands: 3 })
    expect(calculateScore(level, 0, 5)).toEqual({ score: 150, stars: 2 })
  })

  it('treats hitting exactly maxCommands as within budget', () => {
    const level = testLevel({ maxCommands: 2 })
    expect(calculateScore(level, 0, 2)).toEqual({ score: 195, stars: 3 })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- scoring
```

Expected: fails — `./scoring` does not exist yet.

- [ ] **Step 3: Create `src/lib/game/scoring.ts`**

```ts
import type { Level } from './objectives'

const BASE_SCORE = 100

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = 1
  let multiplier = 1

  if (hintsUsed === 0) {
    stars = 2
    multiplier *= 1.5
  }

  if (level.maxCommands !== undefined && commandCount <= level.maxCommands) {
    if (hintsUsed === 0) stars = 3
    multiplier *= 1.3
  }

  const score = Math.round(BASE_SCORE * multiplier)

  return { score, stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- scoring
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add star-based scoring"
```

---

## Task 5: `achievements.ts`

**Files:**
- Create: `src/lib/gamification/achievements.ts`, `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Produces: `PlayerStats`, `Achievement`, `checkAchievements(progress, stats, totalLevels = 8): string[]`, `getAllAchievements(): Achievement[]`.

6 achievements (5 from the task brief + `cost-saver`, added so `instancesStopped` — listed as a stat candidate in the brief — has a first-time achievement of its own, same 1-stat-to-1-achievement pattern as `oh-my-kube`'s `first-pod`/`namespace-navigator`/`scale-master`/`sandbox-explorer`/`yaml-warrior`). No other achievement category is introduced.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0, ...overrides }
}

function progress(overrides: Record<string, Partial<LevelProgress>> = {}): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const [id, p] of Object.entries(overrides)) {
    result[id] = { completed: false, stars: 0, hintsUsed: 0, ...p }
  }
  return result
}

describe('checkAchievements', () => {
  it('earns nothing with zero stats and no progress', () => {
    expect(checkAchievements(progress(), stats(), 8)).toEqual([])
  })

  it('earns first-instance once an instance has been created', () => {
    expect(checkAchievements(progress(), stats({ instancesCreated: 1 }), 8)).toContain('first-instance')
  })

  it('earns cost-saver once an instance has been stopped', () => {
    expect(checkAchievements(progress(), stats({ instancesStopped: 1 }), 8)).toContain('cost-saver')
  })

  it('earns first-iam-grant once a role has been granted', () => {
    expect(checkAchievements(progress(), stats({ iamGrantsIssued: 1 }), 8)).toContain('first-iam-grant')
  })

  it('earns first-autoscale once autoscale has been configured', () => {
    expect(checkAchievements(progress(), stats({ autoscaleConfigured: 1 }), 8)).toContain('first-autoscale')
  })

  it('does not earn cloud-architect until every level is completed', () => {
    const p = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: true } })
    expect(checkAchievements(p, stats(), 8)).not.toContain('cloud-architect')
  })

  it('earns cloud-architect once completed levels reach totalLevels', () => {
    const p = progress(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`level-${i}`, { completed: true }])))
    expect(checkAchievements(p, stats(), 8)).toContain('cloud-architect')
  })

  it('earns perfectionist once every level has 3 stars', () => {
    const p = progress(
      Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`level-${i}`, { completed: true, stars: 3 }])),
    )
    expect(checkAchievements(p, stats(), 8)).toContain('perfectionist')
  })

  it('does not earn perfectionist when only some levels have 3 stars', () => {
    const p = progress({
      'level-0': { completed: true, stars: 3 },
      'level-1': { completed: true, stars: 2 },
    })
    expect(checkAchievements(p, stats(), 8)).not.toContain('perfectionist')
  })

  it('defaults totalLevels to 8 when not provided', () => {
    const p = progress(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`level-${i}`, { completed: true }])))
    expect(checkAchievements(p, stats())).toContain('cloud-architect')
  })
})

describe('getAllAchievements', () => {
  it('returns 6 achievements with unique ids', () => {
    const all = getAllAchievements()
    expect(all).toHaveLength(6)
    expect(new Set(all.map((a) => a.id)).size).toBe(6)
  })

  it('every achievement has a non-empty title and description', () => {
    for (const achievement of getAllAchievements()) {
      expect(achievement.title.length).toBeGreaterThan(0)
      expect(achievement.description.length).toBeGreaterThan(0)
    }
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- achievements
```

Expected: fails — `./achievements` does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  instancesCreated: number
  instancesStopped: number
  iamGrantsIssued: number
  autoscaleConfigured: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-instance',
    title: 'Primera instancia',
    description: 'Creaste tu primera instancia de cómputo.',
    check: (_, stats) => stats.instancesCreated >= 1,
  },
  {
    id: 'cost-saver',
    title: 'Modo ahorro',
    description: 'Apagaste tu primera instancia para cortar costos.',
    check: (_, stats) => stats.instancesStopped >= 1,
  },
  {
    id: 'first-iam-grant',
    title: 'Acceso otorgado',
    description: 'Otorgaste tu primer rol de IAM.',
    check: (_, stats) => stats.iamGrantsIssued >= 1,
  },
  {
    id: 'first-autoscale',
    title: 'Elasticidad activada',
    description: 'Configuraste tu primer autoescalado.',
    check: (_, stats) => stats.autoscaleConfigured >= 1,
  },
  {
    id: 'cloud-architect',
    title: 'Arquitecto de la nube',
    description: 'Completaste todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: 'Conseguiste 3 estrellas en todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
  },
]

export function checkAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
  totalLevels: number = 8,
): string[] {
  return ACHIEVEMENTS.filter((a) => a.check(progress, stats, totalLevels)).map((a) => a.id)
}

export function getAllAchievements(): Achievement[] {
  return ACHIEVEMENTS
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- achievements
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/gamification/achievements.ts src/lib/gamification/achievements.test.ts
git commit -m "feat: add achievements over lifetime player stats"
```

---

## Task 6: `player.ts` store (stats, level progress, achievements, onboarding flag, `localStorage` save/load)

**Files:**
- Modify: `package.json`, `vitest.config.ts` (add `jsdom`)
- Create: `src/lib/stores/player.ts`, `src/lib/stores/player.test.ts`

**Interfaces:**
- Produces: `PlayerSave`, `playerSave` (writable store), `updateLevelProgress`, `recordInstanceCreated`/`recordInstanceStopped`/`recordIamGrantIssued`/`recordAutoscaleConfigured`, `setAchievements`, `setHasSeenOnboarding`, `saveToStorage`, `loadFromStorage` — all synchronous, no Tauri.

Vitest's default `node` test environment has no `localStorage`. Add `jsdom` before writing tests that use it.

- [ ] **Step 1: Add the `jsdom` dev dependency to `package.json`**

```json
{
  "name": "oh-my-cloud",
  "version": "0.1.0",
  "description": "Aprendé Cloud básico jugando — sexto juego del ecosistema oh-my-devops",
  "type": "module",
  "private": true,
  "scripts": {
    "prepare": "svelte-kit sync",
    "dev": "vite dev",
    "build": "vite build",
    "preview": "vite preview",
    "check": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json",
    "check:watch": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json --watch",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "license": "UNLICENSED",
  "dependencies": {
    "@xterm/addon-fit": "^0.11.0",
    "@xterm/xterm": "^6.0.0"
  },
  "devDependencies": {
    "@sveltejs/adapter-static": "^3.0.10",
    "@sveltejs/kit": "^2.68.0",
    "@sveltejs/vite-plugin-svelte": "^5.0.0",
    "jsdom": "^29.1.1",
    "svelte": "^5.56.4",
    "svelte-check": "^4.0.0",
    "typescript": "~5.6.3",
    "vite": "^6.4.3",
    "vitest": "^4.1.9"
  }
}
```

- [ ] **Step 2: Set `environment: 'jsdom'` in `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
})
```

- [ ] **Step 3: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm install
```

- [ ] **Step 4: Write the failing tests**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  recordInstanceCreated,
  recordInstanceStopped,
  recordIamGrantIssued,
  recordAutoscaleConfigured,
  setAchievements,
  setHasSeenOnboarding,
  saveToStorage,
  loadFromStorage,
} from './player'

const STORAGE_KEY = 'oh-my-cloud-save'

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('starts with no levels, no achievements, and zeroed stats', () => {
    const save = get(playerSave)
    expect(save.levels).toEqual({})
    expect(save.achievements).toEqual([])
    expect(save.totalScore).toBe(0)
    expect(save.stats).toEqual({
      instancesCreated: 0,
      instancesStopped: 0,
      iamGrantsIssued: 0,
      autoscaleConfigured: 0,
    })
    expect(save.hasSeenOnboarding).toBe(false)
  })
})

describe('updateLevelProgress', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('stores progress for a new level and recomputes totalScore', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 0 })

    const save = get(playerSave)
    expect(save.levels['basics-01']).toEqual({ completed: true, stars: 2, bestCommands: 3, hintsUsed: 0 })
    expect(save.totalScore).toBe(200)
  })

  it('keeps the best stars, best commands, and fewest hints across replays', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 4, hintsUsed: 1 })

    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
  })

  it('never demotes completed back to false', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })

    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })
})

describe('stat recorders', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('recordInstanceCreated increments instancesCreated only', () => {
    recordInstanceCreated()
    recordInstanceCreated()
    expect(get(playerSave).stats.instancesCreated).toBe(2)
    expect(get(playerSave).stats.instancesStopped).toBe(0)
  })

  it('recordInstanceStopped increments instancesStopped only', () => {
    recordInstanceStopped()
    expect(get(playerSave).stats.instancesStopped).toBe(1)
    expect(get(playerSave).stats.instancesCreated).toBe(0)
  })

  it('recordIamGrantIssued increments iamGrantsIssued only', () => {
    recordIamGrantIssued()
    expect(get(playerSave).stats.iamGrantsIssued).toBe(1)
  })

  it('recordAutoscaleConfigured increments autoscaleConfigured only', () => {
    recordAutoscaleConfigured()
    expect(get(playerSave).stats.autoscaleConfigured).toBe(1)
  })
})

describe('setAchievements', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('replaces the achievements list', () => {
    setAchievements(['first-instance'])
    expect(get(playerSave).achievements).toEqual(['first-instance'])

    setAchievements(['first-instance', 'cost-saver'])
    expect(get(playerSave).achievements).toEqual(['first-instance', 'cost-saver'])
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('sets the flag and persists it to localStorage', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)

    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).hasSeenOnboarding).toBe(true)
  })
})

describe('saveToStorage / loadFromStorage', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('round-trips the current save through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    recordInstanceCreated()
    saveToStorage()

    resetPlayerSave()
    expect(get(playerSave).levels).toEqual({})

    loadFromStorage()
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).stats.instancesCreated).toBe(1)
  })

  it('does nothing when there is no save in localStorage', () => {
    loadFromStorage()
    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 },
      hasSeenOnboarding: false,
    })
  })

  it('keeps current defaults when the stored value is corrupted JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    loadFromStorage()
    expect(get(playerSave).levels).toEqual({})
  })

  it('fills in missing fields from a save written before they existed', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ levels: { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } } }),
    )
    loadFromStorage()

    const save = get(playerSave)
    expect(save.levels['basics-01'].completed).toBe(true)
    expect(save.achievements).toEqual([])
    expect(save.stats).toEqual({ instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 })
    expect(save.hasSeenOnboarding).toBe(false)
  })
})
```

- [ ] **Step 5: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- player
```

Expected: fails — `./player` does not exist yet.

- [ ] **Step 6: Create `src/lib/stores/player.ts`**

```ts
import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-cloud-save'

const defaultStats: PlayerStats = {
  instancesCreated: 0,
  instancesStopped: 0,
  iamGrantsIssued: 0,
  autoscaleConfigured: 0,
}

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { ...defaultStats },
  hasSeenOnboarding: false,
}

export const playerSave = writable<PlayerSave>(defaultSave)

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update(($p) => {
    const existing = $p.levels[levelId]
    const merged: LevelProgress = existing
      ? {
          completed: progress.completed || existing.completed,
          stars: Math.max(progress.stars, existing.stars),
          bestCommands:
            progress.bestCommands !== undefined
              ? existing.bestCommands !== undefined
                ? Math.min(progress.bestCommands, existing.bestCommands)
                : progress.bestCommands
              : existing.bestCommands,
          hintsUsed: Math.min(progress.hintsUsed, existing.hintsUsed),
        }
      : progress

    const updatedLevels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(updatedLevels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function recordInstanceCreated(): void {
  playerSave.update(($p) => ({ ...$p, stats: { ...$p.stats, instancesCreated: $p.stats.instancesCreated + 1 } }))
}

export function recordInstanceStopped(): void {
  playerSave.update(($p) => ({ ...$p, stats: { ...$p.stats, instancesStopped: $p.stats.instancesStopped + 1 } }))
}

export function recordIamGrantIssued(): void {
  playerSave.update(($p) => ({ ...$p, stats: { ...$p.stats, iamGrantsIssued: $p.stats.iamGrantsIssued + 1 } }))
}

export function recordAutoscaleConfigured(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, autoscaleConfigured: $p.stats.autoscaleConfigured + 1 },
  }))
}

export function setAchievements(ids: string[]): void {
  playerSave.update(($p) => ({ ...$p, achievements: ids }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToStorage()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultStats, ...parsed.stats },
  }
}

export function saveToStorage(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

export function loadFromStorage(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return
  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted localStorage data, keep current in-memory defaults
  }
}
```

- [ ] **Step 7: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- player
```

Expected: all pass.

- [ ] **Step 8: Type-check and full suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: all green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add package.json pnpm-lock.yaml vitest.config.ts src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player save store with localStorage persistence"
```

---

## Task 7: Wire the player store into `src/lib/stores/game.ts`

**Files:**
- Modify: `src/lib/stores/game.ts`, `src/lib/stores/game.test.ts`

**Interfaces:**
- `GameState` gains `commandCount`/`hintsUsed`. New exports: `revealHint(): string | null`, `completeLevel(): { score: number; stars: number } | null`. `executeCommand` now records the relevant lifetime stat per successful verb.

- [ ] **Step 1: Write the new failing tests (full replacement of `src/lib/stores/game.test.ts`)**

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  gameState,
  isLevelComplete,
  startLevel,
  executeCommand,
  revealHint,
  completeLevel,
  setScreen,
} from './game'
import { cloudState } from './cloud'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      instances: {},
      buckets: {},
      iamGrants: [],
      autoscale: null,
    },
    objectives: [{ description: 'succeed', check: { type: 'instanceStatus', name: 'web', status: 'running' } }],
    hints: ['Probá cloud instance create web us-east1'],
    maxCommands: 1,
    ...overrides,
  }
}

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 },
    hasSeenOnboarding: false,
  })
}

describe('startLevel', () => {
  it('resets cloud state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cloud instance create web us-east1')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        instances: {
          cache: { name: 'cache', zone: 'us-west1', size: 'small', status: 'running' },
        },
        buckets: {},
        iamGrants: [],
        autoscale: null,
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(cloudState).instances['cache'].status).toBe('running')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cloud instance create web us-east1')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands, but still counts it', () => {
    executeCommand('cloud instance stop nope')

    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).commandCount).toBe(1)
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('cloud instance list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('instance-list')
  })

  it('handles the clear builtin without touching cloud state or commandCount', () => {
    const before = get(cloudState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(cloudState)).toEqual(before)
    expect(get(gameState).commandCount).toBe(0)
  })

  it('returns null for unparseable input, without incrementing commandCount', () => {
    expect(executeCommand('not a real command')).toBeNull()
    expect(get(gameState).commandCount).toBe(0)
  })

  it('records instancesCreated when instance create succeeds', () => {
    executeCommand('cloud instance create web us-east1')
    expect(get(playerSave).stats.instancesCreated).toBe(1)
  })

  it('does not record a stat when the command errors', () => {
    executeCommand('cloud instance stop nope')
    expect(get(playerSave).stats.instancesStopped).toBe(0)
  })

  it('records instancesStopped, iamGrantsIssued, and autoscaleConfigured for their respective verbs', () => {
    executeCommand('cloud instance create web us-east1')
    executeCommand('cloud instance stop web')
    executeCommand('cloud iam grant maria viewer')
    executeCommand('cloud autoscale set 2 5')

    const stats = get(playerSave).stats
    expect(stats.instancesStopped).toBe(1)
    expect(stats.iamGrantsIssued).toBe(1)
    expect(stats.autoscaleConfigured).toBe(1)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
    startLevel(testLevel({ hints: ['pista uno', 'pista dos'] }))
  })

  it('returns hints in order and increments hintsUsed', () => {
    expect(revealHint()).toBe('pista uno')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(revealHint()).toBe('pista dos')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    revealHint()
    revealHint()
    expect(revealHint()).toBeNull()
    expect(get(gameState).hintsUsed).toBe(2)
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('returns null when the level is not complete', () => {
    expect(completeLevel()).toBeNull()
  })

  // completeLevel() derives totalLevels from getAllLevels() (the real level registry). This
  // test file never calls registerAllLevels(), so totalLevels is 0 here — that only affects
  // the two "all levels" achievements (cloud-architect/perfectionist, both trivially satisfied
  // when totalLevels is 0), which is why this assertion checks for first-instance specifically
  // rather than asserting the full achievements array.
  it('returns the score/stars, persists progress, and syncs achievements once solved', () => {
    executeCommand('cloud instance create web us-east1')

    const result = completeLevel()

    expect(result).toEqual({ score: 195, stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
    expect(get(playerSave).achievements).toContain('first-instance')
  })

  it('persists to localStorage', () => {
    executeCommand('cloud instance create web us-east1')
    completeLevel()

    const raw = localStorage.getItem('oh-my-cloud-save')
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).levels['test-level'].completed).toBe(true)
  })
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- stores/game
```

Expected: fails — `revealHint`/`completeLevel` are not exported yet, `commandCount`/`hintsUsed` are `undefined`.

- [ ] **Step 3: Rewrite `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/cloud'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives, getAllLevels } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { checkAchievements } from '../gamification/achievements'
import { cloudState, resetCloudState } from './cloud'
import {
  playerSave,
  updateLevelProgress,
  setAchievements,
  saveToStorage,
  recordInstanceCreated,
  recordInstanceStopped,
  recordIamGrantIssued,
  recordAutoscaleConfigured,
} from './player'

export type GameScreen = 'select' | 'game'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  commandCount: number
  hintsUsed: number
  objectiveResults: boolean[]
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  commandCount: 0,
  hintsUsed: 0,
  objectiveResults: [],
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetCloudState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

function recordVerbStat(verb: ParsedCommand['verb']): void {
  switch (verb) {
    case 'instance-create':
      recordInstanceCreated()
      break
    case 'instance-stop':
      recordInstanceStopped()
      break
    case 'iam-grant':
      recordIamGrantIssued()
      break
    case 'autoscale-set':
      recordAutoscaleConfigured()
      break
  }
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(cloudState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(cloudState)
  const result = applyCommand(state, cmd)
  cloudState.set(result.state)

  if (!result.error) {
    recordVerbStat(cmd.verb)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, commandCount: g.commandCount + 1, objectiveResults }
  })

  return result
}

export function revealHint(): string | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.hintsUsed >= $g.currentLevel.hints.length) return null

  const hint = $g.currentLevel.hints[$g.hintsUsed]
  gameState.update((g) => ({ ...g, hintsUsed: g.hintsUsed + 1 }))

  return hint
}

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.objectiveResults.length === 0 || !$g.objectiveResults.every(Boolean)) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  const earned = checkAchievements(get(playerSave).levels, get(playerSave).stats, getAllLevels().length)
  setAchievements(earned)

  saveToStorage()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- stores/game
```

Expected: all pass.

- [ ] **Step 5: Full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: all green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/stores/game.ts src/lib/stores/game.test.ts
git commit -m "feat: wire scoring, stat recording, and achievements sync into game state"
```

---

## Task 8: Unlock rule helpers in `levelManager.ts`

**Files:**
- Modify: `src/lib/game/levelManager.ts`, `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Produces: `areBasicsComplete(progress, levels): boolean`, `isLevelUnlocked(level, levels, progress): boolean`.

- [ ] **Step 1: Add the failing tests (append to `src/lib/game/levelManager.test.ts`)**

Append these two `describe` blocks to the end of the file (keep everything from Task 1 above them), and add `areBasicsComplete, isLevelUnlocked` to the existing import from `./levelManager`:

```ts
import { describe, it, expect } from 'vitest'
import {
  checkObjective,
  checkAllObjectives,
  registerLevel,
  loadLevel,
  getAllLevels,
  areBasicsComplete,
  isLevelUnlocked,
} from './levelManager'
import type { CloudState, ParsedCommand, InstanceState } from '../engine/cloud'
import type { Level } from './objectives'

// ... (keep every existing function and describe block from Task 1 unchanged) ...

describe('areBasicsComplete', () => {
  function level(id: string, category: 'basics' | 'challenges'): Level {
    return { id, title: id, description: '', category, initialState: emptyState(), objectives: [], hints: [] }
  }

  it('is false when there are no basics levels at all', () => {
    expect(areBasicsComplete({}, [level('challenges-01', 'challenges')])).toBe(false)
  })

  it('is false when some basics levels are not completed', () => {
    const levels = [level('basics-01', 'basics'), level('basics-02', 'basics')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areBasicsComplete(progress, levels)).toBe(false)
  })

  it('is true once every basics level is completed', () => {
    const levels = [level('basics-01', 'basics'), level('basics-02', 'basics')]
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(areBasicsComplete(progress, levels)).toBe(true)
  })

  it('ignores challenges levels when checking completion', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areBasicsComplete(progress, levels)).toBe(true)
  })
})

describe('isLevelUnlocked', () => {
  function level(id: string, category: 'basics' | 'challenges'): Level {
    return { id, title: id, description: '', category, initialState: emptyState(), objectives: [], hints: [] }
  }

  it('always unlocks basics levels', () => {
    const levels = [level('basics-01', 'basics')]
    expect(isLevelUnlocked(level('basics-01', 'basics'), levels, {})).toBe(true)
  })

  it('locks challenges levels until all basics are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    expect(isLevelUnlocked(level('challenges-01', 'challenges'), levels, {})).toBe(false)
  })

  it('unlocks challenges levels once all basics are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(level('challenges-01', 'challenges'), levels, progress)).toBe(true)
  })
})
```

The full file at this point (everything together, for clarity — this is what should be on disk):

```ts
import { describe, it, expect } from 'vitest'
import {
  checkObjective,
  checkAllObjectives,
  registerLevel,
  loadLevel,
  getAllLevels,
  areBasicsComplete,
  isLevelUnlocked,
} from './levelManager'
import type { CloudState, ParsedCommand, InstanceState } from '../engine/cloud'
import type { Level } from './objectives'

function instance(overrides: Partial<InstanceState> = {}): InstanceState {
  return { name: 'web', zone: 'us-east1', size: 'small', status: 'running', ...overrides }
}

function emptyState(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('checkObjective', () => {
  it('instanceStatus matches an instance in the expected status', () => {
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'stopped' }, state, [])).toBe(false)
  })

  it('instanceStatus is false when the instance does not exist', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(false)
  })

  it('iamGrantExists matches an existing principal/role pair', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'viewer' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'editor' }, state, [])).toBe(false)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'ana', role: 'viewer' }, state, [])).toBe(false)
  })

  it('autoscaleConfig matches only when both min and max equal the target', () => {
    const state = emptyState({ autoscale: { min: 2, max: 5 } })
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'autoscaleConfig', min: 1, max: 5 }, state, [])).toBe(false)
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 6 }, state, [])).toBe(false)
  })

  it('autoscaleConfig is false when autoscale has not been set', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'instance-stop', name: 'web' }]
    const state = emptyState()
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'web' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'cache' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-create' }, state, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: emptyState(),
      objectives: [
        { description: 'a', check: { type: 'instanceStatus', name: 'web', status: 'running' } },
        { description: 'b', check: { type: 'instanceStatus', name: 'web', status: 'stopped' } },
      ],
      hints: [],
    }
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test', title: 'RT', description: '', category: 'basics',
      initialState: emptyState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = {
      id: 'registry-test-2', title: 'RT2', description: '', category: 'basics',
      initialState: emptyState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})

describe('areBasicsComplete', () => {
  function level(id: string, category: 'basics' | 'challenges'): Level {
    return { id, title: id, description: '', category, initialState: emptyState(), objectives: [], hints: [] }
  }

  it('is false when there are no basics levels at all', () => {
    expect(areBasicsComplete({}, [level('challenges-01', 'challenges')])).toBe(false)
  })

  it('is false when some basics levels are not completed', () => {
    const levels = [level('basics-01', 'basics'), level('basics-02', 'basics')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areBasicsComplete(progress, levels)).toBe(false)
  })

  it('is true once every basics level is completed', () => {
    const levels = [level('basics-01', 'basics'), level('basics-02', 'basics')]
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(areBasicsComplete(progress, levels)).toBe(true)
  })

  it('ignores challenges levels when checking completion', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areBasicsComplete(progress, levels)).toBe(true)
  })
})

describe('isLevelUnlocked', () => {
  function level(id: string, category: 'basics' | 'challenges'): Level {
    return { id, title: id, description: '', category, initialState: emptyState(), objectives: [], hints: [] }
  }

  it('always unlocks basics levels', () => {
    const levels = [level('basics-01', 'basics')]
    expect(isLevelUnlocked(level('basics-01', 'basics'), levels, {})).toBe(true)
  })

  it('locks challenges levels until all basics are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    expect(isLevelUnlocked(level('challenges-01', 'challenges'), levels, {})).toBe(false)
  })

  it('unlocks challenges levels once all basics are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(level('challenges-01', 'challenges'), levels, progress)).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- levelManager
```

Expected: fails — `areBasicsComplete`/`isLevelUnlocked` are not exported yet.

- [ ] **Step 3: Add the two functions to `src/lib/game/levelManager.ts`**

```ts
import type { CloudState, ParsedCommand } from '../engine/cloud'
import type { Level, LevelProgress, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: CloudState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'instanceStatus': {
      const instance = state.instances[check.name]
      return instance?.status === check.status
    }
    case 'iamGrantExists':
      return state.iamGrants.some((g) => g.principal === check.principal && g.role === check.role)
    case 'autoscaleConfig':
      return state.autoscale !== null && state.autoscale.min === check.min && state.autoscale.max === check.max
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: CloudState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: Level): void {
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}

export function areBasicsComplete(progress: Record<string, LevelProgress>, levels: Level[]): boolean {
  const basics = levels.filter((l) => l.category === 'basics')
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function isLevelUnlocked(
  level: Level,
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (level.category === 'basics') return true
  return areBasicsComplete(progress, levels)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- levelManager
```

Expected: all pass.

- [ ] **Step 5: Full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: all green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add category-level unlock rule (challenges gated on basics completion)"
```

---

## Task 9: 4 new `challenges` levels

**Files:**
- Create: `src/levels/challenges-01.json`, `src/levels/challenges-02.json`, `src/levels/challenges-03.json`, `src/levels/challenges-04.json`
- Modify: `src/levels/index.ts`, `src/levels/index.test.ts`

**Interfaces:**
- 4 new levels registered alongside the 4 `basics` ones. No new engine verbs, no new `ObjectiveCheck` types.

- [ ] **Step 1: Write the failing integration test (full replacement of `src/levels/index.test.ts`)**

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, isLevelUnlocked } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { CloudState, ParsedCommand } from '../lib/engine/cloud'
import type { LevelProgress } from '../lib/game/objectives'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['cloud instance create web us-east1'],
  'basics-02': ['cloud instance stop web'],
  'basics-03': ['cloud iam grant maria viewer'],
  'basics-04': ['cloud autoscale set 2 5'],
  'challenges-01': [
    'cloud instance stop api-legacy',
    'cloud instance create api us-east1',
    'cloud instance create api-replica us-west1',
  ],
  'challenges-02': ['cloud iam grant diego editor', 'cloud autoscale set 3 8'],
  'challenges-03': [
    'cloud storage create backups us-central1',
    'cloud iam grant backup-service viewer',
    'cloud instance stop staging-old',
  ],
  'challenges-04': [
    'cloud instance create app us-east1',
    'cloud instance create app-eu europe-west1',
    'cloud iam grant ops admin',
    'cloud autoscale set 4 12',
  ],
}

describe('level content', () => {
  it('registers exactly 8 levels', () => {
    expect(getAllLevels().length).toBe(8)
  })

  it('registers 4 basics and 4 challenges levels', () => {
    const levels = getAllLevels()
    expect(levels.filter((l) => l.category === 'basics')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'challenges')).toHaveLength(4)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: CloudState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const cmd = parseCommand(input)
        if (!cmd) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommand(state, cmd)
        state = result.state
        if (!result.error) ranCommands.push(cmd)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})

describe('challenges unlock rule (real registered levels)', () => {
  it('locks every challenges level when no basics are completed', () => {
    const levels = getAllLevels()
    const challenges = levels.filter((l) => l.category === 'challenges')
    for (const level of challenges) {
      expect(isLevelUnlocked(level, levels, {})).toBe(false)
    }
  })

  it('unlocks every challenges level once all 4 basics are completed', () => {
    const levels = getAllLevels()
    const basics = levels.filter((l) => l.category === 'basics')
    const progress: Record<string, LevelProgress> = {}
    for (const level of basics) {
      progress[level.id] = { completed: true, stars: 1, hintsUsed: 0 }
    }

    for (const level of levels.filter((l) => l.category === 'challenges')) {
      expect(isLevelUnlocked(level, levels, progress)).toBe(true)
    }
  })

  it('stays locked if even one basics level is missing from progress', () => {
    const levels = getAllLevels()
    const basics = levels.filter((l) => l.category === 'basics')
    const progress: Record<string, LevelProgress> = {}
    for (const level of basics.slice(0, -1)) {
      progress[level.id] = { completed: true, stars: 1, hintsUsed: 0 }
    }

    for (const level of levels.filter((l) => l.category === 'challenges')) {
      expect(isLevelUnlocked(level, levels, progress)).toBe(false)
    }
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- levels/index
```

Expected: fails — only 4 levels exist so far, the 4 `challenges-0X.json` files don't exist yet.

- [ ] **Step 3: Create `src/levels/challenges-01.json`**

```json
{
  "id": "challenges-01",
  "title": "Migración de flota",
  "description": "El equipo migra la app 'api' a instancias nuevas. Quedó una instancia vieja 'api-legacy' corriendo de más: apagala. Después levantá 'api' en 'us-east1' y 'api-replica' en 'us-west1' para tener redundancia entre zonas.",
  "category": "challenges",
  "initialState": {
    "instances": {
      "api-legacy": { "name": "api-legacy", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Apagá 'api-legacy'", "check": { "type": "instanceStatus", "name": "api-legacy", "status": "stopped" } },
    { "description": "Creá 'api' en 'us-east1'", "check": { "type": "instanceStatus", "name": "api", "status": "running" } },
    { "description": "Creá 'api-replica' en 'us-west1'", "check": { "type": "instanceStatus", "name": "api-replica", "status": "running" } }
  ],
  "hints": [
    "Probá cloud instance stop api-legacy",
    "Probá cloud instance create api us-east1",
    "Probá cloud instance create api-replica us-west1"
  ],
  "maxCommands": 3
}
```

- [ ] **Step 4: Create `src/levels/challenges-02.json`**

```json
{
  "id": "challenges-02",
  "title": "Acceso y elasticidad",
  "description": "Se suma un nuevo SRE al equipo y hay un pico de tráfico previsto para el lanzamiento. Dale acceso de 'editor' a 'diego' y configurá el autoescalado entre 3 y 8 instancias para bancar la demanda.",
  "category": "challenges",
  "initialState": {
    "instances": {
      "web": { "name": "web", "zone": "us-east1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Otorgale el rol 'editor' a 'diego'", "check": { "type": "iamGrantExists", "principal": "diego", "role": "editor" } },
    { "description": "Configurá el autoescalado entre 3 y 8 instancias", "check": { "type": "autoscaleConfig", "min": 3, "max": 8 } }
  ],
  "hints": [
    "Probá cloud iam grant diego editor",
    "Probá cloud autoscale set 3 8"
  ],
  "maxCommands": 2
}
```

- [ ] **Step 5: Create `src/levels/challenges-03.json`**

```json
{
  "id": "challenges-03",
  "title": "Backups y limpieza",
  "description": "Antes de la auditoría de seguridad hay que ordenar la cuenta: creá el bucket 'backups' en 'us-central1' para el nuevo proceso de respaldo, otorgale el rol 'viewer' al servicio 'backup-service', y apagá 'staging-old', una instancia de pruebas que nadie usa hace semanas.",
  "category": "challenges",
  "initialState": {
    "instances": {
      "staging-old": { "name": "staging-old", "zone": "us-central1", "size": "small", "status": "running" }
    },
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Creá el bucket 'backups' en 'us-central1'", "check": { "type": "commandRan", "verb": "storage-create", "name": "backups" } },
    { "description": "Otorgale el rol 'viewer' a 'backup-service'", "check": { "type": "iamGrantExists", "principal": "backup-service", "role": "viewer" } },
    { "description": "Apagá 'staging-old'", "check": { "type": "instanceStatus", "name": "staging-old", "status": "stopped" } }
  ],
  "hints": [
    "Probá cloud storage create backups us-central1",
    "Probá cloud iam grant backup-service viewer",
    "Probá cloud instance stop staging-old"
  ],
  "maxCommands": 3
}
```

- [ ] **Step 6: Create `src/levels/challenges-04.json`**

```json
{
  "id": "challenges-04",
  "title": "Día de lanzamiento",
  "description": "Es el día del lanzamiento. Levantá 'app' en 'us-east1' y 'app-eu' en 'europe-west1' para cubrir ambas regiones, dale acceso de 'admin' a 'ops' para que puedan responder a incidentes, y configurá el autoescalado entre 4 y 12 instancias para el pico de tráfico esperado.",
  "category": "challenges",
  "initialState": {
    "instances": {},
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Creá 'app' en 'us-east1'", "check": { "type": "instanceStatus", "name": "app", "status": "running" } },
    { "description": "Creá 'app-eu' en 'europe-west1'", "check": { "type": "instanceStatus", "name": "app-eu", "status": "running" } },
    { "description": "Otorgale el rol 'admin' a 'ops'", "check": { "type": "iamGrantExists", "principal": "ops", "role": "admin" } },
    { "description": "Configurá el autoescalado entre 4 y 12 instancias", "check": { "type": "autoscaleConfig", "min": 4, "max": 12 } }
  ],
  "hints": [
    "Probá cloud instance create app us-east1",
    "Probá cloud instance create app-eu europe-west1",
    "Probá cloud iam grant ops admin",
    "Probá cloud autoscale set 4 12"
  ],
  "maxCommands": 4
}
```

- [ ] **Step 7: Register the 4 new levels in `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import { assertValidLevel } from '../lib/game/levelValidation'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'
import challenges01 from './challenges-01.json'
import challenges02 from './challenges-02.json'
import challenges03 from './challenges-03.json'
import challenges04 from './challenges-04.json'

const RAW_LEVELS: unknown[] = [
  basics01,
  basics02,
  basics03,
  basics04,
  challenges01,
  challenges02,
  challenges03,
  challenges04,
]

const ALL_LEVELS: Level[] = RAW_LEVELS.map((raw) => assertValidLevel(raw))

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test -- levels/index
```

Expected: all pass, including the 8 per-level solution checks and the 3 unlock-rule checks.

- [ ] **Step 9: Full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: all green.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/levels
git commit -m "feat: add 4 challenges levels (multi-instance, IAM+autoscale combo, storage, capstone)"
```

---

## Task 10: `LevelSelect.svelte` — lock icons, stars, achievements strip

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- No new exports. Pure UI wiring of `isLevelUnlocked`, `playerSave`, and `checkAchievements`/`getAllAchievements` already covered by unit tests in earlier tasks — no `.svelte` component tests exist in this codebase, so this task is verified via `pnpm check` + the full suite, same as the MVP plan's screen-wiring tasks.

- [ ] **Step 1: Rewrite `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels, isLevelUnlocked } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { checkAchievements, getAllAchievements } from '../lib/gamification/achievements'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  const earnedIds = $derived(checkAchievements($playerSave.levels, $playerSave.stats, levels.length))

  function stars(levelId: string): string {
    const count = $playerSave.levels[levelId]?.stars ?? 0
    return '★'.repeat(count) + '☆'.repeat(3 - count)
  }

  function unlocked(level: (typeof levels)[number]): boolean {
    return isLevelUnlocked(level, levels, $playerSave.levels)
  }
</script>

<div class="select-screen">
  <h1>oh-my-cloud</h1>
  <p>Elegí un nivel para empezar</p>

  <div class="achievements-strip">
    <span class="achievements-count">🏆 Logros: {earnedIds.length}/{allAchievements.length}</span>
    <ul class="badges">
      {#each allAchievements as achievement (achievement.id)}
        <li
          class:earned={earnedIds.includes(achievement.id)}
          title="{achievement.title} — {achievement.description}"
        >
          🏅
        </li>
      {/each}
    </ul>
  </div>

  <ul class="levels">
    {#each levels as level (level.id)}
      {@const isUnlocked = unlocked(level)}
      {@const completed = $playerSave.levels[level.id]?.completed ?? false}
      <li>
        <button
          class:locked={!isUnlocked}
          disabled={!isUnlocked}
          onclick={() => startLevel(level)}
        >
          <span class="title">
            {level.title}
            {#if !isUnlocked}<span class="lock">🔒</span>{/if}
          </span>
          <span class="desc">{level.description}</span>
          {#if completed}
            <span class="stars">{stars(level.id)}</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .select-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 100vh;
    padding: 48px 16px;
    gap: 8px;
    overflow-y: auto;
  }

  h1 { font-size: 28px; }

  p { color: var(--text-muted); margin-bottom: 8px; }

  .achievements-strip {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 24px;
  }

  .achievements-count {
    font-size: 13px;
    color: var(--text-muted);
  }

  .badges {
    list-style: none;
    display: flex;
    gap: 4px;
  }

  .badges li {
    opacity: 0.25;
    font-size: 16px;
    filter: grayscale(1);
  }

  .badges li.earned {
    opacity: 1;
    filter: none;
  }

  .levels {
    list-style: none;
    width: 100%;
    max-width: 480px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  button {
    width: 100%;
    text-align: left;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px 16px;
    color: var(--text);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  button:hover:not(.locked) { border-color: var(--blue); }

  button.locked {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .title {
    font-weight: bold;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .lock { font-size: 12px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars {
    font-size: 14px;
    color: var(--yellow);
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Full suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: all green (no regressions — this file has no dedicated unit tests, so this is confirming everything it imports still behaves as covered by earlier tasks).

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/screens/LevelSelect.svelte
git commit -m "feat: show lock state, stars, and an achievements strip on the level select screen"
```

---

## Task 11: `Game.svelte` — progressive hint reveal, level-complete result

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- No new exports. Replaces the old all-hints `<details>` block with a tracked, one-at-a-time reveal wired to `revealHint()`, and wires `completeLevel()` into an `$effect` that fires once per solve (same pattern `oh-my-kube`'s `LevelInfo.svelte` uses, minus the timer-driven parts — this engine has none).

- [ ] **Step 1: Rewrite `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let result: { score: number; stars: number } | null = $state(null)
  let lastLevelId: string | null = null

  $effect(() => {
    const level = $gameState.currentLevel
    if (!level || level.id === lastLevelId) return
    lastLevelId = level.id
    revealedHints = []
    result = null
  })

  $effect(() => {
    if ($isLevelComplete && !result) {
      result = completeLevel()
    }
  })

  function onRevealHint() {
    const hint = revealHint()
    if (hint) revealedHints = [...revealedHints, hint]
  }

  const totalHints = $derived($gameState.currentLevel?.hints.length ?? 0)
  const allHintsRevealed = $derived(revealedHints.length >= totalHints)
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">{$gameState.currentLevel?.title ?? ''}</span>
  </header>

  <div class="main-area">
    <p class="description">{$gameState.currentLevel?.description ?? ''}</p>
    <ul class="objectives">
      {#each $gameState.currentLevel?.objectives ?? [] as objective, i}
        <li class:done={$gameState.objectiveResults[i]}>
          <span class="check">{$gameState.objectiveResults[i] ? '✓' : '○'}</span>
          {objective.description}
        </li>
      {/each}
    </ul>

    {#if result}
      <p class="complete">¡Nivel completo! {'⭐'.repeat(result.stars)} — {result.score} pts</p>
    {/if}

    <div class="hints">
      <div class="hints-header">
        <span>Pistas ({revealedHints.length}/{totalHints})</span>
        {#if !allHintsRevealed && totalHints > 0 && !result}
          <button class="hint-btn" onclick={onRevealHint}>Pedir pista 💡</button>
        {/if}
      </div>
      {#if revealedHints.length > 0}
        <ul class="hint-list">
          {#each revealedHints as hint}
            <li>{hint}</li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>

  <div class="terminal-area">
    <Terminal />
  </div>
</div>

<style>
  .game-layout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    height: 40px;
    flex-shrink: 0;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
  }

  .back {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 14px;
  }

  .back:hover { color: var(--text); }

  .title { font-weight: bold; font-size: 16px; }

  .main-area {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    min-height: 0;
  }

  .description { color: var(--text-muted); margin-bottom: 16px; }

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; }

  .objectives li { display: flex; align-items: center; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .complete { color: var(--green); font-weight: bold; margin-top: 16px; }

  .hints {
    margin-top: 16px;
    color: var(--text-muted);
  }

  .hints-header {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 13px;
  }

  .hint-btn {
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--text);
    cursor: pointer;
    padding: 4px 10px;
    font-size: 13px;
  }

  .hint-btn:hover { border-color: var(--blue); }

  .hint-list {
    list-style: none;
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .hint-list li {
    font-size: 13px;
    padding: 4px 0;
  }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Full suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: all green.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/screens/Game.svelte
git commit -m "feat: track hint reveal and show the score/stars result on level completion"
```

---

## Task 12: Onboarding overlay

**Files:**
- Modify: `src/lib/stores/game.ts` (add `'onboarding'` to `GameScreen`)
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- `GameScreen` gains a third value. `+page.svelte` loads the save on mount and routes to `'onboarding'` when `hasSeenOnboarding` is `false`.

- [ ] **Step 1: Extend `GameScreen` in `src/lib/stores/game.ts`**

Only the type alias changes — everything else in the file stays exactly as Task 7 left it:

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/cloud'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives, getAllLevels } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { checkAchievements } from '../gamification/achievements'
import { cloudState, resetCloudState } from './cloud'
import {
  playerSave,
  updateLevelProgress,
  setAchievements,
  saveToStorage,
  recordInstanceCreated,
  recordInstanceStopped,
  recordIamGrantIssued,
  recordAutoscaleConfigured,
} from './player'

export type GameScreen = 'select' | 'game' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  commandCount: number
  hintsUsed: number
  objectiveResults: boolean[]
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  commandCount: 0,
  hintsUsed: 0,
  objectiveResults: [],
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetCloudState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

function recordVerbStat(verb: ParsedCommand['verb']): void {
  switch (verb) {
    case 'instance-create':
      recordInstanceCreated()
      break
    case 'instance-stop':
      recordInstanceStopped()
      break
    case 'iam-grant':
      recordIamGrantIssued()
      break
    case 'autoscale-set':
      recordAutoscaleConfigured()
      break
  }
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(cloudState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(cloudState)
  const result = applyCommand(state, cmd)
  cloudState.set(result.state)

  if (!result.error) {
    recordVerbStat(cmd.verb)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, commandCount: g.commandCount + 1, objectiveResults }
  })

  return result
}

export function revealHint(): string | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.hintsUsed >= $g.currentLevel.hints.length) return null

  const hint = $g.currentLevel.hints[$g.hintsUsed]
  gameState.update((g) => ({ ...g, hintsUsed: g.hintsUsed + 1 }))

  return hint
}

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.objectiveResults.length === 0 || !$g.objectiveResults.every(Boolean)) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  const earned = checkAchievements(get(playerSave).levels, get(playerSave).stats, getAllLevels().length)
  setAchievements(earned)

  saveToStorage()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 2: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es la nube?',
      body: 'La nube es alquilar cómputo, almacenamiento y otros servicios de infraestructura bajo demanda a un proveedor, en vez de comprar y mantener servidores propios. Pagás por lo que usás, y podés prender o apagar recursos cuando los necesitás.',
      icon: '☁️',
    },
    {
      title: 'Conceptos clave',
      body: 'Una instancia de cómputo es una máquina virtual que alquilás por tiempo de uso. IAM controla quién puede hacer qué sobre los recursos de la cuenta — la base de la seguridad en la nube. El autoescalado agrega o quita instancias automáticamente según la demanda real, en vez de dejar capacidad fija reservada todo el tiempo.',
      icon: '🌐',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Cada nivel tiene objetivos que cumplir escribiendo comandos en la terminal de abajo. Todos los comandos empiezan con "cloud". Escribí el comando, presioná Enter, y mirá qué pasa en la cuenta.',
      icon: '⌨️',
      tips: [
        'Usá las pistas (💡) si te trabás',
        'No hay penalización por equivocarse — probá todo',
        'Los niveles "challenges" se desbloquean cuando completás los 4 básicos',
      ],
    },
  ]

  let index = $state(0)

  function next() {
    if (index < SCREENS.length - 1) {
      index += 1
    } else {
      setHasSeenOnboarding(true)
      setScreen('select')
    }
  }
</script>

<div class="onboarding">
  <div class="card">
    <div class="icon">{SCREENS[index].icon}</div>
    <h2>{SCREENS[index].title}</h2>
    <p>{SCREENS[index].body}</p>
    {#if SCREENS[index].tips}
      <ul class="tips">
        {#each SCREENS[index].tips as tip}
          <li>{tip}</li>
        {/each}
      </ul>
    {/if}
    <div class="nav">
      <span class="dots">
        {#each SCREENS as _, i}
          <span class="dot" class:active={i === index}></span>
        {/each}
      </span>
      <button onclick={next}>
        {index < SCREENS.length - 1 ? 'Siguiente →' : '¡Empezar! →'}
      </button>
    </div>
  </div>
</div>

<style>
  .onboarding {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100vh;
    background: var(--bg);
  }

  .card {
    max-width: 500px;
    padding: 36px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    text-align: center;
  }

  .icon {
    font-size: 48px;
    margin-bottom: 12px;
  }

  h2 {
    color: var(--blue);
    margin: 0 0 16px;
  }

  p {
    color: var(--text);
    line-height: 1.6;
    margin: 0 0 20px;
    text-align: left;
  }

  .tips {
    list-style: none;
    padding: 0;
    margin: 0 0 20px;
    text-align: left;
  }

  .tips li {
    padding: 6px 0;
    color: var(--text-muted);
    font-size: 14px;
    line-height: 1.5;
  }

  .tips li::before {
    content: '→ ';
    color: var(--green);
  }

  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .dots {
    display: flex;
    gap: 6px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--border);
    transition: background 0.2s;
  }

  .dot.active {
    background: var(--blue);
  }

  button {
    padding: 10px 24px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-overlay);
    color: var(--text);
    cursor: pointer;
    font-size: 14px;
  }

  button:hover {
    background: var(--border);
  }
</style>
```

- [ ] **Step 3: Wire it into `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { gameState, setScreen } from '../lib/stores/game'
  import { playerSave, loadFromStorage } from '../lib/stores/player'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
  import Onboarding from '../screens/Onboarding.svelte'

  onMount(() => {
    loadFromStorage()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })
</script>

{#if $gameState.screen === 'game'}
  <Game />
{:else if $gameState.screen === 'onboarding'}
  <Onboarding />
{:else}
  <LevelSelect />
{/if}
```

- [ ] **Step 4: Run the full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test && pnpm check
```

Expected: all green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add src/lib/stores/game.ts src/screens/Onboarding.svelte src/routes/+page.svelte
git commit -m "feat: add one-time onboarding overlay"
```

---

## Task 13: Full verification and README update

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm test
```

Expected: all tests pass — types (Task 1), level validation (Task 2), guard wiring + basics content (Task 3), scoring (Task 4), achievements (Task 5), player store (Task 6), game store wiring (Task 7), unlock rule (Task 8), challenges level content + unlock integration (Task 9).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-cloud/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-cloud" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Update `README.md`**

```markdown
# oh-my-cloud

Sexto juego del ecosistema oh-my-devops — aprendé Cloud básico jugando, con un CLI simulado propio (`cloud`).

## MVP (Fase 6)

- Motor de comandos: `cloud instance create/stop/list`, `cloud storage create`, `cloud iam grant`, `cloud autoscale set`.
- Ejecución 100% síncrona y determinística.
- Solo terminal (xterm.js) — sin dashboard visual, sin billing simulado, sin verbo para borrar instancias todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-cloud-mvp-design.md` para el diseño completo del MVP.

## Wave 1 — Progresión y enganche

- 8 niveles: 4 `basics` (siempre desbloqueados) + 4 `challenges` (se desbloquean todos juntos al completar los 4 `basics`).
- Puntaje con estrellas 1-3 por nivel según pistas usadas y comandos vs. el presupuesto del nivel.
- 6 logros sobre 4 stats de por-vida (instancias creadas/apagadas, grants de IAM, configuraciones de autoescalado), visibles como una tira de badges en el selector de niveles.
- Progreso guardado en `localStorage` (sin Tauri) — persiste entre sesiones del navegador.
- Onboarding de 3 pantallas la primera vez que se abre el juego.
- Contenido de niveles validado en runtime al registrarse (`levelValidation.ts`) — un nivel malformado tira un error explícito con el `id` y el campo en falta, en vez de castearse en silencio.

Ver `docs/superpowers/specs/2026-07-16-oh-my-cloud-wave1-progression-design.md` para el diseño completo de esta wave.

## Desarrollo

\`\`\`bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
\`\`\`
```

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git add README.md
git commit -m "docs: document Wave 1 progression features in the README"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-cloud
git log --oneline
git status
```

Expected: 26 commits total (11 from the MVP, 2 design/plan docs for this wave, and 13 from Tasks 1-13), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Visual dashboard, live config editor, and any new engine verb/`ObjectiveCheck` — Waves 2, 3, and 4 respectively.
- A live timer, `bestTime`, a time bonus in scoring, or auto-reveal-on-idle for hints — this architecture has no timers anywhere.
- A per-level `unlocks` dependency chain — the unlock rule here is category-level only (`challenges` gated on all `basics` being `completed`).
- A dedicated `Achievements` screen/route — the compact strip on `LevelSelect.svelte` is enough for this wave.
- Tauri — this repo stays `localStorage`-only.
- Touching `parser.ts`/`simulator.ts`/`cloud.ts` — no new verb, no new state field.
- Updating `gameUrl`/`gameStatus` for the `cloud` node in the `oh-my-devops` hub, or fixing the same `as unknown as Level` finding in the other 5 sibling repos that share it (`oh-my-helm`, `oh-my-networking`, `oh-my-git`, `oh-my-linux`, `oh-my-monitoring`) — each gets its own Wave 1 separately.
- Save migration beyond merge-with-defaults for missing fields — no save schema version yet.
