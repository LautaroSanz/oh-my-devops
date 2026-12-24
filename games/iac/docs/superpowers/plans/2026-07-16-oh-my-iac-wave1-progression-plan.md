# oh-my-iac Wave 1 (Progresión y Enganche) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 1-11 modify a shared, overlapping set of files sequentially and MUST run in order, never in parallel.** Task 12 (verification) must run last.

**Goal:** Add progression and engagement to `oh-my-iac`: a 5-achievement system, `localStorage` save/load, 1-3 star scoring, 4 new harder `challenges-*` levels, a category-level unlock rule (`challenges` locked until all `basics` are complete), a 4-screen onboarding overlay shown once, and a hand-written runtime validation guard that replaces the unsafe `as unknown as Level` cast in `src/levels/index.ts`.

**Architecture:** No new engine verbs, no new `ObjectiveCheck` types, no new dependencies except `jsdom` (test-only, needed once `localStorage` is exercised in tests). Everything stays synchronous and deterministic — no timers, no `Math.random`, no Tauri.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-iac-wave1-progression-design.md`

## Global Constraints

- No new runtime dependencies. `jsdom` is added as a **devDependency only**, to give tests a `localStorage` global (this game has no DOM interaction otherwise).
- `Level` gains exactly one new field: `maxCommands?: number`. No `category`, `difficulty`, or `timeLimit` fields — category is inferred from the `id` prefix (`basics-`/`challenges-`), and this game's scoring has no time or difficulty bonus.
- `LevelProgress` has no `bestTime` field — this engine has no timers.
- The runtime validation guard (`levelValidation.ts`) is entirely hand-written — no schema library.
- `IacState` updates and all store updates stay immutable (spread copies, never in-place mutation).
- Every step that changes code shows the complete file content — no partial diffs, no "similar to Task N".

---

## Task 1: `Level`/`LevelProgress` types + runtime level-validation guard

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Create: `src/lib/game/levelValidation.ts`
- Test: `src/lib/game/levelValidation.test.ts`

**Interfaces:**
- Produces: `Level.maxCommands?: number`, `LevelProgress` type; `validateLevel(data: unknown): string[]`, `isValidLevel(data: unknown): data is Level`, `assertValidLevel(data: unknown, sourceLabel?: string): Level` — consumed by Task 6 (wiring into `src/levels/index.ts`) and Task 2 (scoring, via `Level.maxCommands`).

- [ ] **Step 1: Modify `src/lib/game/objectives.ts`**

```ts
import type { IacState, IacVerb, ResourceStatus } from '../engine/resources'

export type ObjectiveCheck =
  | { type: 'resourceStatus'; name: string; status: ResourceStatus }
  | { type: 'allSynced' }
  | { type: 'resourceNotExists'; name: string }
  | { type: 'commandRan'; verb: IacVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: IacState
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

- [ ] **Step 2: Write the failing tests for the validation guard**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { isValidLevel, validateLevel, assertValidLevel } from './levelValidation'

function validLevel(): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primera infraestructura',
    description: 'Todavía no creaste nada.',
    initialState: {
      resources: {
        'instance.web': {
          type: 'instance',
          name: 'web',
          attributes: {},
          status: 'planned',
          desiredAttributes: { size: 'small' },
        },
      },
    },
    objectives: [{ description: 'Aplicá la configuración declarada', check: { type: 'allSynced' } }],
    hints: ['iac plan', 'iac apply'],
    maxCommands: 2,
  }
}

describe('validateLevel', () => {
  it('returns no errors for a well-formed level', () => {
    expect(validateLevel(validLevel())).toEqual([])
  })

  it('flags a non-object level', () => {
    expect(validateLevel('nope')).toEqual(['level must be an object'])
  })

  it('flags a missing id', () => {
    const level = validLevel()
    delete level.id
    expect(validateLevel(level)).toContain('id must be a non-empty string')
  })

  it('flags an empty title', () => {
    const level = { ...validLevel(), title: '' }
    expect(validateLevel(level)).toContain('title must be a non-empty string')
  })

  it('flags a non-string description', () => {
    const level = { ...validLevel(), description: 42 }
    expect(validateLevel(level)).toContain('description must be a string')
  })

  it('flags a non-object initialState', () => {
    const level = { ...validLevel(), initialState: 'nope' }
    expect(validateLevel(level)).toContain('initialState must be an object')
  })

  it('flags initialState without a resources map', () => {
    const level = { ...validLevel(), initialState: {} }
    expect(validateLevel(level)).toContain('initialState.resources must be an object')
  })

  it('flags a resource missing required fields', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    delete state.resources['instance.web'].type
    expect(validateLevel(level).some((e) => e.includes('resources.instance.web.type'))).toBe(true)
  })

  it('flags a resource with non-string attributes', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].attributes = { size: 42 }
    expect(validateLevel(level).some((e) => e.includes('resources.instance.web.attributes'))).toBe(true)
  })

  it('flags a resource with an invalid status', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].status = 'not-a-status'
    expect(validateLevel(level).some((e) => e.includes('resources.instance.web.status'))).toBe(true)
  })

  it('flags a resource key that does not match type.name', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['wrong.key'] = state.resources['instance.web']
    delete state.resources['instance.web']
    expect(validateLevel(level).some((e) => e.includes('does not match type.name'))).toBe(true)
  })

  it('flags objectives that is not an array', () => {
    const level = { ...validLevel(), objectives: 'nope' }
    expect(validateLevel(level)).toContain('objectives must be an array')
  })

  it('flags an objective missing a description', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    delete objectives[0].description
    expect(validateLevel(level).some((e) => e.includes('objectives[0].description'))).toBe(true)
  })

  it('flags an objective check with an invalid type', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'notAThing' }
    expect(validateLevel(level).some((e) => e.includes('objectives[0].check.type'))).toBe(true)
  })

  it('flags a resourceStatus check missing name and status', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'resourceStatus' }
    const errors = validateLevel(level)
    expect(errors.some((e) => e.includes('check.name'))).toBe(true)
    expect(errors.some((e) => e.includes('check.status'))).toBe(true)
  })

  it('accepts a resourceNotExists check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'resourceNotExists', name: 'instance.web' }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a commandRan check with an invalid verb', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'refresh' }
    expect(validateLevel(level).some((e) => e.includes('check.verb'))).toBe(true)
  })

  it('accepts a commandRan check with an optional name', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'import', name: 'database.legacy' }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags hints that is not an array of strings', () => {
    const level = { ...validLevel(), hints: ['ok', 123] }
    expect(validateLevel(level)).toContain('hints must be an array of strings')
  })

  it('flags a non-positive maxCommands', () => {
    const level = { ...validLevel(), maxCommands: 0 }
    expect(validateLevel(level)).toContain('maxCommands must be a positive number when present')
  })

  it('accepts a level without maxCommands', () => {
    const level = validLevel()
    delete level.maxCommands
    expect(validateLevel(level)).toEqual([])
  })
})

describe('isValidLevel', () => {
  it('returns true for a well-formed level', () => {
    expect(isValidLevel(validLevel())).toBe(true)
  })

  it('returns false for a malformed level', () => {
    expect(isValidLevel({ id: 'broken' })).toBe(false)
  })
})

