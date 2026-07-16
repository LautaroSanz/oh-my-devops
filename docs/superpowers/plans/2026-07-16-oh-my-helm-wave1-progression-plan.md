# oh-my-helm Wave 1 (Progresión y enganche) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 1-11 modify a shared, growing set of files sequentially and MUST run in order, never in parallel** (each task's fixtures/wiring depend on the previous task's exports).

**Goal:** Add progression and engagement to `oh-my-helm` without touching the command engine: achievements, star scoring, persisted save/load, a category-based unlock gate (challenges locked until all basics are complete), 4 new harder "challenges" levels, a one-time onboarding overlay, and a runtime validation guard that replaces the blind `as unknown as Level` cast.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-helm-wave1-progression-design.md`

**Reference implementation (shape only, not copied verbatim):** `oh-my-kube`'s `src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`.

## Global Constraints

- **No engine changes.** `src/lib/engine/releases.ts`, `parser.ts`, `simulator.ts` are untouched. No new `HelmVerb`, no new `ObjectiveCheck` variant.
- **No wall-clock timers anywhere** — no `Date.now()`-based elapsed time, no `setInterval`/`setTimeout` driving game logic or scoring. `oh-my-kube` uses a real timer for its score bonus; this game's 9 non-kube siblings stay fully synchronous and deterministic, so `calculateScore` takes no time argument.
- **No Tauri.** `saveToFile`/`loadFromFile` are synchronous functions that read/write `localStorage` directly under the key `oh-my-helm-save`.
- **`category` is a required field on `Level`**, not optional — the unlock rule depends on it and a required field lets `pnpm check` catch a level missing it, instead of silently defaulting.
- **Every step that changes code shows the complete file** — no partial diffs, no "similar to Task N".
- **TDD for every module task**: write/extend the test file first, run it to see it fail for the right reason, implement, run it to see it pass, then commit.

---

## Task 1: Extend domain types (`Level.category`, `Level.maxCommands`, `LevelProgress`)

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelManager.test.ts`, `src/lib/stores/game.test.ts` (existing manual `Level` fixtures need `category`)
- Modify: `src/levels/basics-01.json`, `basics-02.json`, `basics-03.json`, `basics-04.json` (add `"category"` and `"maxCommands"`)

**Interfaces:**
- Produces: `LevelCategory`, `Level.category`, `Level.maxCommands?`, `LevelProgress` — consumed by every later task in this plan.

This is a type-level change with no new runtime module, so the "RED" step is a failing `pnpm check` (excess-property errors on the `category` field the fixtures are about to reference), not a failing `pnpm test`.

- [ ] **Step 1: Add `category` to the existing test fixtures (RED by type-check)**

Edit `src/lib/game/levelManager.test.ts` — add `category: 'basics'` to each of the three manually-constructed `Level` literals (the ones with ids `test-level`, `registry-test`, `registry-test-2`). Full file after the edit:

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { HelmState, ParsedCommand, ReleaseState } from '../engine/releases'
import type { Level } from './objectives'