describe('assertValidLevel', () => {
  it('returns the level unchanged when valid', () => {
    const level = validLevel()
    expect(assertValidLevel(level)).toEqual(level)
  })

  it('throws an error naming the given label and the invalid field', () => {
    const level = { ...validLevel(), title: '' }
    expect(() => assertValidLevel(level, 'basics-01')).toThrow(/basics-01/)
    expect(() => assertValidLevel(level, 'basics-01')).toThrow(/title/)
  })

  it('falls back to the level\'s own id in the error message when no label is given', () => {
    const level = { ...validLevel(), title: '' }
    expect(() => assertValidLevel(level)).toThrow(/basics-01/)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./levelValidation` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level, ObjectiveCheck } from './objectives'

const VALID_STATUSES: ReadonlySet<string> = new Set(['planned', 'applied', 'drifted', 'unmanaged'])
const VALID_VERBS: ReadonlySet<string> = new Set(['plan', 'apply', 'destroy', 'state', 'show', 'import'])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'resourceStatus',
  'allSynced',
  'resourceNotExists',
  'commandRan',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((v) => typeof v === 'string')
}

function validateResourceState(value: unknown, key: string, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`resources.${key} must be an object`)
    return
  }

  const type = value.type
  const name = value.name

  if (typeof type !== 'string' || type === '') errors.push(`resources.${key}.type must be a non-empty string`)
  if (typeof name !== 'string' || name === '') errors.push(`resources.${key}.name must be a non-empty string`)
  if (!isStringRecord(value.attributes)) {
    errors.push(`resources.${key}.attributes must be a Record<string, string>`)
  }
  if (!isStringRecord(value.desiredAttributes)) {
    errors.push(`resources.${key}.desiredAttributes must be a Record<string, string>`)
  }
  if (typeof value.status !== 'string' || !VALID_STATUSES.has(value.status)) {
    errors.push(`resources.${key}.status must be one of: ${[...VALID_STATUSES].join(', ')}`)
  }
  if (typeof type === 'string' && typeof name === 'string') {
    const expectedKey = `${type}.${name}`
    if (expectedKey !== key) errors.push(`resources.${key} key does not match type.name ("${expectedKey}")`)
  }
}

function validateInitialState(value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push('initialState must be an object')
    return
  }

  const resources = value.resources
  if (!isRecord(resources)) {
    errors.push('initialState.resources must be an object')
    return
  }

  for (const [key, resource] of Object.entries(resources)) {
    validateResourceState(resource, key, errors)
  }
}

function validateObjectiveCheck(value: unknown, index: number, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`objectives[${index}].check must be an object`)
    return
  }

  const type = value.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    errors.push(`objectives[${index}].check.type must be one of: ${[...VALID_CHECK_TYPES].join(', ')}`)
    return
  }

  const checkType = type as ObjectiveCheck['type']

  if (checkType === 'resourceStatus') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
    if (typeof value.status !== 'string' || !VALID_STATUSES.has(value.status)) {
      errors.push(`objectives[${index}].check.status must be one of: ${[...VALID_STATUSES].join(', ')}`)
    }
  } else if (checkType === 'resourceNotExists') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
  } else if (checkType === 'commandRan') {
    if (typeof value.verb !== 'string' || !VALID_VERBS.has(value.verb)) {
      errors.push(`objectives[${index}].check.verb must be one of: ${[...VALID_VERBS].join(', ')}`)
    }
    if (value.name !== undefined && typeof value.name !== 'string') {
      errors.push(`objectives[${index}].check.name must be a string when present`)
    }
  }
}

function validateObjectives(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push('objectives must be an array')
    return
  }

  value.forEach((obj, index) => {
    if (!isRecord(obj)) {
      errors.push(`objectives[${index}] must be an object`)
      return
    }
    if (typeof obj.description !== 'string' || obj.description === '') {
      errors.push(`objectives[${index}].description must be a non-empty string`)
    }
    validateObjectiveCheck(obj.check, index, errors)
  })
}

export function validateLevel(data: unknown): string[] {
  const errors: string[] = []

  if (!isRecord(data)) {
    return ['level must be an object']
  }

  if (typeof data.id !== 'string' || data.id === '') errors.push('id must be a non-empty string')
  if (typeof data.title !== 'string' || data.title === '') errors.push('title must be a non-empty string')
  if (typeof data.description !== 'string') errors.push('description must be a string')

  validateInitialState(data.initialState, errors)
  validateObjectives(data.objectives, errors)

  const hints = data.hints
  if (!Array.isArray(hints) || !hints.every((h) => typeof h === 'string')) {
    errors.push('hints must be an array of strings')
  }

  const maxCommands = data.maxCommands
  if (maxCommands !== undefined && (typeof maxCommands !== 'number' || maxCommands <= 0)) {
    errors.push('maxCommands must be a positive number when present')
  }

  return errors
}

export function isValidLevel(data: unknown): data is Level {
  return validateLevel(data).length === 0
}

export function assertValidLevel(data: unknown, sourceLabel?: string): Level {
  const errors = validateLevel(data)
  if (errors.length > 0) {
    const label = sourceLabel ?? (isRecord(data) && typeof data.id === 'string' ? data.id : 'unknown')
    const message = `Invalid level "${label}": ${errors.join('; ')}`
    console.error(message)
    throw new Error(message)
  }
  return data as Level
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `levelValidation` tests green, plus every earlier test (parser, simulator, levelManager, level content) still passing.

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/game/objectives.ts src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add maxCommands/LevelProgress types and a runtime level-validation guard"
```

---

## Task 2: `scoring.ts`

**Files:**
- Create: `src/lib/game/scoring.ts`
- Test: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1, for `maxCommands`).
- Produces: `calculateScore(level: Level, hintsUsed: number, commandCount: number): { score: number; stars: number }` — consumed by Task 8 (`stores/game.ts`).

- [ ] **Step 1: Write the failing tests for `scoring.ts`**

Create `src/lib/game/scoring.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test',
    title: 'Test',
    description: '',
    initialState: { resources: {} },
    objectives: [],
    hints: ['h1', 'h2'],
    maxCommands: 3,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star when hints were used', () => {
    const { stars } = calculateScore(testLevel(), 1, 2)
    expect(stars).toBe(1)
  })

  it('gives 2 stars when no hints were used but over maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars when no hints were used and within maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 3)
    expect(stars).toBe(3)
  })

  it('caps at 2 stars when the level has no maxCommands, even with 0 hints and few commands', () => {
    const { stars } = calculateScore(testLevel({ maxCommands: undefined }), 0, 1)
    expect(stars).toBe(2)
  })

  it('never gives 3 stars if any hint was used, regardless of commandCount', () => {
    const { stars } = calculateScore(testLevel(), 1, 1)
    expect(stars).toBe(1)
  })

  it('scores 100 points per star', () => {
    expect(calculateScore(testLevel(), 1, 2).score).toBe(100)
    expect(calculateScore(testLevel(), 0, 10).score).toBe(200)
    expect(calculateScore(testLevel(), 0, 3).score).toBe(300)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./scoring` module does not exist yet.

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

  if (hintsUsed === 0) {
    stars = 2
  }

  if (hintsUsed === 0 && level.maxCommands !== undefined && commandCount <= level.maxCommands) {
    stars = 3
  }

  return { score: stars * BASE_SCORE, stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `scoring` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add star scoring based on hints used and command count"
```

---

## Task 3: `achievements.ts`

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Test: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1).
- Produces: `PlayerStats`, `Achievement` types; `checkAchievements(progress, stats, totalLevels?): string[]`, `getAllAchievements(): Achievement[]` — consumed by Task 4 (`stores/player.ts`) and Task 9 (`LevelSelect.svelte`).

- [ ] **Step 1: Write the failing tests for `achievements.ts`**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { resourcesApplied: 0, driftsFixed: 0, importsUsed: 0, destroysUsed: 0, ...overrides }
}

describe('checkAchievements', () => {
  it('awards "first-apply" once a resource has been applied', () => {
    expect(checkAchievements({}, stats({ resourcesApplied: 1 }))).toContain('first-apply')
  })

  it('does not award "first-apply" with zero resources applied', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-apply')
  })

  it('awards "first-drift-fixed" once a drift has been fixed', () => {
    expect(checkAchievements({}, stats({ driftsFixed: 1 }))).toContain('first-drift-fixed')
  })

  it('awards "first-import" once a resource has been imported', () => {
    expect(checkAchievements({}, stats({ importsUsed: 1 }))).toContain('first-import')
  })

  it('awards "infra-master" when every level is completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).toContain('infra-master')
  })

  it('does not award "infra-master" when some levels are incomplete', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: false, stars: 0, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).not.toContain('infra-master')
  })

  it('awards "perfectionist" when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 3, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 3, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).toContain('perfectionist')
  })

  it('does not award "perfectionist" when a level has fewer than 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 3, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).not.toContain('perfectionist')
  })

  it('returns an empty array when nothing has been unlocked', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })
})

describe('getAllAchievements', () => {
  it('returns exactly 5 achievements', () => {
    expect(getAllAchievements()).toHaveLength(5)
  })

  it('every achievement has id, title, description, and check function', () => {
    for (const a of getAllAchievements()) {
      expect(typeof a.id).toBe('string')
      expect(typeof a.title).toBe('string')
      expect(typeof a.description).toBe('string')
      expect(typeof a.check).toBe('function')
    }
  })

  it('achievement ids are unique', () => {
    const ids = getAllAchievements().map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  resourcesApplied: number
  driftsFixed: number
  importsUsed: number
  destroysUsed: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-apply',
    title: 'Primera aplicación',
    description: 'Aplicá tu primer recurso con iac apply.',
    check: (_, stats) => stats.resourcesApplied >= 1,
  },
  {
    id: 'first-drift-fixed',
    title: 'Cazador de drift',
    description: 'Corregí tu primer drift.',
    check: (_, stats) => stats.driftsFixed >= 1,
  },
  {
    id: 'first-import',
    title: 'Adopción exitosa',
    description: 'Importá tu primer recurso no gestionado.',
    check: (_, stats) => stats.importsUsed >= 1,
  },
  {
    id: 'infra-master',
    title: 'Maestro de la infraestructura',
    description: 'Completá todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: 'Conseguí 3 estrellas en todos los niveles.',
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `achievements` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/gamification/achievements.ts src/lib/gamification/achievements.test.ts
git commit -m "feat: add achievement definitions and checkAchievements"
```

---

## Task 4: `player.ts` store (save/load, stats, `localStorage`)

**Files:**
- Modify: `package.json`, `vitest.config.ts`
- Create: `src/lib/stores/player.ts`
- Test: `src/lib/stores/player.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1); `PlayerStats`, `checkAchievements` from `../gamification/achievements` (Task 3).
- Produces: `PlayerSave`, `playerSave` store, `updateLevelProgress`, `incrementResourcesApplied`, `incrementDriftsFixed`, `incrementImportsUsed`, `incrementDestroysUsed`, `refreshAchievements`, `setHasSeenOnboarding`, `resetPlayerSave`, `savePlayerSave`, `loadPlayerSave` — consumed by Task 8 (`stores/game.ts`), Task 9 (`LevelSelect.svelte`), Task 10 (`Onboarding.svelte` + routing).

This task needs `localStorage`, which the default Vitest `node` environment does not provide. `jsdom` is added as a devDependency (test-only), matching the sibling `oh-my-kube` project.

- [ ] **Step 1: Add `jsdom` to `package.json`**

```json
{
  "name": "oh-my-iac",
  "version": "0.1.0",
  "description": "Aprendé Infra as Code jugando — cuarto juego del ecosistema oh-my-devops",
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

- [ ] **Step 2: Set the Vitest environment to `jsdom`**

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

- [ ] **Step 3: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm install
```

- [ ] **Step 4: Run the existing suite to confirm the environment switch is a no-op regression-wise**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — every test from Tasks 1-3 still green under `jsdom`.

- [ ] **Step 5: Write the failing tests for `player.ts`**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementResourcesApplied,
  incrementDriftsFixed,
  incrementImportsUsed,
  incrementDestroysUsed,
  refreshAchievements,
  setHasSeenOnboarding,
  resetPlayerSave,
  savePlayerSave,
  loadPlayerSave,
} from './player'

beforeEach(() => {
  resetPlayerSave()
  localStorage.clear()
})

describe('player store defaults', () => {
  it('stats default to zero', () => {
    expect(get(playerSave).stats).toEqual({
      resourcesApplied: 0,
      driftsFixed: 0,
      importsUsed: 0,
      destroysUsed: 0,
    })
  })

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('levels and achievements default to empty', () => {
    expect(get(playerSave).levels).toEqual({})
    expect(get(playerSave).achievements).toEqual([])
  })
})

describe('updateLevelProgress', () => {
  it('stores a new level result and updates totalScore', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })

    expect(get(playerSave).levels['basics-01']).toEqual({
      completed: true,
      stars: 2,
      bestCommands: 3,
      hintsUsed: 1,
    })
    expect(get(playerSave).totalScore).toBe(200)
  })

  it('keeps the best stars seen across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })

    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('keeps the lowest bestCommands and hintsUsed seen so far', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })

    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(2)
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('never sets completed back to false once true', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })

    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })
})

describe('stat incrementers', () => {
  it('incrementResourcesApplied adds to resourcesApplied only', () => {
    incrementResourcesApplied(2)
    expect(get(playerSave).stats).toEqual({
      resourcesApplied: 2,
      driftsFixed: 0,
      importsUsed: 0,
      destroysUsed: 0,
    })
  })

  it('incrementDriftsFixed adds to driftsFixed only', () => {
    incrementDriftsFixed(3)
    expect(get(playerSave).stats.driftsFixed).toBe(3)
  })

  it('incrementImportsUsed adds one to importsUsed', () => {
    incrementImportsUsed()
    incrementImportsUsed()
    expect(get(playerSave).stats.importsUsed).toBe(2)
  })

  it('incrementDestroysUsed adds one to destroysUsed', () => {
    incrementDestroysUsed()
    expect(get(playerSave).stats.destroysUsed).toBe(1)
  })

  it('increment functions ignore non-positive counts', () => {
    incrementResourcesApplied(0)
    incrementDriftsFixed(-1)
    expect(get(playerSave).stats.resourcesApplied).toBe(0)
    expect(get(playerSave).stats.driftsFixed).toBe(0)
  })
})

describe('refreshAchievements', () => {
  it('populates achievements based on current levels and stats', () => {
    incrementResourcesApplied(1)
    refreshAchievements(8)

    expect(get(playerSave).achievements).toContain('first-apply')
  })
})

describe('setHasSeenOnboarding', () => {
  it('sets the flag and persists it immediately', () => {
    setHasSeenOnboarding(true)

    expect(get(playerSave).hasSeenOnboarding).toBe(true)
    expect(localStorage.getItem('oh-my-iac-save')).not.toBeNull()
  })
})

describe('savePlayerSave / loadPlayerSave', () => {
  it('round-trips the current state through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 1, hintsUsed: 0 })
    savePlayerSave()
    resetPlayerSave()

    loadPlayerSave()

    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('fills in defaults for fields missing from an older save', () => {
    localStorage.setItem('oh-my-iac-save', JSON.stringify({ levels: {}, stats: { resourcesApplied: 5 } }))

    loadPlayerSave()

    expect(get(playerSave).hasSeenOnboarding).toBe(false)
    expect(get(playerSave).achievements).toEqual([])
    expect(get(playerSave).stats.resourcesApplied).toBe(5)
    expect(get(playerSave).stats.destroysUsed).toBe(0)
  })

  it('keeps defaults when localStorage has no save', () => {
    loadPlayerSave()

    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { resourcesApplied: 0, driftsFixed: 0, importsUsed: 0, destroysUsed: 0 },
      hasSeenOnboarding: false,
    })
  })

  it('keeps defaults when localStorage has corrupted JSON', () => {
    localStorage.setItem('oh-my-iac-save', 'not json{')

    loadPlayerSave()

    expect(get(playerSave).levels).toEqual({})
  })
})
```

- [ ] **Step 6: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./player` module does not exist yet.

- [ ] **Step 7: Create `src/lib/stores/player.ts`**

```ts
import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'
import { checkAchievements } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-iac-save'

function freshSave(): PlayerSave {
  return {
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: {
      resourcesApplied: 0,
      driftsFixed: 0,
      importsUsed: 0,
      destroysUsed: 0,
    },
    hasSeenOnboarding: false,
  }
}

export const playerSave = writable<PlayerSave>(freshSave())

export function resetPlayerSave(): void {
  playerSave.set(freshSave())
}

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update((p) => {
    const existing = p.levels[levelId]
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

    const levels = { ...p.levels, [levelId]: merged }
    const totalScore = Object.values(levels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...p, levels, totalScore }
  })
}

export function incrementResourcesApplied(count: number): void {
  if (count <= 0) return
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, resourcesApplied: p.stats.resourcesApplied + count } }))
}

export function incrementDriftsFixed(count: number): void {
  if (count <= 0) return
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, driftsFixed: p.stats.driftsFixed + count } }))
}

export function incrementImportsUsed(): void {
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, importsUsed: p.stats.importsUsed + 1 } }))
}

export function incrementDestroysUsed(): void {
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, destroysUsed: p.stats.destroysUsed + 1 } }))
}

export function refreshAchievements(totalLevels: number): void {
  playerSave.update((p) => ({ ...p, achievements: checkAchievements(p.levels, p.stats, totalLevels) }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update((p) => ({ ...p, hasSeenOnboarding: seen }))
  savePlayerSave()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  const defaults = freshSave()
  return {
    ...defaults,
    ...parsed,
    stats: { ...defaults.stats, ...parsed.stats },
  }
}

export function savePlayerSave(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
  } catch {
    // localStorage unavailable (private mode, quota exceeded, etc.) — ignore
  }
}

export function loadPlayerSave(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data — keep defaults
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `player` tests green, plus every earlier test still passing.

- [ ] **Step 9: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add package.json pnpm-lock.yaml vitest.config.ts src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player save store with localStorage persistence and stat tracking"
```

---

## Task 5: `progression.ts` (category unlock rule)

**Files:**
- Create: `src/lib/game/progression.ts`
- Test: `src/lib/game/progression.test.ts`

**Interfaces:**
- Consumes: `Level`, `LevelProgress` from `./objectives` (Task 1).
- Produces: `isLevelUnlocked(level: Level, allLevels: Level[], progress: Record<string, LevelProgress>): boolean` — consumed by Task 9 (`LevelSelect.svelte`).

- [ ] **Step 1: Write the failing tests for `progression.ts`**

Create `src/lib/game/progression.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { isLevelUnlocked } from './progression'
import type { Level, LevelProgress } from './objectives'

function level(id: string): Level {
  return {
    id,
    title: id,
    description: '',
    initialState: { resources: {} },
    objectives: [],
    hints: [],
  }
}

const ALL_LEVELS = [level('basics-01'), level('basics-02'), level('challenges-01'), level('challenges-02')]

function progress(overrides: Record<string, Partial<LevelProgress>>): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const [id, p] of Object.entries(overrides)) {
    result[id] = { completed: false, stars: 0, hintsUsed: 0, ...p }
  }
  return result
}