function release(overrides: Partial<ReleaseState> = {}): ReleaseState {
  return {
    name: 'web',
    status: 'deployed',
    revisions: [{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('releaseStatus matches a release in the expected status', () => {
    const state: HelmState = { releases: { web: release({ status: 'deployed' }) }, availableCharts: {} }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'uninstalled' }, state, [])).toBe(false)
  })

  it('releaseStatus is false when the release does not exist', () => {
    const state: HelmState = { releases: {}, availableCharts: {} }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(false)
  })

  it('releaseRevision matches the current revision number of a deployed release', () => {
    const state: HelmState = {
      releases: {
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 2 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, state, [])).toBe(false)
  })

  it('releaseRevision is false when the release is uninstalled or missing', () => {
    const uninstalled: HelmState = { releases: { web: release({ status: 'uninstalled' }) }, availableCharts: {} }
    const missing: HelmState = { releases: {}, availableCharts: {} }
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, uninstalled, [])).toBe(false)
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, missing, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'uninstall', name: 'web' }]
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall', name: 'web' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall', name: 'cache' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'install' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: { releases: {}, availableCharts: {} },
      objectives: [
        { description: 'a', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } },
        { description: 'b', check: { type: 'releaseStatus', name: 'web', status: 'uninstalled' } },
      ],
      hints: [],
    }
    const state: HelmState = { releases: { web: release({ status: 'deployed' }) }, availableCharts: {} }
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', category: 'basics', initialState: { releases: {}, availableCharts: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', category: 'basics', initialState: { releases: {}, availableCharts: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

Edit `src/lib/stores/game.test.ts` — add `category: 'basics'` to `testLevel()`'s return object (the `otherLevel` fixture spreads `...testLevel()` so it inherits it automatically). Full file after the edit:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { helmState } from './helm'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      releases: {},
      availableCharts: { nginx: ['1.0.0'] },
    },
    objectives: [{ description: 'succeed', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets helm state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('helm install web nginx')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        releases: {
          cache: {
            name: 'cache',
            status: 'deployed',
            revisions: [{ number: 1, chart: 'redis-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
          },
        },
        availableCharts: { redis: ['1.0.0'] },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(helmState).releases['cache'].status).toBe('deployed')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('helm install web nginx')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('helm uninstall nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('helm list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('list')
  })

  it('handles the clear builtin without touching helm state', () => {
    const before = get(helmState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(helmState)).toEqual(before)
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

- [ ] **Step 2: Run type-check to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: FAIL — `Object literal may only specify known properties, and 'category' does not exist in type 'Level'` (repeated for every fixture just edited).

- [ ] **Step 3: Update `src/lib/game/objectives.ts`**

```ts
import type { HelmState, HelmVerb, ReleaseStatus } from '../engine/releases'

export type LevelCategory = 'basics' | 'challenges'

export type ObjectiveCheck =
  | { type: 'releaseStatus'; name: string; status: ReleaseStatus }
  | { type: 'releaseRevision'; name: string; revision: number }
  | { type: 'commandRan'; verb: HelmVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: HelmState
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

- [ ] **Step 4: Run type-check and tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
pnpm test
```

Expected: `pnpm check` → `0 ERRORS 0 WARNINGS`. `pnpm test` → all existing suites still green (the JSON levels still load via `as unknown as Level`, so they're untouched by the stricter type at runtime until Task 2).

- [ ] **Step 5: Add `category`/`maxCommands` to the 4 basics level JSON files**

Replace `src/levels/basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primer release",
  "description": "Todavía no instalaste nada. Instalá el chart disponible.",
  "category": "basics",
  "initialState": {
    "releases": {},
    "availableCharts": { "nginx": ["1.0.0"] }
  },
  "objectives": [
    { "description": "Instalá nginx como el release 'web'", "check": { "type": "releaseStatus", "name": "web", "status": "deployed" } },
    { "description": "Debe quedar en la revisión 1", "check": { "type": "releaseRevision", "name": "web", "revision": 1 } }
  ],
  "hints": ["Probá helm install web nginx"],
  "maxCommands": 2
}
```

Replace `src/levels/basics-02.json`:

```json
{
  "id": "basics-02",
  "title": "Actualizar un release",
  "description": "Salió una nueva versión de nginx. Actualizá el release 'web'.",
  "category": "basics",
  "initialState": {
    "releases": {
      "web": {
        "name": "web",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0", "1.2.0"] }
  },
  "objectives": [
    { "description": "Actualizá 'web' a la nueva versión", "check": { "type": "releaseRevision", "name": "web", "revision": 2 } }
  ],
  "hints": ["Probá helm upgrade web nginx"],
  "maxCommands": 2
}
```

Replace `src/levels/basics-03.json`:

```json
{
  "id": "basics-03",
  "title": "Volver atrás",
  "description": "La última actualización de 'web' rompió todo. Volvé a la revisión anterior.",
  "category": "basics",
  "initialState": {
    "releases": {
      "web": {
        "name": "web",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "superseded" },
          { "number": 2, "chart": "nginx-1.2.0", "values": { "version": "1.2.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0", "1.2.0"] }
  },
  "objectives": [
    { "description": "Volvé 'web' a la configuración de la revisión 1", "check": { "type": "releaseRevision", "name": "web", "revision": 3 } }
  ],
  "hints": ["Probá helm rollback web 1"],
  "maxCommands": 2
}
```

Replace `src/levels/basics-04.json`:

```json
{
  "id": "basics-04",
  "title": "Desinstalar un release",
  "description": "El release 'web' ya no hace falta.",
  "category": "basics",
  "initialState": {
    "releases": {
      "web": {
        "name": "web",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0"] }
  },
  "objectives": [
    { "description": "Desinstalá 'web'", "check": { "type": "releaseStatus", "name": "web", "status": "uninstalled" } }
  ],
  "hints": ["helm uninstall web"],
  "maxCommands": 2
}
```

- [ ] **Step 6: Run the full suite once more**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
pnpm check
```

Expected: both green — the JSON edits don't change runtime behavior yet (still loaded via the old cast), they just prepare the content for Task 2's validation.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/game/objectives.ts src/lib/game/levelManager.test.ts src/lib/stores/game.test.ts src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json
git commit -m "feat: add category and maxCommands to Level, add LevelProgress type"
```

---

## Task 2: Level content validation guard

**Files:**
- Create: `src/lib/game/levelValidation.ts`
- Test: `src/lib/game/levelValidation.test.ts`
- Modify: `src/levels/index.ts` (replace `as unknown as Level` with validated narrowing)

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1).
- Produces: `assertValidLevel(data: unknown): asserts data is Level`, `LevelValidationError` — consumed by `src/levels/index.ts` now and Task 7's expanded level set.

This directly fixes the transversal finding tracked in the hub's `Roadmap.md`: "el contenido de niveles JSON se castea a `Level` vía `as unknown as Level` sin validación de esquema en runtime". The guard lives at the JSON-loading boundary (`registerAllLevels()`), not inside `registerLevel()` itself — `registerLevel()` stays typed to `Level` and is used directly with already-valid TS objects in unit tests (Task 1's fixtures, Task 6's unlock tests), so validating there again would just re-check data the compiler already guarantees.

- [ ] **Step 1: Write the failing tests for the guard**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { assertValidLevel, LevelValidationError } from './levelValidation'

function validLevel(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primer release',
    description: 'Instalá el chart disponible.',
    category: 'basics',
    initialState: {
      releases: {},
      availableCharts: { nginx: ['1.0.0'] },
    },
    objectives: [
      { description: 'Instalá nginx', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } },
    ],
    hints: ['helm install web nginx'],
    ...overrides,
  }
}

describe('assertValidLevel', () => {
  it('accepts a well-formed level', () => {
    expect(() => assertValidLevel(validLevel())).not.toThrow()
  })

  it('accepts an optional maxCommands when it is a positive number', () => {
    expect(() => assertValidLevel(validLevel({ maxCommands: 3 }))).not.toThrow()
  })

  it('rejects non-object input', () => {
    expect(() => assertValidLevel('not an object')).toThrow(LevelValidationError)
    expect(() => assertValidLevel(null)).toThrow(LevelValidationError)
    expect(() => assertValidLevel(undefined)).toThrow(LevelValidationError)
    expect(() => assertValidLevel([1, 2, 3])).toThrow(LevelValidationError)
  })

  it('rejects a missing or empty id', () => {
    expect(() => assertValidLevel(validLevel({ id: '' }))).toThrow(/id/)
    expect(() => assertValidLevel(validLevel({ id: undefined }))).toThrow(/id/)
  })

  it('rejects a missing or empty title, naming the level id and the field', () => {
    expect(() => assertValidLevel(validLevel({ title: '' }))).toThrow(/basics-01/)
    expect(() => assertValidLevel(validLevel({ title: '' }))).toThrow(/title/)
  })

  it('rejects a non-string description', () => {
    expect(() => assertValidLevel(validLevel({ description: 42 }))).toThrow(/description/)
  })

  it('rejects an invalid category', () => {
    expect(() => assertValidLevel(validLevel({ category: 'advanced' }))).toThrow(/category/)
  })

  it('rejects a missing or malformed initialState', () => {
    expect(() => assertValidLevel(validLevel({ initialState: undefined }))).toThrow(/initialState/)
    expect(() =>
      assertValidLevel(validLevel({ initialState: { releases: [], availableCharts: {} } })),
    ).toThrow(/initialState\.releases/)
    expect(() =>
      assertValidLevel(validLevel({ initialState: { releases: {}, availableCharts: null } })),
    ).toThrow(/initialState\.availableCharts/)
  })

  it('rejects objectives that are not a non-empty array', () => {
    expect(() => assertValidLevel(validLevel({ objectives: [] }))).toThrow(/objectives/)
    expect(() => assertValidLevel(validLevel({ objectives: 'nope' }))).toThrow(/objectives/)
  })

  it('rejects an objective with a non-string description', () => {
    const bad = validLevel({
      objectives: [{ description: 42, check: { type: 'releaseStatus', name: 'web', status: 'deployed' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/objectives\[0\]\.description/)
  })

  it('rejects an objective check with an invalid type', () => {
    const bad = validLevel({ objectives: [{ description: 'x', check: { type: 'bogus' } }] })
    expect(() => assertValidLevel(bad)).toThrow(/objectives\[0\]\.check\.type/)
  })

  it('rejects a releaseStatus check with an invalid status', () => {
    const bad = validLevel({
      objectives: [{ description: 'x', check: { type: 'releaseStatus', name: 'web', status: 'pending' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/check\.status/)
  })

  it('rejects a releaseRevision check with a non-numeric revision', () => {
    const bad = validLevel({
      objectives: [{ description: 'x', check: { type: 'releaseRevision', name: 'web', revision: '1' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/check\.revision/)
  })

  it('rejects a commandRan check with an invalid verb', () => {
    const bad = validLevel({ objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'destroy' } }] })
    expect(() => assertValidLevel(bad)).toThrow(/check\.verb/)
  })

  it('rejects hints that are not an array of strings', () => {
    expect(() => assertValidLevel(validLevel({ hints: 'nope' }))).toThrow(/hints/)
    expect(() => assertValidLevel(validLevel({ hints: [42] }))).toThrow(/hints/)
  })

  it('rejects a maxCommands that is zero, negative, or not a number', () => {
    expect(() => assertValidLevel(validLevel({ maxCommands: 0 }))).toThrow(/maxCommands/)
    expect(() => assertValidLevel(validLevel({ maxCommands: -1 }))).toThrow(/maxCommands/)
    expect(() => assertValidLevel(validLevel({ maxCommands: '3' }))).toThrow(/maxCommands/)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./levelValidation` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level } from './objectives'

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges'])
const VALID_RELEASE_STATUSES: ReadonlySet<string> = new Set(['deployed', 'uninstalled'])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set(['releaseStatus', 'releaseRevision', 'commandRan'])
const VALID_VERBS: ReadonlySet<string> = new Set(['install', 'upgrade', 'rollback', 'uninstall', 'list', 'history'])

export class LevelValidationError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(levelId: string, field: string, reason: string): never {
  throw new LevelValidationError(`Invalid level "${levelId}": field "${field}" ${reason}`)
}

function validateObjectiveCheck(check: unknown, levelId: string, index: number): void {
  if (!isRecord(check)) {
    fail(levelId, `objectives[${index}].check`, 'must be an object')
  }

  const type = check.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    fail(
      levelId,
      `objectives[${index}].check.type`,
      `must be one of releaseStatus|releaseRevision|commandRan (got ${JSON.stringify(type)})`,
    )
  }

  if (type === 'releaseStatus') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (typeof check.status !== 'string' || !VALID_RELEASE_STATUSES.has(check.status)) {
      fail(
        levelId,
        `objectives[${index}].check.status`,
        `must be one of deployed|uninstalled (got ${JSON.stringify(check.status)})`,
      )
    }
  }

  if (type === 'releaseRevision') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (typeof check.revision !== 'number') {
      fail(levelId, `objectives[${index}].check.revision`, `must be a number (got ${JSON.stringify(check.revision)})`)
    }
  }

  if (type === 'commandRan') {
    if (typeof check.verb !== 'string' || !VALID_VERBS.has(check.verb)) {
      fail(levelId, `objectives[${index}].check.verb`, `must be a valid helm verb (got ${JSON.stringify(check.verb)})`)
    }
  }
}

export function assertValidLevel(data: unknown): asserts data is Level {
  if (!isRecord(data)) {
    throw new LevelValidationError('Invalid level: expected an object')
  }

  const id = data.id
  if (typeof id !== 'string' || id.length === 0) {
    throw new LevelValidationError(`Invalid level: field "id" must be a non-empty string (got ${JSON.stringify(id)})`)
  }

  if (typeof data.title !== 'string' || data.title.length === 0) {
    fail(id, 'title', 'must be a non-empty string')
  }

  if (typeof data.description !== 'string') {
    fail(id, 'description', 'must be a string')
  }

  if (typeof data.category !== 'string' || !VALID_CATEGORIES.has(data.category)) {
    fail(id, 'category', `must be one of basics|challenges (got ${JSON.stringify(data.category)})`)
  }

  const initialState = data.initialState
  if (!isRecord(initialState)) {
    fail(id, 'initialState', 'must be an object')
  }
  if (!isRecord(initialState.releases)) {
    fail(id, 'initialState.releases', 'must be an object')
  }
  if (!isRecord(initialState.availableCharts)) {
    fail(id, 'initialState.availableCharts', 'must be an object')
  }

  const objectives = data.objectives
  if (!Array.isArray(objectives) || objectives.length === 0) {
    fail(id, 'objectives', 'must be a non-empty array')
  }
  objectives.forEach((obj: unknown, index: number) => {
    if (!isRecord(obj)) {
      fail(id, `objectives[${index}]`, 'must be an object')
    }
    if (typeof obj.description !== 'string' || obj.description.length === 0) {
      fail(id, `objectives[${index}].description`, 'must be a non-empty string')
    }
    validateObjectiveCheck(obj.check, id, index)
  })

  const hints = data.hints
  if (!Array.isArray(hints) || hints.some((h: unknown) => typeof h !== 'string')) {
    fail(id, 'hints', 'must be an array of strings')
  }

  if (data.maxCommands !== undefined && (typeof data.maxCommands !== 'number' || data.maxCommands <= 0)) {
    fail(id, 'maxCommands', `must be a positive number when present (got ${JSON.stringify(data.maxCommands)})`)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `assertValidLevel` tests green.

- [ ] **Step 5: Wire the guard into `src/levels/index.ts`, replacing the blind cast**

Replace `src/levels/index.ts`:

```ts
import { registerLevel } from '../lib/game/levelManager'
import { assertValidLevel } from '../lib/game/levelValidation'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const RAW_LEVELS: unknown[] = [basics01, basics02, basics03, basics04]

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    assertValidLevel(raw)
    registerLevel(raw)
  }
}
```

- [ ] **Step 6: Run the full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
pnpm check
```

Expected: both green — the 4 basics levels (now carrying `category`/`maxCommands` from Task 1) pass validation cleanly, and `src/levels/index.test.ts` still registers and solves all 4.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts src/levels/index.ts
git commit -m "fix: replace blind Level cast with a runtime validation guard"
```

---

## Task 3: Achievements module

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Test: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1).
- Produces: `PlayerStats`, `Achievement`, `checkAchievements(progress, stats, totalLevels?)`, `getAllAchievements()` — consumed by Task 5 (`player.ts`'s `PlayerStats` type) and Task 9 (`LevelSelect.svelte`'s achievements panel).

6 achievements: the 4 verbs' "first time" (`first-install`, `first-upgrade`, `first-rollback`, `first-uninstall` — the last one closes the symmetry gap the brief's `uninstallsRun` stat would otherwise leave orphaned, see spec Decisión 2), plus `helm-master` (complete every level) and `perfectionist` (3 stars on every level).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { installsRun: 0, upgradesRun: 0, rollbacksRun: 0, uninstallsRun: 0, ...overrides }
}

function progress(entries: Record<string, Partial<LevelProgress>>): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const [id, p] of Object.entries(entries)) {
    result[id] = { completed: false, stars: 0, hintsUsed: 0, ...p }
  }
  return result
}

describe('checkAchievements', () => {
  it('returns no achievements for a brand-new player', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })

  it('awards first-install after one successful install', () => {
    expect(checkAchievements({}, stats({ installsRun: 1 }), 8)).toContain('first-install')
  })

  it('awards first-upgrade after one successful upgrade', () => {
    expect(checkAchievements({}, stats({ upgradesRun: 1 }), 8)).toContain('first-upgrade')
  })

  it('awards first-rollback after one successful rollback', () => {
    expect(checkAchievements({}, stats({ rollbacksRun: 1 }), 8)).toContain('first-rollback')
  })

  it('awards first-uninstall after one successful uninstall', () => {
    expect(checkAchievements({}, stats({ uninstallsRun: 1 }), 8)).toContain('first-uninstall')
  })

  it('does not award any verb achievement before its stat reaches 1', () => {
    const earned = checkAchievements({}, stats(), 8)
    expect(earned).not.toContain('first-install')
    expect(earned).not.toContain('first-upgrade')
    expect(earned).not.toContain('first-rollback')
    expect(earned).not.toContain('first-uninstall')
  })

  it('awards helm-master only when every level is completed', () => {
    const partial = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: false } })
    expect(checkAchievements(partial, stats(), 2)).not.toContain('helm-master')

    const complete = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: true } })
    expect(checkAchievements(complete, stats(), 2)).toContain('helm-master')
  })

  it('does not award helm-master when totalLevels is 0', () => {
    expect(checkAchievements({}, stats(), 0)).not.toContain('helm-master')
  })

  it('awards perfectionist only when every level has 3 stars', () => {
    const twoStars = progress({ 'basics-01': { completed: true, stars: 2 }, 'basics-02': { completed: true, stars: 3 } })
    expect(checkAchievements(twoStars, stats(), 2)).not.toContain('perfectionist')

    const threeStars = progress({ 'basics-01': { completed: true, stars: 3 }, 'basics-02': { completed: true, stars: 3 } })
    expect(checkAchievements(threeStars, stats(), 2)).toContain('perfectionist')
  })

  it('can award several achievements at once', () => {
    const earned = checkAchievements({}, stats({ installsRun: 1, upgradesRun: 1 }), 8)
    expect(earned).toEqual(expect.arrayContaining(['first-install', 'first-upgrade']))
  })

  it('defaults totalLevels to 8 when not provided', () => {
    const complete = progress(
      Object.fromEntries(
        ['basics-01', 'basics-02', 'basics-03', 'basics-04', 'challenges-01', 'challenges-02', 'challenges-03', 'challenges-04'].map(
          (id) => [id, { completed: true }],
        ),
      ),
    )
    expect(checkAchievements(complete, stats())).toContain('helm-master')
  })
})

describe('getAllAchievements', () => {
  it('returns exactly the 6 defined achievements with stable ids', () => {
    const ids = getAllAchievements().map((a) => a.id).sort()
    expect(ids).toEqual(
      ['first-install', 'first-rollback', 'first-uninstall', 'first-upgrade', 'helm-master', 'perfectionist'].sort(),
    )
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  installsRun: number
  upgradesRun: number
  rollbacksRun: number
  uninstallsRun: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-install',
    title: 'Primer release',
    description: 'Instalá tu primer release con helm install',
    check: (_, stats) => stats.installsRun >= 1,
  },
  {
    id: 'first-upgrade',
    title: 'Actualización lista',
    description: 'Actualizá un release por primera vez con helm upgrade',
    check: (_, stats) => stats.upgradesRun >= 1,
  },
  {
    id: 'first-rollback',
    title: 'Vuelta atrás',
    description: 'Hacé tu primer rollback con helm rollback',
    check: (_, stats) => stats.rollbacksRun >= 1,
  },
  {
    id: 'first-uninstall',
    title: 'Limpieza',
    description: 'Desinstalá tu primer release con helm uninstall',
    check: (_, stats) => stats.uninstallsRun >= 1,
  },
  {
    id: 'helm-master',
    title: 'Maestro de Helm',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      totalLevels > 0 && Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles',
    check: (progress, _, totalLevels) =>
      totalLevels > 0 && Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `achievements` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/gamification/achievements.ts src/lib/gamification/achievements.test.ts
git commit -m "feat: add achievements module (verb stats + completion/perfection logros)"
```

---

## Task 4: Star scoring module

**Files:**
- Create: `src/lib/game/scoring.ts`
- Test: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1).
- Produces: `calculateScore(level, hintsUsed, commandCount): { stars: number }` — consumed by Task 8 (`stores/game.ts`'s `completeLevel()`).

No time argument (Global Constraints — no wall-clock timers) and no numeric `score`/difficulty bonus like `oh-my-kube`'s version: `Level` has no `difficulty` field in this game, and adding one would be scope creep beyond this wave's scoring ask.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/scoring.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function level(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: { releases: {}, availableCharts: {} },
    objectives: [],
    hints: [],
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('awards 1 star when hints were used, regardless of command count', () => {
    expect(calculateScore(level({ maxCommands: 1 }), 1, 1).stars).toBe(1)
    expect(calculateScore(level({ maxCommands: 10 }), 2, 1).stars).toBe(1)
  })

  it('awards 2 stars when no hints were used but the level has no maxCommands', () => {
    expect(calculateScore(level(), 0, 5).stars).toBe(2)
  })

  it('awards 2 stars when no hints were used but commands exceed maxCommands', () => {
    expect(calculateScore(level({ maxCommands: 2 }), 0, 3).stars).toBe(2)
  })

  it('awards 3 stars when no hints were used and commands are within maxCommands', () => {
    expect(calculateScore(level({ maxCommands: 2 }), 0, 2).stars).toBe(3)
    expect(calculateScore(level({ maxCommands: 2 }), 0, 1).stars).toBe(3)
  })

  it('never exceeds 2 stars when the level does not define maxCommands, even with 0 commands', () => {
    expect(calculateScore(level(), 0, 0).stars).toBe(2)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./scoring` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/scoring.ts`**

```ts
import type { Level } from './objectives'

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { stars: number } {
  let stars = 1

  if (hintsUsed === 0) {
    stars = 2
  }

  if (hintsUsed === 0 && level.maxCommands !== undefined && commandCount <= level.maxCommands) {
    stars = 3
  }

  return { stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `scoring` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add deterministic star scoring (hints + command budget, no timers)"
```

---

## Task 5: Player store (save/load, stats, onboarding flag)

**Files:**
- Modify: `package.json` (add `jsdom` devDependency — needed for `localStorage` in tests)
- Modify: `vitest.config.ts` (set `environment: 'jsdom'`)
- Create: `src/lib/stores/player.ts`
- Test: `src/lib/stores/player.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1), `PlayerStats` from `../gamification/achievements` (Task 3), `HelmVerb` from `../engine/releases`.
- Produces: `PlayerSave`, `playerSave` writable store, `updateLevelProgress`, `recordCommandRun`, `setHasSeenOnboarding`, `saveToFile`, `loadFromFile` — consumed by Task 8 (`stores/game.ts`), Task 9 (`LevelSelect.svelte`), Task 11 (`+layout.svelte`, `Onboarding.svelte`).

None of the 9 non-kube games use Tauri, so `saveToFile`/`loadFromFile` are plain synchronous `localStorage` calls — no `@tauri-apps/plugin-fs` import, no async/await, no fallback dance.

`oh-my-helm`'s test suite has never needed a DOM global before this task (`localStorage` doesn't exist under Vitest's default `node` environment). This task adds `jsdom` first, as a small preparatory infra step, before writing the store that needs it.

- [ ] **Step 1: Add the `jsdom` test environment**

Edit `package.json` — add to `devDependencies` (full file after the edit):

```json
{
  "name": "oh-my-helm",
  "version": "0.1.0",
  "description": "Aprendé Helm / empaquetado jugando — quinto juego del ecosistema oh-my-devops",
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

Replace `vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
})
```

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm install
pnpm test
```

Expected: PASS — every existing test still green under `jsdom` (purely additive: browser globals become available, nothing existing relied on their absence).

- [ ] **Step 2: Write the failing tests for the player store**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  recordCommandRun,
  setHasSeenOnboarding,
  saveToFile,
  loadFromFile,
} from './player'

const STORAGE_KEY = 'oh-my-helm-save'

const defaultSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { installsRun: 0, upgradesRun: 0, rollbacksRun: 0, uninstallsRun: 0 },
  hasSeenOnboarding: false,
}

beforeEach(() => {
  localStorage.removeItem(STORAGE_KEY)
  playerSave.set(JSON.parse(JSON.stringify(defaultSave)))
})

describe('playerSave defaults', () => {
  it('starts with no progress, no achievements, and zero stats', () => {
    expect(get(playerSave)).toEqual(defaultSave)
  })
})

describe('updateLevelProgress', () => {
  it('stores a first-time completion as-is', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
  })

  it('keeps the best stars seen across attempts', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('never downgrades stars on a worse retry', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('keeps the lowest bestCommands and hintsUsed seen', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 5, hintsUsed: 1 })
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 2, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(2)
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('keeps completed true once achieved, even if a later call reports false', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })

  it('recomputes totalScore as the sum of stars * 100 across all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('recordCommandRun', () => {
  it('increments installsRun on install', () => {
    recordCommandRun('install')
    expect(get(playerSave).stats.installsRun).toBe(1)
  })

  it('increments upgradesRun on upgrade', () => {
    recordCommandRun('upgrade')
    expect(get(playerSave).stats.upgradesRun).toBe(1)
  })

  it('increments rollbacksRun on rollback', () => {
    recordCommandRun('rollback')
    expect(get(playerSave).stats.rollbacksRun).toBe(1)
  })

  it('increments uninstallsRun on uninstall', () => {
    recordCommandRun('uninstall')
    expect(get(playerSave).stats.uninstallsRun).toBe(1)
  })

  it('does not touch stats for list or history', () => {
    recordCommandRun('list')
    recordCommandRun('history')
    expect(get(playerSave).stats).toEqual(defaultSave.stats)
  })

  it('accumulates across repeated calls', () => {
    recordCommandRun('install')
    recordCommandRun('install')
    recordCommandRun('install')
    expect(get(playerSave).stats.installsRun).toBe(3)
  })
})

describe('setHasSeenOnboarding', () => {
  it('sets the flag to true', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })

  it('sets the flag back to false', () => {
    setHasSeenOnboarding(true)
    setHasSeenOnboarding(false)
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })
})

describe('saveToFile / loadFromFile', () => {
  it('round-trips the current playerSave through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    recordCommandRun('install')
    saveToFile()

    playerSave.set(JSON.parse(JSON.stringify(defaultSave)))
    loadFromFile()

    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
    expect(get(playerSave).stats.installsRun).toBe(1)
  })

  it('keeps defaults when there is nothing saved yet', () => {
    loadFromFile()
    expect(get(playerSave)).toEqual(defaultSave)
  })

  it('keeps defaults when the saved data is corrupted JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    loadFromFile()
    expect(get(playerSave)).toEqual(defaultSave)
  })

  it('fills in fields missing from a save written before they existed', () => {
    const legacy = { levels: { 'basics-01': { completed: true, stars: 2, hintsUsed: 0 } } }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy))

    loadFromFile()

    const p = get(playerSave)
    expect(p.levels['basics-01'].stars).toBe(2)
    expect(p.stats).toEqual(defaultSave.stats)
    expect(p.hasSeenOnboarding).toBe(false)
    expect(p.achievements).toEqual([])
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `./player` module does not exist yet.

- [ ] **Step 4: Create `src/lib/stores/player.ts`**

```ts
import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { HelmVerb } from '../engine/releases'
import type { PlayerStats } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-helm-save'

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: {
    installsRun: 0,
    upgradesRun: 0,
    rollbacksRun: 0,
    uninstallsRun: 0,
  },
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

export function recordCommandRun(verb: HelmVerb): void {
  playerSave.update(($p) => {
    switch (verb) {
      case 'install':
        return { ...$p, stats: { ...$p.stats, installsRun: $p.stats.installsRun + 1 } }
      case 'upgrade':
        return { ...$p, stats: { ...$p.stats, upgradesRun: $p.stats.upgradesRun + 1 } }
      case 'rollback':
        return { ...$p, stats: { ...$p.stats, rollbacksRun: $p.stats.rollbacksRun + 1 } }
      case 'uninstall':
        return { ...$p, stats: { ...$p.stats, uninstallsRun: $p.stats.uninstallsRun + 1 } }
      default:
        return $p
    }
  })
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToFile()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
    levels: parsed.levels ?? defaultSave.levels,
    achievements: parsed.achievements ?? defaultSave.achievements,
  }
}

export function saveToFile(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

export function loadFromFile(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return
  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data — keep the defaults already in the store
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `player` tests green, plus every earlier test still passing.

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add package.json pnpm-lock.yaml vitest.config.ts src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player save store (localStorage persistence, stats, onboarding flag)"
```

---

## Task 6: Category-based unlock logic

**Files:**
- Modify: `src/lib/game/levelManager.ts` (add `getUnlockedLevels`)
- Create: `src/lib/game/levelManager.unlock.test.ts` (deliberately a **separate** test file — see note below)

**Interfaces:**
- Consumes: `Level`, `LevelProgress` from `./objectives` (Task 1).
- Produces: `getUnlockedLevels(progress: Record<string, LevelProgress>): string[]` — consumed by Task 9 (`LevelSelect.svelte`).

`LEVEL_REGISTRY` is a module-level singleton shared by every `it()` in a given test **file** (Vitest gives each test file its own fresh module graph, so the registry only leaks across `it()` blocks within the same file, not across files). `levelManager.test.ts` already registers several `category: 'basics'` fixtures (`test-level`, `registry-test`, `registry-test-2`) under its own ids. If the unlock tests lived in that same file, asserting "challenges unlock once every basics level is complete" would require marking those *other* describe blocks' fixtures complete too — a brittle, order-dependent coupling. Putting `getUnlockedLevels` tests in their own file sidesteps that entirely: this file's registry only ever contains the 2-3 levels each test registers.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/levelManager.unlock.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { registerLevel, getUnlockedLevels } from './levelManager'
import type { Level } from './objectives'

function level(id: string, category: 'basics' | 'challenges'): Level {
  return {
    id,
    title: id,
    description: '',
    category,
    initialState: { releases: {}, availableCharts: {} },
    objectives: [],
    hints: [],
  }
}

describe('getUnlockedLevels', () => {
  it('always unlocks basics levels, regardless of progress', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('basics-b', 'basics'))

    expect(getUnlockedLevels({})).toEqual(expect.arrayContaining(['basics-a', 'basics-b']))
  })

  it('keeps challenges locked while any basics level is incomplete', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('basics-b', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))

    const noneComplete = getUnlockedLevels({})
    expect(noneComplete).not.toContain('challenges-a')

    const partiallyComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(partiallyComplete).not.toContain('challenges-a')
  })

  it('unlocks challenges once every basics level is completed', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('basics-b', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))

    const allComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-b': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(allComplete).toContain('challenges-a')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `getUnlockedLevels` is not exported from `./levelManager` yet.

- [ ] **Step 3: Add `getUnlockedLevels` to `src/lib/game/levelManager.ts`**

Replace `src/lib/game/levelManager.ts` (full file, existing exports unchanged, one function added at the end):

```ts
import type { HelmState, ParsedCommand } from '../engine/releases'
import type { Level, LevelProgress, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: HelmState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'releaseStatus': {
      const release = state.releases[check.name]
      return release?.status === check.status
    }
    case 'releaseRevision': {
      const release = state.releases[check.name]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return current.number === check.revision
    }
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: HelmState,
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

export function getUnlockedLevels(progress: Record<string, LevelProgress>): string[] {
  const allLevels = getAllLevels()
  const basics = allLevels.filter((l) => l.category === 'basics')
  const allBasicsComplete = basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)

  return allLevels
    .filter((l) => l.category === 'basics' || allBasicsComplete)
    .map((l) => l.id)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `getUnlockedLevels` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/game/levelManager.ts src/lib/game/levelManager.unlock.test.ts
git commit -m "feat: unlock challenges only once every basics level is completed"
```

---

## Task 7: 4 new "challenges" levels

**Files:**
- Create: `src/levels/challenges/challenges-01.json`, `challenges-02.json`, `challenges-03.json`, `challenges-04.json`
- Modify: `src/levels/index.ts` (register the 4 new levels, still through `assertValidLevel`)
- Modify: `src/levels/index.test.ts` (8 levels total, 4 new scripted solutions)

**Interfaces:**
- Consumes: `assertValidLevel` (Task 2), `registerLevel` (existing), `Level`/`ObjectiveCheck` vocabulary (Task 1 — unchanged shape).
- Produces: 4 more entries in the level registry once `registerAllLevels()` runs.

No new `ObjectiveCheck` variant and no new verb — every level below is built purely from `releaseStatus`, `releaseRevision`, and `commandRan`, combined into longer/compound scenarios (spec Decisión 1). `challenges-01`'s `releaseRevision` check verifies the **resulting revision number**, not which historical revision was targeted — the vocabulary has no `releaseChart`-style check, so a player who rolls back to a different-but-equally-deep revision would also pass; this is a documented, accepted limitation (spec Decisión 10), not a bug to fix here.

- [ ] **Step 1: Update the integration test first (RED — new ids and files don't exist yet)**

Replace `src/levels/index.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { HelmState, ParsedCommand } from '../lib/engine/releases'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['helm install web nginx'],
  'basics-02': ['helm upgrade web nginx'],
  'basics-03': ['helm rollback web 1'],
  'basics-04': ['helm uninstall web'],
  'challenges-01': ['helm rollback api 1'],
  'challenges-02': ['helm uninstall cache', 'helm install cache redis'],
  'challenges-03': ['helm upgrade web nginx', 'helm uninstall legacy'],
  'challenges-04': [
    'helm install billing python-app',
    'helm upgrade billing python-app',
    'helm rollback billing 1',
    'helm history billing',
  ],
}

describe('level content', () => {
  it('registers exactly 8 levels', () => {
    expect(getAllLevels().length).toBe(8)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: HelmState = level.initialState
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

  it('has exactly 4 basics levels and 4 challenges levels', () => {
    const basics = getAllLevels().filter((l) => l.category === 'basics')
    const challenges = getAllLevels().filter((l) => l.category === 'challenges')
    expect(basics.length).toBe(4)
    expect(challenges.length).toBe(4)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — only 4 levels registered, `challenges-01..04` have no scripted solution / don't exist.

- [ ] **Step 3: Create `src/levels/challenges/challenges-01.json`** — rollback profundo

```json
{
  "id": "challenges-01",
  "title": "Rollback profundo",
  "description": "El release 'api' pasó por dos actualizaciones y la última introdujo un bug grave. Volvé a la configuración original (revisión 1), no a la anterior.",
  "category": "challenges",
  "initialState": {
    "releases": {
      "api": {
        "name": "api",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "superseded" },
          { "number": 2, "chart": "nginx-1.1.0", "values": { "version": "1.1.0" }, "status": "superseded" },
          { "number": 3, "chart": "nginx-1.2.0", "values": { "version": "1.2.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0", "1.1.0", "1.2.0"] }
  },
  "objectives": [
    { "description": "Se ejecutó un rollback sobre 'api'", "check": { "type": "commandRan", "verb": "rollback", "name": "api" } },
    { "description": "'api' queda en la revisión 4 (nueva revisión que copia la config de la revisión 1)", "check": { "type": "releaseRevision", "name": "api", "revision": 4 } }
  ],
  "hints": ["Mirá el historial con helm history api", "Probá helm rollback api 1"],
  "maxCommands": 2
}
```

- [ ] **Step 4: Create `src/levels/challenges/challenges-02.json`** — baja y alta (uninstall-then-reinstall)

```json
{
  "id": "challenges-02",
  "title": "Baja y alta",
  "description": "El release 'cache' ya no se usa: desinstalalo. Poco después, otro equipo lo vuelve a necesitar: instalalo de nuevo desde cero.",
  "category": "challenges",
  "initialState": {
    "releases": {
      "cache": {
        "name": "cache",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "redis-6.0.0", "values": { "version": "6.0.0" }, "status": "superseded" },
          { "number": 2, "chart": "redis-6.2.0", "values": { "version": "6.2.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "redis": ["6.2.0", "7.0.0"] }
  },
  "objectives": [
    { "description": "'cache' fue desinstalado en algún momento", "check": { "type": "commandRan", "verb": "uninstall", "name": "cache" } },
    { "description": "'cache' vuelve a estar deployed", "check": { "type": "releaseStatus", "name": "cache", "status": "deployed" } },
    { "description": "La reinstalación arranca limpia en la revisión 1", "check": { "type": "releaseRevision", "name": "cache", "revision": 1 } }
  ],
  "hints": ["helm uninstall cache", "helm install cache redis"],
  "maxCommands": 3
}
```

- [ ] **Step 5: Create `src/levels/challenges/challenges-03.json`** — doble frente (two releases at once)

```json
{
  "id": "challenges-03",
  "title": "Doble frente",
  "description": "Tenés dos releases activos al mismo tiempo. 'web' necesita actualizarse a la nueva versión de nginx. 'legacy' quedó obsoleto: hay que desinstalarlo.",
  "category": "challenges",
  "initialState": {
    "releases": {
      "web": {
        "name": "web",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "nginx-1.0.0", "values": { "version": "1.0.0" }, "status": "deployed" }
        ]
      },
      "legacy": {
        "name": "legacy",
        "status": "deployed",
        "revisions": [
          { "number": 1, "chart": "redis-6.0.0", "values": { "version": "6.0.0" }, "status": "deployed" }
        ]
      }
    },
    "availableCharts": { "nginx": ["1.0.0", "1.2.0"], "redis": ["6.0.0"] }
  },
  "objectives": [
    { "description": "'web' queda en la revisión 2 con la nueva versión de nginx", "check": { "type": "releaseRevision", "name": "web", "revision": 2 } },
    { "description": "'legacy' queda desinstalado", "check": { "type": "releaseStatus", "name": "legacy", "status": "uninstalled" } }
  ],
  "hints": ["helm upgrade web nginx", "helm uninstall legacy"],
  "maxCommands": 3
}
```

- [ ] **Step 6: Create `src/levels/challenges/challenges-04.json`** — simulacro completo (capstone)

```json
{
  "id": "challenges-04",
  "title": "Simulacro completo",
  "description": "Practicá el ciclo de vida completo de un release: instalá 'billing' desde cero, dispará una actualización, hacé un rollback cuando aparece un bug, y confirmá todo revisando el historial.",
  "category": "challenges",
  "initialState": {
    "releases": {},
    "availableCharts": { "python-app": ["1.0.0", "1.1.0"] }
  },
  "objectives": [
    { "description": "'billing' fue instalado", "check": { "type": "commandRan", "verb": "install", "name": "billing" } },
    { "description": "'billing' fue actualizado", "check": { "type": "commandRan", "verb": "upgrade", "name": "billing" } },
    { "description": "Se aplicó un rollback sobre 'billing'", "check": { "type": "commandRan", "verb": "rollback", "name": "billing" } },
    { "description": "Revisaste el historial de 'billing'", "check": { "type": "commandRan", "verb": "history", "name": "billing" } },
    { "description": "'billing' queda deployed en la revisión 3", "check": { "type": "releaseRevision", "name": "billing", "revision": 3 } }
  ],
  "hints": [
    "helm install billing python-app",
    "helm upgrade billing python-app",
    "helm rollback billing 1",
    "helm history billing"
  ],
  "maxCommands": 5
}
```

- [ ] **Step 7: Register the 4 new levels in `src/levels/index.ts`**

Replace `src/levels/index.ts`:

```ts
import { registerLevel } from '../lib/game/levelManager'
import { assertValidLevel } from '../lib/game/levelValidation'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'
import challenges01 from './challenges/challenges-01.json'
import challenges02 from './challenges/challenges-02.json'
import challenges03 from './challenges/challenges-03.json'
import challenges04 from './challenges/challenges-04.json'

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

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    assertValidLevel(raw)
    registerLevel(raw)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — 8 levels registered, one passing solved-test per level id, plus every earlier test still green.

- [ ] **Step 9: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/levels
git commit -m "feat: add 4 challenges levels (deep rollback, reinstall, dual release, full lifecycle)"
```

---

## Task 8: Wire scoring, stats, and hints into `stores/game.ts`

**Files:**
- Modify: `src/lib/stores/game.ts` (add `commandCount`, `hintsUsed`, `hintsRevealed`, `completed`; add `revealHint()`, `completeLevel()`; call `recordCommandRun()`; add `'onboarding'` to `GameScreen` in preparation for Task 11)
- Modify: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `calculateScore` (Task 4), `updateLevelProgress`/`recordCommandRun`/`saveToFile` (Task 5).
- Produces: `revealHint(): string | null`, `completeLevel(): { stars: number } | null` — consumed by Task 10 (`Game.svelte`). `GameScreen` gains `'onboarding'` — consumed by Task 11.

`commandCount` increments on every successfully-**parsed** command, whether the engine accepts or rejects it (mistakes count against the star budget, matching `oh-my-kube`'s convention) — only actually-successful commands (`!result.error`) get pushed to `ranCommands` and trigger `recordCommandRun`.

- [ ] **Step 1: Update the test file first (RED — new fields/functions don't exist yet)**

Replace `src/lib/stores/game.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, revealHint, completeLevel, setScreen } from './game'
import { helmState } from './helm'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

const STORAGE_KEY = 'oh-my-helm-save'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      releases: {},
      availableCharts: { nginx: ['1.0.0'] },
    },
    objectives: [{ description: 'succeed', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } }],
    hints: ['helm install web nginx'],
    maxCommands: 1,
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.removeItem(STORAGE_KEY)
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { installsRun: 0, upgradesRun: 0, rollbacksRun: 0, uninstallsRun: 0 },
    hasSeenOnboarding: false,
  })
})

describe('startLevel', () => {
  it('resets helm state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('helm install web nginx')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        releases: {
          cache: {
            name: 'cache',
            status: 'deployed',
            revisions: [{ number: 1, chart: 'redis-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
          },
        },
        availableCharts: { redis: ['1.0.0'] },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(helmState).releases['cache'].status).toBe('deployed')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('helm install web nginx')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('helm uninstall nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('helm list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('list')
  })

  it('increments commandCount on every attempt, successful or not', () => {
    executeCommand('helm uninstall nope')
    executeCommand('helm list')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('records the verb stat in the player store on a successful command', () => {
    executeCommand('helm install web nginx')

    expect(get(playerSave).stats.installsRun).toBe(1)
  })

  it('does not record a verb stat when the command errors', () => {
    executeCommand('helm upgrade web nginx')

    expect(get(playerSave).stats.upgradesRun).toBe(0)
  })

  it('handles the clear builtin without touching helm state', () => {
    const before = get(helmState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(helmState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    startLevel(testLevel({ hints: ['pista 1', 'pista 2'] }))
  })

  it('reveals hints in order and tracks hintsUsed', () => {
    expect(revealHint()).toBe('pista 1')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(revealHint()).toBe('pista 2')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    revealHint()
    revealHint()
    expect(revealHint()).toBeNull()
  })

  it('returns null when there is no current level', () => {
    gameState.update((g) => ({ ...g, currentLevel: null }))
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    startLevel(testLevel({ maxCommands: 1 }))
  })

  it('returns null when the level is not yet complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('awards 3 stars with no hints and commands within maxCommands, and persists progress', () => {
    executeCommand('helm install web nginx')

    const result = completeLevel()

    expect(result).toEqual({ stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('awards fewer stars when a hint was used first', () => {
    revealHint()
    executeCommand('helm install web nginx')

    const result = completeLevel()

    expect(result).toEqual({ stars: 1 })
  })

  it('persists the result to localStorage', () => {
    executeCommand('helm install web nginx')
    completeLevel()

    const saved = localStorage.getItem(STORAGE_KEY)
    expect(saved).not.toBeNull()
    expect(JSON.parse(saved as string).levels['test-level'].stars).toBe(3)
  })
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })

  it('accepts the onboarding screen', () => {
    setScreen('onboarding')
    expect(get(gameState).screen).toBe('onboarding')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: FAIL — `commandCount`, `hintsUsed`, `revealHint`, `completeLevel` don't exist yet on `./game`.

- [ ] **Step 3: Replace `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/releases'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { helmState, resetHelmState } from './helm'
import { updateLevelProgress, recordCommandRun, saveToFile } from './player'

export type GameScreen = 'select' | 'game' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  commandCount: number
  hintsUsed: number
  hintsRevealed: number
  completed: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  commandCount: 0,
  hintsUsed: 0,
  hintsRevealed: 0,
  completed: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetHelmState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(helmState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(helmState)
  const result = applyCommand(state, cmd)
  helmState.set(result.state)

  if (!result.error) {
    recordCommandRun(cmd.verb)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return {
      ...g,
      ranCommands,
      objectiveResults,
      commandCount: g.commandCount + 1,
      completed: objectiveResults.length > 0 && objectiveResults.every(Boolean),
    }
  })

  return result
}

export function revealHint(): string | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.hintsRevealed >= $g.currentLevel.hints.length) return null

  const hint = $g.currentLevel.hints[$g.hintsRevealed]
  gameState.update((g) => ({
    ...g,
    hintsRevealed: g.hintsRevealed + 1,
    hintsUsed: g.hintsUsed + 1,
  }))

  return hint
}

export function completeLevel(): { stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || !$g.completed) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  saveToFile()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — all `game` store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/lib/stores/game.ts src/lib/stores/game.test.ts
git commit -m "feat: wire scoring, verb stats, and hint reveal into the game store"
```

---

## Task 9: `LevelSelect.svelte` — lock icon + achievements panel

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- Consumes: `getUnlockedLevels` (Task 6), `playerSave` (Task 5), `getAllAchievements`/`checkAchievements` (Task 3).

No dedicated test file — leaf UI screen, same convention as every other screen in this project and its siblings. Verified via `pnpm check` and the manual smoke check in Task 12. The achievements panel is a small `<details>` block (same pattern already used for hints in `Game.svelte`), not a new screen/route — kept intentionally small per spec Decisión 11, to stay out of Wave 2's (visual dashboard) territory.

- [ ] **Step 1: Replace `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels, getUnlockedLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  const unlocked = $derived(getUnlockedLevels($playerSave.levels))
  const earned = $derived(checkAchievements($playerSave.levels, $playerSave.stats, levels.length))

  function selectLevel(levelId: string, isUnlocked: boolean) {
    if (!isUnlocked) return
    const level = levels.find((l) => l.id === levelId)
    if (level) startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-helm</h1>
  <p>Elegí un nivel para empezar</p>

  <ul>
    {#each levels as level (level.id)}
      {@const isUnlocked = unlocked.includes(level.id)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button
          class:locked={!isUnlocked}
          disabled={!isUnlocked}
          onclick={() => selectLevel(level.id, isUnlocked)}
        >
          <span class="title">
            {level.title}
            {#if progress?.stars}<span class="stars">{'★'.repeat(progress.stars)}</span>{/if}
          </span>
          <span class="desc">{level.description}</span>
          {#if !isUnlocked}
            <span class="lock">🔒 Completá todos los niveles básicos para desbloquear</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>

  <details class="achievements">
    <summary>🏆 Logros ({earned.length}/{allAchievements.length})</summary>
    <ul class="achievements-list">
      {#each allAchievements as achievement}
        {@const isEarned = earned.includes(achievement.id)}
        <li class:earned={isEarned}>
          <span class="icon">{isEarned ? '🏆' : '🔒'}</span>
          <span class="info">
            <span class="name">{achievement.title}</span>
            <span class="desc">{achievement.description}</span>
          </span>
        </li>
      {/each}
    </ul>
  </details>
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

  p { color: var(--text-muted); margin-bottom: 24px; }

  ul {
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

  button.locked { opacity: 0.5; cursor: not-allowed; }

  .title { font-weight: bold; display: flex; align-items: center; gap: 8px; }

  .stars { color: var(--yellow); font-size: 13px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .lock { font-size: 12px; color: var(--text-muted); }

  .achievements {
    width: 100%;
    max-width: 480px;
    margin-top: 24px;
    color: var(--text-muted);
  }

  .achievements summary {
    cursor: pointer;
    padding: 8px 0;
    font-weight: bold;
    color: var(--text);
  }

  .achievements-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
  }

  .achievements-list li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px;
    background: var(--bg-surface);
    border-radius: 6px;
    opacity: 0.5;
  }

  .achievements-list li.earned { opacity: 1; }

  .info { display: flex; flex-direction: column; }

  .name { font-weight: bold; color: var(--text); font-size: 13px; }

  .info .desc { font-size: 12px; }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Run the full test suite (no regressions expected — this task adds no `.test.ts`)**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — same tests as Task 8.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/screens/LevelSelect.svelte
git commit -m "feat: lock challenges levels in the level select screen, add achievements panel"
```

---

## Task 10: `Game.svelte` — hint reveal, star result, command counter

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `revealHint`, `completeLevel` (Task 8).

No dedicated test file (leaf UI screen, same convention as Task 9). Replaces the old "dump every hint in a static `<details>`" block with a reveal-one-at-a-time button so `hintsUsed` tracks real player behavior. No `setInterval`/`setTimeout` anywhere — the star result appears via a Svelte `$effect` reacting to `isLevelComplete`, not a timer.

- [ ] **Step 1: Replace `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let result: { stars: number } | null = $state(null)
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
      <div class="result">
        <p class="complete">¡Nivel completo!</p>
        <p class="stars">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</p>
      </div>
    {/if}

    <div class="hints">
      {#each revealedHints as hint}
        <p class="hint">💡 {hint}</p>
      {/each}
      {#if $gameState.currentLevel && $gameState.hintsRevealed < $gameState.currentLevel.hints.length}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel.hints.length})
        </button>
      {/if}
    </div>

    <p class="commands">
      Comandos: {$gameState.commandCount}{$gameState.currentLevel?.maxCommands ? ' / ' + $gameState.currentLevel.maxCommands : ''}
    </p>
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

  .result {
    margin-top: 16px;
    padding: 12px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    text-align: center;
  }

  .complete { color: var(--green); font-weight: bold; margin: 0 0 4px; }

  .stars { color: var(--yellow); font-size: 22px; letter-spacing: 4px; margin: 0; }

  .hints { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }

  .hint {
    color: var(--yellow);
    font-size: 13px;
    padding: 6px 8px;
    background: var(--bg-surface);
    border-left: 2px solid var(--yellow);
    border-radius: 0 4px 4px 0;
    margin: 0;
  }

  .hint-btn {
    align-self: flex-start;
    background: none;
    border: 1px solid var(--border);
    color: var(--text);
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover { background: var(--bg-overlay); }

  .commands {
    margin-top: 16px;
    color: var(--text-muted);
    font-size: 12px;
    font-family: monospace;
  }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — same tests as Task 8 (this task adds no `.test.ts`).

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/screens/Game.svelte
git commit -m "feat: reveal hints one at a time and show the star result on completion"
```

---

## Task 11: Onboarding overlay (shown once via `hasSeenOnboarding`)

**Files:**
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+layout.svelte` (load save + redirect to onboarding on first run)
- Modify: `src/routes/+page.svelte` (render the `onboarding` screen)

**Interfaces:**
- Consumes: `setScreen` (Task 8), `loadFromFile`/`playerSave`/`setHasSeenOnboarding` (Task 5).

No dedicated test file (leaf UI screen, same convention as Tasks 9-10). 3 static screens, no timers, no auto-advance — purely click-driven, same shape as `oh-my-kube`'s onboarding but with Helm-specific content (what a chart/release/revision is, and the 4-verb grammar) instead of Kubernetes content.

- [ ] **Step 1: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es Helm?',
      body: 'Helm es el gestor de paquetes de Kubernetes. Un "chart" es una plantilla empaquetada de una aplicación (por ejemplo, nginx o redis) lista para instalar. En vez de escribir manifiestos a mano, le pedís a Helm que instale un chart y él arma todo por vos.',
      icon: '⎈',
    },
    {
      title: 'Releases y revisiones',
      body: 'Cada vez que instalás un chart, creás un "release": una instancia con nombre propio de ese chart corriendo en tu cluster. Cada cambio que le hacés (actualizar, volver atrás) genera una "revisión" nueva — Helm nunca borra el historial, siempre agrega una revisión más arriba.',
      icon: '📦',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Vas a escribir comandos "helm" en la terminal de abajo para instalar, actualizar, revertir y desinstalar releases. Cada nivel tiene objetivos concretos — cumplilos todos para pasar al siguiente.',
      icon: '⌨️',
      tips: [
        'helm install <release> <chart> — instala un chart nuevo',
        'helm upgrade <release> <chart> — actualiza un release existente',
        'helm rollback <release> <revisión> — volvé a una revisión anterior',
        'helm uninstall <release> — desinstalá un release',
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

- [ ] **Step 2: Replace `src/routes/+layout.svelte`**

```svelte
<script lang="ts">
  import '../app.css'
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { registerAllLevels } from '../levels'
  import { loadFromFile, playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  let { children }: { children: Snippet } = $props()

  onMount(() => {
    loadFromFile()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })
</script>

{@render children()}
```

- [ ] **Step 3: Replace `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { gameState } from '../lib/stores/game'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
  import Onboarding from '../screens/Onboarding.svelte'
</script>

{#if $gameState.screen === 'game'}
  <Game />
{:else if $gameState.screen === 'onboarding'}
  <Onboarding />
{:else}
  <LevelSelect />
{/if}
```

- [ ] **Step 4: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 5: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: PASS — same tests as Task 8 (this task adds no `.test.ts`).

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add src/screens/Onboarding.svelte src/routes/+layout.svelte src/routes/+page.svelte
git commit -m "feat: add one-time onboarding overlay, wire it into the root layout"
```

---

## Task 12: Final verification and docs

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm test
```

Expected: all suites pass — parser, simulator (untouched engine tests from the MVP), `levelValidation`, `achievements`, `scoring`, `player`, `levelManager` (+ `levelManager.unlock`), `levels/index` (8 levels), `stores/game`, `stores/helm`.

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-helm/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-helm" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Update `README.md`**

Replace `README.md`:

```markdown
# oh-my-helm

Quinto juego del ecosistema oh-my-devops — aprendé Helm / empaquetado jugando, con un CLI simulado tipo `helm`.

## Estado actual

**MVP + Wave 1 (progresión y enganche):**

- Motor de comandos: `helm install`, `upgrade`, `rollback`, `uninstall`, `list`, `history` — sin cambios desde el MVP.
- Ejecución 100% síncrona y determinística.
- 8 niveles: 4 básicos (primera instalación, upgrade, rollback, uninstall) + 4 challenges (rollback profundo, baja y alta, doble frente, simulacro completo).
- Los niveles `challenges` quedan bloqueados hasta completar los 4 `basics`.
- Puntaje en estrellas (1-3) según pistas usadas y comandos ejecutados vs. el presupuesto del nivel.
- 6 logros (`first-install`, `first-upgrade`, `first-rollback`, `first-uninstall`, `helm-master`, `perfectionist`), visibles en un panel colapsable en la pantalla de niveles.
- Progreso guardado en `localStorage` (sin Tauri — este juego no lo usa).
- Overlay de onboarding mostrado una sola vez, explicando qué es Helm, qué es un release/revisión, y cómo jugar.
- Guard de validación runtime para el contenido de niveles (`levelValidation.ts`) — falla fuerte con el id del nivel y el campo inválido ante un JSON malformado, en vez de castearlo en silencio.
- Solo terminal (xterm.js) — sin dashboard visual, sin gestión de repositorios, sin editor de values todavía (quedan para oleadas futuras del plan de "hacer de cada juego un producto robusto").

Ver `docs/superpowers/specs/2026-07-16-oh-my-helm-mvp-design.md` (MVP) y `docs/superpowers/specs/2026-07-16-oh-my-helm-wave1-progression-design.md` (Wave 1) para el diseño completo y qué queda fuera de cada iteración.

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
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git add README.md
git commit -m "docs: update README for oh-my-helm Wave 1 (progresión y enganche)"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-helm
git log --oneline
git status
```

Expected: 25 commits total (11 from the MVP + this spec + this plan + Tasks 1-12's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Visual dashboard of release state — Wave 2.
- Live `values` editor, `repo add`, template rendering (`helm template`) — Wave 4 / already out of scope since the MVP.
- Real-time clock / time-based scoring component.
- Live configuration toggles (theme, locale, learning mode) — Wave 3.
- A per-level `unlocks: string[]` graph like `oh-my-kube`'s — the category-based gate (all challenges locked until all basics complete) is deliberately simpler for a 2-category game.
- New `ObjectiveCheck` variants or new `HelmVerb`s.
- Updating `gameUrl`/`gameStatus` for the `helm` node, or `Roadmap.md`, in the `oh-my-devops` hub — only this repo's own `README.md` is updated.