describe('isLevelUnlocked', () => {
  it('basics levels are always unlocked, even with no progress at all', () => {
    expect(isLevelUnlocked(level('basics-01'), ALL_LEVELS, {})).toBe(true)
  })

  it('challenges are locked when no basics are completed', () => {
    expect(isLevelUnlocked(level('challenges-01'), ALL_LEVELS, {})).toBe(false)
  })

  it('challenges are locked when only some basics are completed', () => {
    const p = progress({ 'basics-01': { completed: true } })
    expect(isLevelUnlocked(level('challenges-01'), ALL_LEVELS, p)).toBe(false)
  })

  it('challenges are unlocked once every basics level is completed', () => {
    const p = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: true } })
    expect(isLevelUnlocked(level('challenges-01'), ALL_LEVELS, p)).toBe(true)
    expect(isLevelUnlocked(level('challenges-02'), ALL_LEVELS, p)).toBe(true)
  })

  it('challenges stay locked when there are no basics levels at all', () => {
    expect(isLevelUnlocked(level('challenges-01'), [level('challenges-01')], {})).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `./progression` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/progression.ts`**

```ts
import type { Level, LevelProgress } from './objectives'

const CHALLENGES_PREFIX = 'challenges'
const BASICS_PREFIX = 'basics'

export function isLevelUnlocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (!level.id.startsWith(CHALLENGES_PREFIX)) return true

  const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `progression` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/game/progression.ts src/lib/game/progression.test.ts
git commit -m "feat: add category-based level unlock rule"
```

---

## Task 6: Wire the validation guard into `src/levels/index.ts` + retrofit `maxCommands` onto the 4 `basics` levels

**Files:**
- Modify: `src/levels/basics-01.json`, `src/levels/basics-02.json`, `src/levels/basics-03.json`, `src/levels/basics-04.json`, `src/levels/index.ts`, `src/levels/index.test.ts`

**Interfaces:**
- Consumes: `assertValidLevel` from `../lib/game/levelValidation` (Task 1).
- Produces: no new exports — replaces the unsafe cast; `maxCommands` becomes available on all 4 `basics` levels for Task 2's scoring to act on.

- [ ] **Step 1: Extend `src/levels/index.test.ts` with the `maxCommands` regression check**

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, loadLevel } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { IacState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['iac plan', 'iac apply'],
  'basics-02': ['iac plan', 'iac apply'],
  'basics-03': ['iac destroy storage.old-logs'],
  'basics-04': ['iac import database.legacy'],
}

describe('level content', () => {
  it('registers exactly 4 levels', () => {
    expect(getAllLevels().length).toBe(4)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: IacState = level.initialState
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

describe('maxCommands retrofit', () => {
  it('each basics level declares a maxCommands matching its canonical solution length', () => {
    const expected: Record<string, number> = {
      'basics-01': 2,
      'basics-02': 2,
      'basics-03': 1,
      'basics-04': 1,
    }
    for (const [id, maxCommands] of Object.entries(expected)) {
      expect(loadLevel(id)?.maxCommands).toBe(maxCommands)
    }
  })
})
```

- [ ] **Step 2: Run tests to verify the new check fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `maxCommands retrofit` test fails (`loadLevel(id)?.maxCommands` is `undefined`, the 4 JSON files don't have the field yet).

- [ ] **Step 3: Update `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primera infraestructura",
  "description": "Todavía no creaste nada. Mirá qué falta y aplicalo.",
  "initialState": {
    "resources": {
      "instance.web": {
        "type": "instance",
        "name": "web",
        "attributes": {},
        "status": "planned",
        "desiredAttributes": { "size": "small", "region": "us-east" }
      }
    }
  },
  "objectives": [
    { "description": "Aplicá la configuración declarada", "check": { "type": "allSynced" } }
  ],
  "hints": ["Probá iac plan", "iac apply"],
  "maxCommands": 2
}
```

- [ ] **Step 4: Update `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Corregir drift",
  "description": "Alguien cambió 'instance.web' a mano. Detectá el drift y corregilo.",
  "initialState": {
    "resources": {
      "instance.web": {
        "type": "instance",
        "name": "web",
        "attributes": { "size": "large", "region": "us-east" },
        "status": "drifted",
        "desiredAttributes": { "size": "small", "region": "us-east" }
      }
    }
  },
  "objectives": [
    { "description": "Corregí el drift", "check": { "type": "allSynced" } }
  ],
  "hints": ["Probá iac plan para ver la diferencia", "iac apply"],
  "maxCommands": 2
}
```

- [ ] **Step 5: Update `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Destruir un recurso",
  "description": "El bucket 'storage.old-logs' ya no hace falta.",
  "initialState": {
    "resources": {
      "storage.old-logs": {
        "type": "storage",
        "name": "old-logs",
        "attributes": { "region": "us-east" },
        "status": "applied",
        "desiredAttributes": { "region": "us-east" }
      }
    }
  },
  "objectives": [
    { "description": "Destruí storage.old-logs", "check": { "type": "resourceNotExists", "name": "storage.old-logs" } }
  ],
  "hints": ["iac destroy storage.old-logs"],
  "maxCommands": 1
}
```

- [ ] **Step 6: Update `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Importar un recurso existente",
  "description": "La base de datos 'database.legacy' se creó a mano, fuera de IaC. Traela bajo control.",
  "initialState": {
    "resources": {
      "database.legacy": {
        "type": "database",
        "name": "legacy",
        "attributes": { "size": "medium" },
        "status": "unmanaged",
        "desiredAttributes": { "size": "medium" }
      }
    }
  },
  "objectives": [
    { "description": "Importá database.legacy", "check": { "type": "resourceStatus", "name": "database.legacy", "status": "applied" } }
  ],
  "hints": ["iac import database.legacy"],
  "maxCommands": 1
}
```

- [ ] **Step 7: Replace `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'
import { assertValidLevel } from '../lib/game/levelValidation'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const RAW_LEVELS: unknown[] = [basics01, basics02, basics03, basics04]

function labelFor(raw: unknown): string {
  if (typeof raw === 'object' && raw !== null && 'id' in raw && typeof (raw as { id: unknown }).id === 'string') {
    return (raw as { id: string }).id
  }
  return 'unknown'
}

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    const level: Level = assertValidLevel(raw, labelFor(raw))
    registerLevel(level)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — `maxCommands retrofit` test green, all 4 per-level solution tests still green, plus every earlier test still passing.

- [ ] **Step 9: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json src/levels/index.ts src/levels/index.test.ts
git commit -m "fix: replace unsafe level cast with runtime validation, add maxCommands to basics levels"
```

---

## Task 7: 4 new `challenges-*` levels

**Files:**
- Create: `src/levels/challenges-01.json`, `src/levels/challenges-02.json`, `src/levels/challenges-03.json`, `src/levels/challenges-04.json`
- Modify: `src/levels/index.ts`, `src/levels/index.test.ts`

**Interfaces:**
- Produces: 4 new levels registered by `registerAllLevels()`, exercised by the existing generic per-level solution test in `index.test.ts`.

- [ ] **Step 1: Extend `src/levels/index.test.ts` with the 4 new levels**

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, loadLevel } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { IacState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['iac plan', 'iac apply'],
  'basics-02': ['iac plan', 'iac apply'],
  'basics-03': ['iac destroy storage.old-logs'],
  'basics-04': ['iac import database.legacy'],
  'challenges-01': ['iac apply', 'iac import database.legacy'],
  'challenges-02': ['iac apply'],
  'challenges-03': [
    'iac destroy instance.staging-web',
    'iac import database.staging',
    'iac destroy database.staging',
  ],
  'challenges-04': ['iac apply', 'iac import network.legacy', 'iac destroy database.deprecated'],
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
      let state: IacState = level.initialState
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

describe('maxCommands retrofit', () => {
  it('each basics level declares a maxCommands matching its canonical solution length', () => {
    const expected: Record<string, number> = {
      'basics-01': 2,
      'basics-02': 2,
      'basics-03': 1,
      'basics-04': 1,
    }
    for (const [id, maxCommands] of Object.entries(expected)) {
      expect(loadLevel(id)?.maxCommands).toBe(maxCommands)
    }
  })
})

describe('challenges levels', () => {
  it('each challenges level declares a maxCommands matching its canonical solution length', () => {
    const expected: Record<string, number> = {
      'challenges-01': 2,
      'challenges-02': 1,
      'challenges-03': 3,
      'challenges-04': 3,
    }
    for (const [id, maxCommands] of Object.entries(expected)) {
      expect(loadLevel(id)?.maxCommands).toBe(maxCommands)
    }
  })

  it('challenges-03 cannot be solved by destroying the unmanaged resource directly', () => {
    const level = loadLevel('challenges-03')
    if (!level) throw new Error('challenges-03 not registered')

    const cmd = parseCommand('iac destroy database.staging')
    if (!cmd) throw new Error('unparseable command')

    const result = applyCommand(level.initialState, cmd)
    expect(result.error).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — only 4 levels registered so far, `challenges-*` JSON files don't exist yet.

- [ ] **Step 3: Create `src/levels/challenges-01.json`**

```json
{
  "id": "challenges-01",
  "title": "Auditoría heredada",
  "description": "Heredaste esta infraestructura de otro equipo: hay un recurso por crear, uno con drift, y uno que nadie declaró jamás. Poné todo en orden.",
  "initialState": {
    "resources": {
      "instance.api": {
        "type": "instance",
        "name": "api",
        "attributes": {},
        "status": "planned",
        "desiredAttributes": { "size": "medium", "region": "us-east" }
      },
      "storage.assets": {
        "type": "storage",
        "name": "assets",
        "attributes": { "region": "us-west" },
        "status": "drifted",
        "desiredAttributes": { "region": "us-east" }
      },
      "database.legacy": {
        "type": "database",
        "name": "legacy",
        "attributes": { "size": "small" },
        "status": "unmanaged",
        "desiredAttributes": { "size": "small" }
      }
    }
  },
  "objectives": [
    { "description": "instance.api y storage.assets están sincronizados", "check": { "type": "allSynced" } },
    { "description": "database.legacy está bajo control", "check": { "type": "resourceStatus", "name": "database.legacy", "status": "applied" } }
  ],
  "hints": ["iac plan", "iac apply", "iac import database.legacy"],
  "maxCommands": 2
}
```

- [ ] **Step 4: Create `src/levels/challenges-02.json`**

```json
{
  "id": "challenges-02",
  "title": "Incidente doble",
  "description": "Dos servicios divergieron de su configuración declarada a la vez. Corregilos sin tocar el resto.",
  "initialState": {
    "resources": {
      "instance.web": {
        "type": "instance",
        "name": "web",
        "attributes": { "size": "small", "region": "us-east" },
        "status": "applied",
        "desiredAttributes": { "size": "small", "region": "us-east" }
      },
      "instance.worker": {
        "type": "instance",
        "name": "worker",
        "attributes": { "size": "large" },
        "status": "drifted",
        "desiredAttributes": { "size": "small" }
      },
      "network.public": {
        "type": "network",
        "name": "public",
        "attributes": { "cidr": "10.0.0.0/16" },
        "status": "drifted",
        "desiredAttributes": { "cidr": "10.0.1.0/24" }
      }
    }
  },
  "objectives": [
    { "description": "Todos los recursos gestionados están sincronizados", "check": { "type": "allSynced" } }
  ],
  "hints": ["iac plan", "iac apply"],
  "maxCommands": 1
}
```

- [ ] **Step 5: Create `src/levels/challenges-03.json`**

```json
{
  "id": "challenges-03",
  "title": "Bajar el ambiente de staging",
  "description": "Staging ya cumplió su función. Desmantelalo entero — incluyendo un recurso que nadie había importado todavía.",
  "initialState": {
    "resources": {
      "instance.staging-web": {
        "type": "instance",
        "name": "staging-web",
        "attributes": { "size": "small" },
        "status": "applied",
        "desiredAttributes": { "size": "small" }
      },
      "database.staging": {
        "type": "database",
        "name": "staging",
        "attributes": { "size": "small" },
        "status": "unmanaged",
        "desiredAttributes": { "size": "small" }
      }
    }
  },
  "objectives": [
    { "description": "instance.staging-web ya no existe", "check": { "type": "resourceNotExists", "name": "instance.staging-web" } },
    { "description": "database.staging ya no existe", "check": { "type": "resourceNotExists", "name": "database.staging" } }
  ],
  "hints": [
    "iac destroy instance.staging-web",
    "database.staging es unmanaged — no se puede destruir directamente",
    "iac import database.staging",
    "iac destroy database.staging"
  ],
  "maxCommands": 3
}
```

- [ ] **Step 6: Create `src/levels/challenges-04.json`**

```json
{
  "id": "challenges-04",
  "title": "Migración completa",
  "description": "El último empujón: crear lo que falta, corregir el drift, adoptar lo que nadie trackeaba, y dar de baja lo que ya no se usa.",
  "initialState": {
    "resources": {
      "instance.api": {
        "type": "instance",
        "name": "api",
        "attributes": {},
        "status": "planned",
        "desiredAttributes": { "size": "medium", "region": "us-east" }
      },
      "storage.backups": {
        "type": "storage",
        "name": "backups",
        "attributes": { "region": "us-west" },
        "status": "drifted",
        "desiredAttributes": { "region": "us-east" }
      },
      "network.legacy": {
        "type": "network",
        "name": "legacy",
        "attributes": { "cidr": "10.0.0.0/16" },
        "status": "unmanaged",
        "desiredAttributes": { "cidr": "10.0.0.0/16" }
      },
      "database.deprecated": {
        "type": "database",
        "name": "deprecated",
        "attributes": { "size": "small" },
        "status": "applied",
        "desiredAttributes": { "size": "small" }
      }
    }
  },
  "objectives": [
    { "description": "instance.api y storage.backups están sincronizados", "check": { "type": "allSynced" } },
    { "description": "network.legacy está bajo control", "check": { "type": "resourceStatus", "name": "network.legacy", "status": "applied" } },
    { "description": "database.deprecated ya no existe", "check": { "type": "resourceNotExists", "name": "database.deprecated" } }
  ],
  "hints": ["iac plan", "iac apply", "iac import network.legacy", "iac destroy database.deprecated"],
  "maxCommands": 3
}
```

- [ ] **Step 7: Replace `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'
import { assertValidLevel } from '../lib/game/levelValidation'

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

function labelFor(raw: unknown): string {
  if (typeof raw === 'object' && raw !== null && 'id' in raw && typeof (raw as { id: unknown }).id === 'string') {
    return (raw as { id: string }).id
  }
  return 'unknown'
}

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    const level: Level = assertValidLevel(raw, labelFor(raw))
    registerLevel(level)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — 8 levels registered, one passing solution test per level id (including all 4 new `challenges-*`), the `challenges-03` ordering test green, plus every earlier test still passing.

- [ ] **Step 9: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/levels
git commit -m "feat: add 4 challenges levels (mixed multi-resource state, destroy ordering)"
```

---

## Task 8: `stores/game.ts` — hints, command counting, stat tracking, level completion

**Files:**
- Modify: `src/lib/stores/game.ts`, `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `calculateScore` from `../game/scoring` (Task 2); `updateLevelProgress`, `savePlayerSave`, `incrementResourcesApplied`, `incrementDriftsFixed`, `incrementImportsUsed`, `incrementDestroysUsed`, `refreshAchievements`, `playerSave`, `resetPlayerSave` from `./player` (Task 4); `getAllLevels` from `../game/levelManager` (existing).
- Produces: `GameScreen` gains `'onboarding'`; `GameState` gains `commandCount`, `hintsRevealed`, `resultSaved`; new `revealHint()`, `completeLevel()` — consumed by Task 9 (`LevelSelect.svelte`, indirectly via `playerSave`) and Task 11 (`Game.svelte`).

- [ ] **Step 1: Write the extended failing tests for `game.ts`**

Replace `src/lib/stores/game.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen, revealHint, completeLevel } from './game'
import { iacState } from './iac'
import { playerSave, resetPlayerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      resources: {
        'instance.web': {
          type: 'instance', name: 'web', attributes: {}, status: 'planned', desiredAttributes: { size: 'small' },
        },
      },
    },
    objectives: [{ description: 'succeed', check: { type: 'allSynced' } }],
    hints: ['hint one', 'hint two'],
    maxCommands: 1,
    ...overrides,
  }
}

beforeEach(() => {
  resetPlayerSave()
  localStorage.clear()
})

describe('startLevel', () => {
  it('resets iac state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('iac apply')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        resources: {
          'storage.logs': {
            type: 'storage', name: 'logs', attributes: {}, status: 'planned', desiredAttributes: { region: 'us-east' },
          },
        },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsRevealed).toBe(0)
    expect(get(gameState).resultSaved).toBe(false)
    expect(get(iacState).resources['storage.logs'].status).toBe('planned')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('iac apply')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('iac show instance.nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('iac plan')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('plan')
  })

  it('handles the clear builtin without touching iac state', () => {
    const before = get(iacState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(iacState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })

  it('increments commandCount on every parsed command, including failed ones', () => {
    executeCommand('iac show instance.nope')
    executeCommand('iac apply')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('does not increment commandCount for unparseable input', () => {
    executeCommand('not a real command')

    expect(get(gameState).commandCount).toBe(0)
  })

  it('tracks resourcesApplied when a planned resource is applied', () => {
    executeCommand('iac apply')

    expect(get(playerSave).stats.resourcesApplied).toBe(1)
  })

  it('tracks driftsFixed when a drifted resource is applied', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'instance.web': {
              type: 'instance', name: 'web', attributes: { size: 'large' }, status: 'drifted', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac apply')

    expect(get(playerSave).stats.driftsFixed).toBe(1)
  })

  it('tracks importsUsed on a successful import', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'database.legacy': {
              type: 'database', name: 'legacy', attributes: { size: 'small' }, status: 'unmanaged', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac import database.legacy')

    expect(get(playerSave).stats.importsUsed).toBe(1)
  })

  it('tracks destroysUsed on a successful destroy', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'instance.web': {
              type: 'instance', name: 'web', attributes: { size: 'small' }, status: 'applied', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac destroy instance.web')

    expect(get(playerSave).stats.destroysUsed).toBe(1)
  })

  it('does not track destroysUsed when destroy fails', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'instance.web': {
              type: 'instance', name: 'web', attributes: {}, status: 'unmanaged', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac destroy instance.web')

    expect(get(playerSave).stats.destroysUsed).toBe(0)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('returns hints in order and increments hintsRevealed', () => {
    expect(revealHint()).toBe('hint one')
    expect(get(gameState).hintsRevealed).toBe(1)
    expect(revealHint()).toBe('hint two')
    expect(get(gameState).hintsRevealed).toBe(2)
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
    startLevel(testLevel())
  })

  it('returns null when the level is not complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('returns the score and stars once the level is complete', () => {
    executeCommand('iac apply')

    const result = completeLevel()

    expect(result).toEqual({ score: 300, stars: 3 })
  })

  it('persists progress into playerSave', () => {
    executeCommand('iac apply')
    completeLevel()

    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('is idempotent — a second call after more commands does not resave', () => {
    executeCommand('iac apply')
    completeLevel()

    executeCommand('iac show instance.web')
    const second = completeLevel()

    expect(second).toBeNull()
    expect(get(gameState).commandCount).toBe(2)
    expect(get(playerSave).levels['test-level'].bestCommands).toBe(1)
  })

  it('refreshes achievements after completion', () => {
    executeCommand('iac apply')
    completeLevel()

    expect(get(playerSave).achievements).toContain('first-apply')
  })

  it('persists the save to localStorage', () => {
    executeCommand('iac apply')
    completeLevel()

    expect(localStorage.getItem('oh-my-iac-save')).not.toBeNull()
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
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: FAIL — `revealHint`/`completeLevel` don't exist yet, `commandCount`/`hintsRevealed`/`resultSaved` aren't on `GameState` yet, stat-tracking assertions fail.

- [ ] **Step 3: Replace `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, IacState, ParsedCommand } from '../engine/resources'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives, getAllLevels } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import {
  updateLevelProgress,
  savePlayerSave,
  incrementResourcesApplied,
  incrementDriftsFixed,
  incrementImportsUsed,
  incrementDestroysUsed,
  refreshAchievements,
} from './player'
import { iacState, resetIacState } from './iac'

export type GameScreen = 'select' | 'game' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  commandCount: number
  hintsRevealed: number
  resultSaved: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  commandCount: 0,
  hintsRevealed: 0,
  resultSaved: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetIacState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

function trackStatsForCommand(cmd: ParsedCommand, before: IacState, result: CommandResult): void {
  if (cmd.verb === 'apply') {
    let applied = 0
    let driftsFixed = 0
    for (const [key, prior] of Object.entries(before.resources)) {
      const after = result.state.resources[key]
      if (after?.status === 'applied' && prior.status === 'planned') applied++
      if (after?.status === 'applied' && prior.status === 'drifted') driftsFixed++
    }
    incrementResourcesApplied(applied)
    incrementDriftsFixed(driftsFixed)
  } else if (cmd.verb === 'import') {
    incrementImportsUsed()
  } else if (cmd.verb === 'destroy') {
    incrementDestroysUsed()
  }
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(iacState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(iacState)
  const result = applyCommand(state, cmd)
  iacState.set(result.state)

  if (!result.error) {
    trackStatsForCommand(cmd, state, result)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, objectiveResults, commandCount: g.commandCount + 1 }
  })

  return result
}

export function revealHint(): string | null {
  const g = get(gameState)
  if (!g.currentLevel) return null
  if (g.hintsRevealed >= g.currentLevel.hints.length) return null

  const hint = g.currentLevel.hints[g.hintsRevealed]
  gameState.update((s) => ({ ...s, hintsRevealed: s.hintsRevealed + 1 }))
  return hint
}

export function completeLevel(): { score: number; stars: number } | null {
  const g = get(gameState)
  if (!g.currentLevel || g.resultSaved || !get(isLevelComplete)) return null

  const result = calculateScore(g.currentLevel, g.hintsRevealed, g.commandCount)

  updateLevelProgress(g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: g.commandCount,
    hintsUsed: g.hintsRevealed,
  })

  refreshAchievements(getAllLevels().length)
  savePlayerSave()

  gameState.update((s) => ({ ...s, resultSaved: true }))

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — all `game` store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/lib/stores/game.ts src/lib/stores/game.test.ts
git commit -m "feat: track hints/commands/stats in game store, save progress on level completion"
```

---

## Task 9: `LevelSelect.svelte` — unlock UI, achievement badge, stars

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- Consumes: `playerSave` from `../lib/stores/player` (Task 4); `isLevelUnlocked` from `../lib/game/progression` (Task 5); `checkAchievements`, `getAllAchievements` from `../lib/gamification/achievements` (Task 3).

No dedicated test file — leaf UI screen, same convention as the rest of this repo. Verified with `pnpm check` + `pnpm build`.

- [ ] **Step 1: Replace `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { isLevelUnlocked } from '../lib/game/progression'
  import { checkAchievements, getAllAchievements } from '../lib/gamification/achievements'
  import type { Level } from '../lib/game/objectives'

  const levels = getAllLevels()
  const basics = levels.filter((l) => l.id.startsWith('basics'))
  const challenges = levels.filter((l) => l.id.startsWith('challenges'))
  const allAchievements = getAllAchievements()

  const earned = $derived(checkAchievements($playerSave.levels, $playerSave.stats, levels.length))
  const anyChallengeLocked = $derived(challenges.some((l) => !isLevelUnlocked(l, levels, $playerSave.levels)))

  function locked(level: Level): boolean {
    return !isLevelUnlocked(level, levels, $playerSave.levels)
  }

  function stars(level: Level): number {
    return $playerSave.levels[level.id]?.stars ?? 0
  }

  function starDisplay(level: Level): string {
    const won = stars(level)
    return '★'.repeat(won) + '☆'.repeat(3 - won)
  }

  function select(level: Level): void {
    if (locked(level)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <header>
    <h1>oh-my-iac</h1>
    <span class="badge">🏆 {earned.length}/{allAchievements.length}</span>
  </header>
  <p>Elegí un nivel para empezar</p>

  <section>
    <h2>Básicos</h2>
    <ul>
      {#each basics as level (level.id)}
        <li>
          <button onclick={() => select(level)}>
            <span class="title">{level.title}</span>
            <span class="desc">{level.description}</span>
            {#if stars(level) > 0}
              <span class="stars">{starDisplay(level)}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  </section>

  <section>
    <h2>Desafíos</h2>
    {#if anyChallengeLocked}
      <p class="lock-note">🔒 Completá todos los niveles básicos para desbloquear los desafíos</p>
    {/if}
    <ul>
      {#each challenges as level (level.id)}
        <li>
          <button
            onclick={() => select(level)}
            disabled={locked(level)}
            class:locked={locked(level)}
          >
            <span class="title">{locked(level) ? '🔒 ' : ''}{level.title}</span>
            <span class="desc">{level.description}</span>
            {#if !locked(level) && stars(level) > 0}
              <span class="stars">{starDisplay(level)}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  </section>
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

  header {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: 100%;
    max-width: 480px;
  }

  h1 {
    font-size: 28px;
  }

  .badge {
    margin-left: auto;
    font-size: 14px;
    color: var(--text-muted);
    font-family: monospace;
  }

  p {
    color: var(--text-muted);
    margin-bottom: 8px;
  }

  section {
    width: 100%;
    max-width: 480px;
    margin-top: 16px;
  }

  h2 {
    font-size: 16px;
    color: var(--text-muted);
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .lock-note {
    font-size: 13px;
    color: var(--yellow);
    margin-bottom: 8px;
  }

  ul {
    list-style: none;
    width: 100%;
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

  button:hover:not(:disabled) {
    border-color: var(--blue);
  }

  button.locked,
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .title {
    font-weight: bold;
  }

  .desc {
    font-size: 13px;
    color: var(--text-muted);
  }

  .stars {
    font-size: 13px;
    color: var(--yellow);
    letter-spacing: 2px;
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/screens/LevelSelect.svelte
git commit -m "feat: add level unlock UI, achievement badge, and stars to LevelSelect"
```

---

## Task 10: `Onboarding.svelte` + routing

**Files:**
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+layout.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `setHasSeenOnboarding`, `loadPlayerSave`, `playerSave` from `../lib/stores/player` (Task 4); `setScreen` from `../lib/stores/game` (Task 8).

No dedicated test file — leaf UI screen, same convention as the rest of this repo.

- [ ] **Step 1: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      icon: '🏗️',
      title: '¿Qué es Infraestructura como Código?',
      body: 'En vez de crear servidores, redes y bases de datos a mano, los describís en código declarativo: decís CÓMO querés que sea tu infraestructura, y una herramienta se encarga de lograrlo.',
    },
    {
      icon: '📋',
      title: 'Plan, Apply, State',
      body: '"iac plan" te muestra qué va a cambiar antes de tocar nada. "iac apply" lo hace realidad. "iac state" lista todo lo que estás gestionando.',
      tips: [
        'plan nunca modifica nada — es 100% seguro probarlo',
        'apply crea lo que falta y corrige lo que no coincide',
      ],
    },
    {
      icon: '⚠️',
      title: 'Drift: cuando la realidad no coincide',
      body: 'Si alguien cambia un recurso a mano (por fuera de tu código), ese recurso queda "drifted": existe, pero ya no coincide con lo declarado. "iac plan" te lo muestra con un "~", y "iac apply" lo corrige.',
    },
    {
      icon: '⌨️',
      title: '¿Cómo se juega?',
      body: 'Cada nivel te da objetivos para cumplir escribiendo comandos "iac" en la terminal. Elegí un nivel, mirá qué falta, y resolvelo.',
      tips: [
        'Usá las pistas si te trabás — restan estrellas, no progreso',
        'Los niveles de "Desafíos" se desbloquean al completar todos los "Básicos"',
      ],
    },
  ]

  let index = $state(0)

  function next(): void {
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
  import { get } from 'svelte/store'
  import { registerAllLevels } from '../levels'
  import { loadPlayerSave, playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'
  import type { Snippet } from 'svelte'

  registerAllLevels()
  loadPlayerSave()
  if (!get(playerSave).hasSeenOnboarding) {
    setScreen('onboarding')
  }

  let { children }: { children: Snippet } = $props()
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

- [ ] **Step 4: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — same tests as Task 8 (this task adds no `.test.ts` files).

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/screens/Onboarding.svelte src/routes/+layout.svelte src/routes/+page.svelte
git commit -m "feat: add onboarding overlay shown once, wire it into routing"
```

---

## Task 11: `Game.svelte` — incremental hints + completion display

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `revealHint`, `completeLevel` from `../lib/stores/game` (Task 8).

No dedicated test file — leaf UI screen, same convention as the rest of this repo.

- [ ] **Step 1: Replace `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

  let result = $state<{ score: number; stars: number } | null>(null)

  $effect(() => {
    if ($isLevelComplete && !$gameState.resultSaved) {
      result = completeLevel()
    }
  })

  const revealedHints = $derived($gameState.currentLevel?.hints.slice(0, $gameState.hintsRevealed) ?? [])
  const hasMoreHints = $derived($gameState.hintsRevealed < ($gameState.currentLevel?.hints.length ?? 0))

  function handleRevealHint(): void {
    revealHint()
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
      <p class="complete">
        ¡Nivel completo! {'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)} — {result.score} puntos
      </p>
    {:else if $isLevelComplete}
      <p class="complete">¡Nivel completo!</p>
    {/if}
    <div class="hints">
      {#each revealedHints as hint}
        <p class="hint">💡 {hint}</p>
      {/each}
      {#if hasMoreHints}
        <button class="hint-btn" onclick={handleRevealHint}>
          Ver pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel?.hints.length})
        </button>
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

  .back:hover {
    color: var(--text);
  }

  .title {
    font-weight: bold;
    font-size: 16px;
  }

  .main-area {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    min-height: 0;
  }

  .description {
    color: var(--text-muted);
    margin-bottom: 16px;
  }

  .objectives {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .objectives li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .objectives li.done {
    color: var(--green);
  }

  .check {
    font-family: monospace;
  }

  .complete {
    color: var(--green);
    font-weight: bold;
    margin-top: 16px;
  }

  .hints {
    margin-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hint {
    color: var(--text-muted);
    font-size: 14px;
    margin: 0;
  }

  .hint-btn {
    align-self: flex-start;
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    color: var(--text);
    padding: 6px 12px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover {
    border-color: var(--yellow);
  }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 2: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: PASS — same tests as Task 8/10 (this task adds no `.test.ts` files).

- [ ] **Step 3: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add src/screens/Game.svelte
git commit -m "feat: reveal hints incrementally and show stars/score on level completion"
```

---

## Task 12: Full verification and README update

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm test
```

Expected: all tests pass — parser, simulator, levelManager, level content (8 levels), level validation, scoring, achievements, player store, progression, game store.

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-iac/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-iac" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Replace `README.md`**

```markdown
# oh-my-iac

Cuarto juego del ecosistema [oh-my-devops](https://github.com/) — aprendé Infra as Code jugando, con un CLI simulado tipo Terraform.

## Estado actual

- Motor de comandos: `iac plan`, `apply`, `destroy`, `state`, `show`, `import`.
- Ejecución 100% síncrona y determinística.
- 8 niveles: 4 básicos (primer apply, drift, destroy, import) + 4 desafíos (multi-recurso mezclado, doble drift, destroy con ordenamiento tipo dependencia, migración completa).
- Progresión y enganche (Ola 1): logros, guardado de progreso en `localStorage`, puntaje por estrellas (1-3), desbloqueo de "Desafíos" al completar todos los "Básicos", onboarding de 4 pantallas.
- Solo terminal (xterm.js) — sin dashboard visual ni editor de configuración todavía (llegan en las próximas olas).
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-iac-mvp-design.md` (MVP) y `docs/superpowers/specs/2026-07-16-oh-my-iac-wave1-progression-design.md` (Ola 1: progresión y enganche) para el diseño completo y qué queda fuera de cada iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
```

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git add README.md
git commit -m "docs: update README for Wave 1 (progresión y enganche)"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-iac
git log --oneline
git status
```

Expected: clean working tree, one commit per task (plus the spec and plan doc commits) on top of the MVP history.

---

## Out of scope (confirmed in spec, not implemented here)

- Dashboard visual (Ola 2), editor de configuración en vivo (Ola 3), profundidad de dominio adicional (Ola 4).
- Pantalla de galería de logros dedicada — la insignia compacta en `LevelSelect` alcanza para esta ola.
- Grafo de dependencias real entre recursos — el ordenamiento en `challenges-03`/`challenges-04` usa la regla de `import`-antes-de-`destroy` que el motor ya tiene.
- Tauri, sincronización entre dispositivos — solo `localStorage`.
- Pantalla de configuración (tema, tamaño de fuente, locale).
- Actualizar `gameUrl`/`gameStatus` del nodo `iac` en el hub `oh-my-devops`.
