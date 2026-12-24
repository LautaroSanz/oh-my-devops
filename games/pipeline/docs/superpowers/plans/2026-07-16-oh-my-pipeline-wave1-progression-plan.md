# oh-my-pipeline Wave 1 (Progresión y enganche) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 1-10 modify a shared set of files sequentially and MUST run in order, never in parallel** (each later task imports something the previous one defines). **Tasks 11-13 (UI) may run in any relative order once Tasks 5, 7, and 9 are done**, but still after Task 10.

**Goal:** Add the progression/engagement layer to `oh-my-pipeline` without touching its engine (`parser.ts`/`simulator.ts` stay untouched): player stats, 5 achievements, star scoring, `localStorage` save/load, 4 new harder `challenges` levels, a category-based unlock rule, and a one-time onboarding overlay. Along the way, fix the transversal type-safety finding from the last review round: replace the `as unknown as Level` cast in `src/levels/index.ts` with a hand-written runtime validation guard that fails loudly on malformed level content.

**Architecture:** Same SvelteKit 2 + Svelte 5 (runes) + TypeScript SPA as the MVP (see `docs/superpowers/specs/2026-07-16-oh-my-pipeline-mvp-design.md`), no server, no Tauri. This wave adds three new pure modules (`levelValidation.ts`, `scoring.ts`, `gamification/achievements.ts`), one new store (`stores/player.ts`), extends two existing ones (`game/levelManager.ts`, `stores/game.ts`), and wires three Svelte components (`LevelSelect.svelte`, a new `Onboarding.svelte`, `Game.svelte`). No new production dependency — `jsdom` is added as a **dev**-only dependency because `player.ts` needs a real `localStorage` in tests, and the current `vitest.config.ts` defaults to Node's `environment: 'node'`, which has no `localStorage` global.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest (+ `jsdom` as a new devDependency for the `environment: 'jsdom'` test environment), `pnpm`. No new production dependency (no Zod/Ajv — the validation guard is hand-written).

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-pipeline-wave1-progression-design.md`

## Global Constraints

- **No Tauri.** `player.ts`'s `saveProgress()`/`loadProgress()` go straight to `localStorage`, synchronously — no Tauri-then-localStorage fallback dance (that pattern belongs to `oh-my-kube` only, which has Tauri; the other 9 games, including this one, don't).
- **Achievement and stat categories are fixed by the brief — do not invent new ones.** Exactly 4 `PlayerStats` fields (`pipelinesTriggered`, `approvalsGranted`, `retriesUsed`, `cancelsUsed`) and exactly 5 achievements (first green pipeline, first approval, first retry-to-success, all levels completed, 3-star all levels). `cancelsUsed` is tracked but intentionally has **no** dedicated achievement this wave (see spec Decision 2) — do not add one.
- **Cancel is terminal in this engine — do not "fix" that.** `handleCancel`/`advance()` in `simulator.ts` make a cancelled pipeline permanently unable to re-trigger successfully. This plan does not touch `simulator.ts`; the `challenges-03` level is designed around this constraint (see spec Decision 5), not against it.
- **No new mechanics, no dashboard work, no config editor.** This is wave 1 of 4 (progression/engagement only). Do not touch `StagePanel.svelte`'s visuals, do not add new verbs, do not add a pipeline-authoring UI.
- **Every level registered goes through `assertValidLevel` — zero `as unknown as Level` casts anywhere in the codebase after Task 4.**
- **`Level.category` is required** (`'basics' | 'challenges'`); **`Level.maxCommands` stays optional** (only used for the 3-star scoring bonus).
- **No time-based scoring.** `oh-my-pipeline`'s `Level` has no `timeLimit`/`difficulty` fields and this wave does not add them — scoring is `hintsUsed` + `commandCount` vs `maxCommands` only.
- Every step that changes code shows the complete file content — no partial diffs, no "similar to Task N".
- All prose shown to the player (level titles/descriptions/hints, achievement titles/descriptions, onboarding copy) is in Spanish. Code/types/comments stay in English, matching the rest of the codebase.

---

## Task 1: Extend core types (`Level.category`, `Level.maxCommands`, `LevelProgress`)

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelManager.test.ts` (fixture-only: add `category` to existing `Level` literals)
- Modify: `src/lib/stores/game.test.ts` (fixture-only: add `category` to `testLevel()`)

**Interfaces:**
- Produces: `LevelCategory`, extended `Level` (adds `category: LevelCategory`, `maxCommands?: number`), new `LevelProgress` interface — consumed by every later task in this plan.

This is a type-only, no-new-behavior change (same convention as the MVP plan's Tasks 6-9: no dedicated RED/GREEN cycle, just edit and verify the whole suite is still green — there's nothing new to fail first).

- [ ] **Step 1: Modify `src/lib/game/objectives.ts`**

```ts
import type { PipelineState, PipelineVerb, StageStatus } from '../engine/resources'

export type LevelCategory = 'basics' | 'challenges'

export type ObjectiveCheck =
  | { type: 'stageStatus'; stage: string; status: StageStatus }
  | { type: 'pipelineSucceeded' }
  | { type: 'commandRan'; verb: PipelineVerb; stage?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: PipelineState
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

- [ ] **Step 2: Modify `src/lib/game/levelManager.test.ts`** (add `category: 'basics'` to the 3 inline `Level` fixtures — nothing else changes)

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { PipelineState, ParsedCommand, Stage } from '../engine/resources'
import type { Level } from './objectives'

function stage(overrides: Partial<Stage>): Stage {
  return {
    name: 'build',
    status: 'pending',
    logs: [],
    requiresApproval: false,
    willFailOnce: false,
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('stageStatus matches a stage in the expected status', () => {
    const state: PipelineState = { stages: [stage({ name: 'deploy', status: 'cancelled' })] }
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'cancelled' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'success' }, state, [])).toBe(false)
  })

  it('stageStatus is false when the stage does not exist', () => {
    const state: PipelineState = { stages: [] }
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'success' }, state, [])).toBe(false)
  })

  it('pipelineSucceeded is true only when every stage is success', () => {
    const allSuccess: PipelineState = { stages: [stage({ status: 'success' }), stage({ name: 'test', status: 'success' })] }
    const oneFailed: PipelineState = { stages: [stage({ status: 'success' }), stage({ name: 'test', status: 'failed' })] }
    expect(checkObjective({ type: 'pipelineSucceeded' }, allSuccess, [])).toBe(true)
    expect(checkObjective({ type: 'pipelineSucceeded' }, oneFailed, [])).toBe(false)
  })

  it('pipelineSucceeded is false for an empty pipeline', () => {
    expect(checkObjective({ type: 'pipelineSucceeded' }, { stages: [] }, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by stage', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'retry', stage: 'test', flags: {}, args: ['test'] }]
    expect(checkObjective({ type: 'commandRan', verb: 'retry' }, { stages: [] }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'retry', stage: 'test' }, { stages: [] }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'retry', stage: 'build' }, { stages: [] }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'cancel' }, { stages: [] }, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level',
      title: 'Test',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [
        { description: 'a', check: { type: 'pipelineSucceeded' } },
        { description: 'b', check: { type: 'stageStatus', stage: 'deploy', status: 'success' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, { stages: [] }, [])).toEqual([false, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test',
      title: 'Registry Test',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = {
      id: 'registry-test-2',
      title: 'Registry Test 2',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Modify `src/lib/stores/game.test.ts`** (add `category: 'basics'` to `testLevel()` — nothing else changes)

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { pipelineState } from './pipeline'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      stages: [{ name: 'build', status: 'pending', logs: ['ok'], requiresApproval: false, willFailOnce: false }],
    },
    objectives: [{ description: 'succeed', check: { type: 'pipelineSucceeded' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets pipeline state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('pipeline trigger')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        stages: [{ name: 'deploy', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false }],
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(pipelineState).stages[0].name).toBe('deploy')
    expect(get(pipelineState).stages[0].status).toBe('pending')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('pipeline trigger')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('pipeline logs nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('pipeline status')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('status')
  })

  it('handles the clear builtin without touching pipeline state', () => {
    const before = get(pipelineState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(pipelineState)).toEqual(before)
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

- [ ] **Step 4: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 5: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — same 49 tests as before this task, all green (no new tests yet, this task only touched types and fixtures).

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/game/objectives.ts src/lib/game/levelManager.test.ts src/lib/stores/game.test.ts
git commit -m "refactor: add category and maxCommands to Level, add LevelProgress type"
```

---

## Task 2: Level content validation guard

**Files:**
- Create: `src/lib/game/levelValidation.ts`
- Create: `src/lib/game/levelValidation.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1).
- Produces: `collectLevelErrors(data: unknown): string[]`, `isValidLevel(data: unknown): data is Level`, `assertValidLevel(data: unknown, sourceLabel: string): Level` — consumed by Task 3 (`levelManager.registerLevel`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'
import { collectLevelErrors, isValidLevel, assertValidLevel } from './levelValidation'

function validLevel(): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primer pipeline',
    description: 'Dispará el pipeline y mirá cómo corre.',
    category: 'basics',
    initialState: {
      stages: [
        { name: 'build', status: 'pending', logs: ['a'], requiresApproval: false, willFailOnce: false },
      ],
    },
    objectives: [
      { description: 'Hacé que el pipeline termine exitosamente', check: { type: 'pipelineSucceeded' } },
    ],
    hints: ['hint 1'],
    maxCommands: 2,
  }
}

describe('collectLevelErrors', () => {
  it('returns no errors for a well-formed level', () => {
    expect(collectLevelErrors(validLevel())).toEqual([])
  })

  it('flags a non-object value', () => {
    expect(collectLevelErrors(null)).toEqual(['level must be an object'])
    expect(collectLevelErrors('nope')).toEqual(['level must be an object'])
  })

  it('flags a missing id', () => {
    const level = validLevel()
    delete level.id
    expect(collectLevelErrors(level)).toContain('id must be a non-empty string')
  })

  it('flags a missing title', () => {
    const level = validLevel()
    delete level.title
    expect(collectLevelErrors(level)).toContain('title must be a non-empty string')
  })

  it('flags a non-string description', () => {
    const level = { ...validLevel(), description: 42 }
    expect(collectLevelErrors(level)).toContain('description must be a string')
  })

  it('flags an invalid category', () => {
    const level = { ...validLevel(), category: 'nonsense' }
    expect(collectLevelErrors(level).some((e) => e.startsWith('category must be'))).toBe(true)
  })

  it('flags hints that are not a string array', () => {
    const level = { ...validLevel(), hints: [1, 2, 3] }
    expect(collectLevelErrors(level)).toContain('hints must be a string[]')
  })

  it('accepts a level with no maxCommands at all', () => {
    const level = validLevel()
    delete level.maxCommands
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags maxCommands when present but not a number', () => {
    const level = { ...validLevel(), maxCommands: '3' }
    expect(collectLevelErrors(level)).toContain('maxCommands must be a number when present')
  })

  it('flags a missing initialState', () => {
    const level = validLevel()
    delete level.initialState
    expect(collectLevelErrors(level)).toContain('initialState must be an object')
  })

  it('flags initialState.stages that is not an array', () => {
    const level = { ...validLevel(), initialState: { stages: 'nope' } }
    expect(collectLevelErrors(level)).toContain('initialState.stages must be an array')
  })

  it('flags a stage that is not an object', () => {
    const level = { ...validLevel(), initialState: { stages: ['nope'] } }
    expect(collectLevelErrors(level)).toContain('initialState.stages[0] must be an object')
  })

  it('flags an invalid stage status', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'exploded', logs: [], requiresApproval: false, willFailOnce: false },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('stages[0].status'))).toBe(true)
  })

  it('flags a stage missing requiresApproval and willFailOnce', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [{ name: 'build', status: 'pending', logs: [] }]
    const errors = collectLevelErrors(level)
    expect(errors.some((e) => e.includes('stages[0].requiresApproval'))).toBe(true)
    expect(errors.some((e) => e.includes('stages[0].willFailOnce'))).toBe(true)
  })

  it('flags objectives that is not an array', () => {
    const level = { ...validLevel(), objectives: 'nope' }
    expect(collectLevelErrors(level)).toContain('objectives must be an array')
  })

  it('flags an objective missing a description', () => {
    const level = validLevel()
    level.objectives = [{ check: { type: 'pipelineSucceeded' } }]
    expect(collectLevelErrors(level)).toContain('objectives[0].description must be a non-empty string')
  })

  it('flags an objective with an invalid check.type', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'flyToTheMoon' } }]
    expect(collectLevelErrors(level).some((e) => e.includes('objectives[0].check.type'))).toBe(true)
  })

  it('flags a stageStatus check missing stage and status', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'stageStatus' } }]
    const errors = collectLevelErrors(level)
    expect(errors.some((e) => e.includes('objectives[0].check.stage'))).toBe(true)
    expect(errors.some((e) => e.includes('objectives[0].check.status'))).toBe(true)
  })

  it('flags a commandRan check with an invalid verb', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'teleport' } }]
    expect(collectLevelErrors(level).some((e) => e.includes('objectives[0].check.verb'))).toBe(true)
  })

  it('accepts a valid commandRan check with an optional stage', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'retry', stage: 'test' } }]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a commandRan check whose optional stage is not a non-empty string', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'retry', stage: 42 } }]
    expect(collectLevelErrors(level).some((e) => e.includes('objectives[0].check.stage'))).toBe(true)
  })
})

describe('isValidLevel', () => {
  it('is true for a well-formed level', () => {
    expect(isValidLevel(validLevel())).toBe(true)
  })

  it('is false for a malformed level', () => {
    expect(isValidLevel({ id: 'x' })).toBe(false)
  })
})

describe('assertValidLevel', () => {
  it('returns the level unchanged when valid', () => {
    const level = validLevel()
    expect(assertValidLevel(level, 'test.json')).toBe(level)
  })

  it('throws mentioning the level id and the source label when invalid', () => {
    const level = { ...validLevel(), category: 'nonsense' }
    expect(() => assertValidLevel(level, 'basics-99.json')).toThrow(/basics-01/)
    expect(() => assertValidLevel(level, 'basics-99.json')).toThrow(/basics-99\.json/)
  })

  it('uses a placeholder id in the error when id itself is missing', () => {
    const level = validLevel()
    delete level.id
    expect(() => assertValidLevel(level, 'mystery.json')).toThrow(/<unknown id>/)
  })

  it('logs to console.error before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const level = { ...validLevel(), title: 123 }
    expect(() => assertValidLevel(level, 'test.json')).toThrow()
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./levelValidation` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level } from './objectives'

const VALID_STAGE_STATUSES: ReadonlySet<string> = new Set([
  'pending',
  'running',
  'success',
  'failed',
  'waiting-approval',
  'cancelled',
])

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges'])

const VALID_OBJECTIVE_TYPES: ReadonlySet<string> = new Set([
  'stageStatus',
  'pipelineSucceeded',
  'commandRan',
])

const VALID_VERBS: ReadonlySet<string> = new Set([
  'trigger',
  'status',
  'logs',
  'retry',
  'approve',
  'cancel',
])

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

function collectStageErrors(stage: unknown, index: number): string[] {
  if (typeof stage !== 'object' || stage === null) {
    return [`initialState.stages[${index}] must be an object`]
  }
  const s = stage as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(s.name)) {
    errors.push(`initialState.stages[${index}].name must be a non-empty string`)
  }
  if (typeof s.status !== 'string' || !VALID_STAGE_STATUSES.has(s.status)) {
    errors.push(`initialState.stages[${index}].status must be one of ${[...VALID_STAGE_STATUSES].join(', ')}`)
  }
  if (!isStringArray(s.logs)) {
    errors.push(`initialState.stages[${index}].logs must be a string[]`)
  }
  if (typeof s.requiresApproval !== 'boolean') {
    errors.push(`initialState.stages[${index}].requiresApproval must be a boolean`)
  }
  if (typeof s.willFailOnce !== 'boolean') {
    errors.push(`initialState.stages[${index}].willFailOnce must be a boolean`)
  }

  return errors
}

function collectObjectiveCheckErrors(check: unknown, index: number): string[] {
  if (typeof check !== 'object' || check === null) {
    return [`objectives[${index}].check must be an object`]
  }
  const c = check as Record<string, unknown>

  if (typeof c.type !== 'string' || !VALID_OBJECTIVE_TYPES.has(c.type)) {
    return [`objectives[${index}].check.type must be one of ${[...VALID_OBJECTIVE_TYPES].join(', ')}`]
  }

  const errors: string[] = []

  if (c.type === 'stageStatus') {
    if (!isNonEmptyString(c.stage)) {
      errors.push(`objectives[${index}].check.stage must be a non-empty string`)
    }
    if (typeof c.status !== 'string' || !VALID_STAGE_STATUSES.has(c.status)) {
      errors.push(`objectives[${index}].check.status must be one of ${[...VALID_STAGE_STATUSES].join(', ')}`)
    }
  }

  if (c.type === 'commandRan') {
    if (typeof c.verb !== 'string' || !VALID_VERBS.has(c.verb)) {
      errors.push(`objectives[${index}].check.verb must be one of ${[...VALID_VERBS].join(', ')}`)
    }
    if (c.stage !== undefined && !isNonEmptyString(c.stage)) {
      errors.push(`objectives[${index}].check.stage must be a non-empty string when present`)
    }
  }

  return errors
}

function collectObjectiveErrors(objective: unknown, index: number): string[] {
  if (typeof objective !== 'object' || objective === null) {
    return [`objectives[${index}] must be an object`]
  }
  const o = objective as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(o.description)) {
    errors.push(`objectives[${index}].description must be a non-empty string`)
  }
  errors.push(...collectObjectiveCheckErrors(o.check, index))

  return errors
}

/**
 * Validates raw, untyped level content (e.g. parsed JSON) against the shape
 * required by `Level`. Returns an empty array when the data is valid — never
 * throws. Callers decide whether/how to fail loudly (see `assertValidLevel`).
 */
export function collectLevelErrors(data: unknown): string[] {
  if (typeof data !== 'object' || data === null) {
    return ['level must be an object']
  }
  const l = data as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(l.id)) errors.push('id must be a non-empty string')
  if (!isNonEmptyString(l.title)) errors.push('title must be a non-empty string')
  if (typeof l.description !== 'string') errors.push('description must be a string')
  if (typeof l.category !== 'string' || !VALID_CATEGORIES.has(l.category)) {
    errors.push(`category must be one of ${[...VALID_CATEGORIES].join(', ')}`)
  }
  if (!isStringArray(l.hints)) errors.push('hints must be a string[]')
  if (l.maxCommands !== undefined && typeof l.maxCommands !== 'number') {
    errors.push('maxCommands must be a number when present')
  }

  if (typeof l.initialState !== 'object' || l.initialState === null) {
    errors.push('initialState must be an object')
  } else {
    const stages = (l.initialState as Record<string, unknown>).stages
    if (!Array.isArray(stages)) {
      errors.push('initialState.stages must be an array')
    } else {
      stages.forEach((stage, i) => errors.push(...collectStageErrors(stage, i)))
    }
  }

  if (!Array.isArray(l.objectives)) {
    errors.push('objectives must be an array')
  } else {
    l.objectives.forEach((objective, i) => errors.push(...collectObjectiveErrors(objective, i)))
  }

  return errors
}

export function isValidLevel(data: unknown): data is Level {
  return collectLevelErrors(data).length === 0
}

function extractId(data: unknown): string {
  if (typeof data === 'object' && data !== null && 'id' in data) {
    const id = (data as Record<string, unknown>).id
    if (typeof id === 'string' && id.length > 0) return id
  }
  return '<unknown id>'
}

/**
 * Validates raw level content and narrows it to `Level`. Fails loudly
 * (console.error + throw) on anything malformed instead of silently
 * miscasting — this is the runtime guard that replaces `as unknown as Level`
 * at the level-registration boundary.
 */
export function assertValidLevel(data: unknown, sourceLabel: string): Level {
  const errors = collectLevelErrors(data)
  if (errors.length > 0) {
    const message = `Invalid level "${extractId(data)}" (${sourceLabel}):\n  - ${errors.join('\n  - ')}`
    console.error(message)
    throw new Error(message)
  }
  return data as Level
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `levelValidation` tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add hand-written runtime validation guard for level content"
```

---

## Task 3: Wire the validation guard into `registerLevel`

**Files:**
- Modify: `src/lib/game/levelManager.ts`
- Modify: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `assertValidLevel` from `./levelValidation` (Task 2).
- Produces: `registerLevel(level: unknown, sourceLabel?: string): void` — **signature change** from `registerLevel(level: Level): void`. Every caller (Task 4's `levels/index.ts`) passes raw, unvalidated data from here on.

- [ ] **Step 1: Add the failing tests to `src/lib/game/levelManager.test.ts`**

Append this new `describe` block at the end of the file (the rest of the file is unchanged from Task 1's version):

```ts
describe('registerLevel validation', () => {
  it('registers a well-formed level', () => {
    registerLevel({
      id: 'valid-registration-test',
      title: 'Valid',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    })
    expect(loadLevel('valid-registration-test')?.id).toBe('valid-registration-test')
  })

  it('throws when id is missing', () => {
    const malformed: unknown = {
      title: 'No id',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    expect(() => registerLevel(malformed)).toThrow(/id must be a non-empty string/)
  })

  it('throws when category is invalid, naming the source label', () => {
    const malformed: unknown = {
      id: 'bad-category',
      title: 'Bad',
      description: '',
      category: 'nonsense',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    expect(() => registerLevel(malformed, 'bad-category.json')).toThrow(/bad-category\.json/)
    expect(() => registerLevel(malformed, 'bad-category.json')).toThrow(/"bad-category"/)
  })

  it('throws when a stage has an invalid status', () => {
    const malformed: unknown = {
      id: 'bad-stage',
      title: 'Bad',
      description: '',
      category: 'basics',
      initialState: {
        stages: [{ name: 'build', status: 'exploded', logs: [], requiresApproval: false, willFailOnce: false }],
      },
      objectives: [],
      hints: [],
    }
    expect(() => registerLevel(malformed)).toThrow(/stages\[0\]\.status/)
  })

  it('does not register a malformed level', () => {
    const malformed: unknown = { id: 'never-registered' }
    expect(() => registerLevel(malformed)).toThrow()
    expect(loadLevel('never-registered')).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `registerLevel` doesn't validate yet, so the `toThrow(...)` assertions fail (nothing throws) and the "does not register a malformed level" test fails too.

- [ ] **Step 3: Modify `src/lib/game/levelManager.ts`**

```ts
import type { PipelineState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck } from './objectives'
import { assertValidLevel } from './levelValidation'

export function checkObjective(
  check: ObjectiveCheck,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'stageStatus': {
      const stage = state.stages.find((s) => s.name === check.stage)
      return stage?.status === check.status
    }
    case 'pipelineSucceeded':
      return state.stages.length > 0 && state.stages.every((s) => s.status === 'success')
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.stage || cmd.stage === check.stage),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: unknown, sourceLabel = 'level'): void {
  const validated = assertValidLevel(level, sourceLabel)
  LEVEL_REGISTRY[validated.id] = validated
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `registerLevel validation` tests green, plus every earlier test (including the pre-existing `level registry` tests, which register well-formed levels and keep passing) still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: validate level content on registration instead of casting"
```

---

## Task 4: Retrofit the 4 existing `basics` levels + drop the `as unknown as Level` cast

**Files:**
- Modify: `src/levels/basics-01.json`
- Modify: `src/levels/basics-02.json`
- Modify: `src/levels/basics-03.json`
- Modify: `src/levels/basics-04.json`
- Modify: `src/levels/index.ts`

**Interfaces:**
- Consumes: `registerLevel(level: unknown, sourceLabel?: string)` (Task 3).
- Produces: same `registerAllLevels(): void` as before, now with zero casts.

No dedicated test file — `src/levels/index.test.ts` already exercises this at module scope (`registerAllLevels()` runs at import time; a malformed level would throw immediately and fail every test in that file). This is a genuine regression guard already in place from the MVP.

- [ ] **Step 1: Modify `src/levels/basics-01.json`** (adds `category`/`maxCommands`, nothing else changes)

```json
{
  "id": "basics-01",
  "title": "Tu primer pipeline",
  "description": "Dispará el pipeline y mirá cómo corre.",
  "category": "basics",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Deploying to production...", "Deploy succeeded"], "requiresApproval": false, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": ["Probá pipeline trigger", "pipeline status para ver el progreso"],
  "maxCommands": 2
}
```

- [ ] **Step 2: Modify `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Fallo y reintento",
  "description": "El stage de test está fallando. Revisá los logs y reintentalo.",
  "category": "basics",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "FAILED: 1 flaky test timed out"], "requiresApproval": false, "willFailOnce": true },
      { "name": "deploy", "status": "pending", "logs": ["Deploying to production...", "Deploy succeeded"], "requiresApproval": false, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": ["Probá pipeline trigger", "Cuando falle, mirá pipeline logs test", "pipeline retry test"],
  "maxCommands": 4
}
```

- [ ] **Step 3: Modify `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Aprobación manual",
  "description": "El deploy a producción necesita tu aprobación antes de correr.",
  "category": "basics",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Waiting for approval...", "Deploy succeeded"], "requiresApproval": true, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": ["Probá pipeline trigger", "Cuando quede esperando, probá pipeline approve"],
  "maxCommands": 3
}
```

- [ ] **Step 4: Modify `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Cancelar una ejecución",
  "description": "Este pipeline quedó esperando aprobación de una sesión anterior. Esta vez, cancelalo.",
  "category": "basics",
  "initialState": {
    "stages": [
      { "name": "build", "status": "success", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "success", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "waiting-approval", "logs": ["Waiting for approval..."], "requiresApproval": true, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Cancelá el deploy pendiente", "check": { "type": "stageStatus", "stage": "deploy", "status": "cancelled" } }
  ],
  "hints": ["No hace falta trigger esta vez", "pipeline cancel"],
  "maxCommands": 2
}
```

- [ ] **Step 5: Modify `src/levels/index.ts`** (drops the `as unknown as Level` casts entirely)

```ts
import { registerLevel } from '../lib/game/levelManager'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const LEVEL_SOURCES: Array<[unknown, string]> = [
  [basics01, 'basics-01.json'],
  [basics02, 'basics-02.json'],
  [basics03, 'basics-03.json'],
  [basics04, 'basics-04.json'],
]

export function registerAllLevels(): void {
  for (const [level, sourceLabel] of LEVEL_SOURCES) {
    registerLevel(level, sourceLabel)
  }
}
```

- [ ] **Step 6: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — same 4 levels, same solutions, `src/levels/index.test.ts` still green (this is the first time the 4 real JSON files pass through `assertValidLevel` — if any field were malformed, every test in that file would fail immediately at import time).

- [ ] **Step 7: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 8: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json src/levels/index.ts
git commit -m "refactor: retrofit basics levels with category/maxCommands, drop level cast"
```

---

## Task 5: Achievements

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Create: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1).
- Produces: `PlayerStats`, `Achievement` types; `checkAchievements(progress, stats, totalLevels?): string[]`, `getAllAchievements(): Achievement[]` — consumed by Task 7 (`player.ts`) and Task 11 (`LevelSelect.svelte`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return {
    pipelinesTriggered: 0,
    approvalsGranted: 0,
    retriesUsed: 0,
    cancelsUsed: 0,
    ...overrides,
  }
}

function completedProgress(id: string, overrides: Partial<LevelProgress> = {}): Record<string, LevelProgress> {
  return { [id]: { completed: true, stars: 3, hintsUsed: 0, ...overrides } }
}

describe('checkAchievements', () => {
  it('awards "first-green-pipeline" when a success-ending level is completed', () => {
    expect(checkAchievements(completedProgress('basics-01'), stats())).toContain('first-green-pipeline')
  })

  it('awards "first-green-pipeline" for any of the known success-ending level ids', () => {
    for (const id of ['basics-01', 'basics-02', 'basics-03', 'challenges-01', 'challenges-02', 'challenges-04']) {
      expect(checkAchievements(completedProgress(id), stats())).toContain('first-green-pipeline')
    }
  })

  it('does not award "first-green-pipeline" for a cancel-themed level', () => {
    expect(checkAchievements(completedProgress('basics-04'), stats())).not.toContain('first-green-pipeline')
    expect(checkAchievements(completedProgress('challenges-03'), stats())).not.toContain('first-green-pipeline')
  })

  it('does not award "first-green-pipeline" when nothing is completed', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-green-pipeline')
  })

  it('does not award "first-green-pipeline" for an incomplete success-ending level', () => {
    const progress = completedProgress('basics-01', { completed: false })
    expect(checkAchievements(progress, stats())).not.toContain('first-green-pipeline')
  })

  it('awards "first-approval" when at least one approval was granted', () => {
    expect(checkAchievements({}, stats({ approvalsGranted: 1 }))).toContain('first-approval')
    expect(checkAchievements({}, stats({ approvalsGranted: 0 }))).not.toContain('first-approval')
  })

  it('awards "first-retry-to-success" when at least one retry was used', () => {
    expect(checkAchievements({}, stats({ retriesUsed: 1 }))).toContain('first-retry-to-success')
    expect(checkAchievements({}, stats({ retriesUsed: 0 }))).not.toContain('first-retry-to-success')
  })

  it('awards "pipeline-master" only when every level is completed', () => {
    const allProgress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      allProgress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(allProgress, stats(), 8)).toContain('pipeline-master')

    const partial = { 'level-1': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(checkAchievements(partial, stats(), 8)).not.toContain('pipeline-master')
  })

  it('awards "perfectionist" only when every level has 3 stars', () => {
    const allProgress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      allProgress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(allProgress, stats(), 8)).toContain('perfectionist')

    const notPerfect = { ...allProgress, 'level-1': { completed: true, stars: 2, hintsUsed: 1 } }
    expect(checkAchievements(notPerfect, stats(), 8)).not.toContain('perfectionist')
  })

  it('defaults totalLevels to 8 when not passed', () => {
    const allProgress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      allProgress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(allProgress, stats())).toContain('pipeline-master')
    expect(checkAchievements(allProgress, stats())).toContain('perfectionist')
  })

  it('returns an empty array when nothing is unlocked', () => {
    expect(checkAchievements({}, stats())).toEqual([])
  })
})

describe('getAllAchievements', () => {
  it('returns exactly 5 achievements', () => {
    expect(getAllAchievements()).toHaveLength(5)
  })

  it('every achievement has id, title, description, and a check function', () => {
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
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  pipelinesTriggered: number
  approvalsGranted: number
  retriesUsed: number
  cancelsUsed: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

// Levels whose win condition is the pipeline turning fully green
// (`pipelineSucceeded`). `basics-04` and `challenges-03` are cancel/abort
// scenarios instead (see the Wave 1 spec, Decision 5), so they intentionally
// don't count toward "first green pipeline".
const GREEN_PIPELINE_LEVEL_IDS: ReadonlySet<string> = new Set([
  'basics-01',
  'basics-02',
  'basics-03',
  'challenges-01',
  'challenges-02',
  'challenges-04',
])

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-green-pipeline',
    title: 'Primer pipeline verde',
    description: 'Completá un pipeline con todos los stages en success',
    check: (progress) => [...GREEN_PIPELINE_LEVEL_IDS].some((id) => progress[id]?.completed),
  },
  {
    id: 'first-approval',
    title: 'Primera aprobación',
    description: 'Aprobá un stage que estaba esperando luz verde',
    check: (_, stats) => stats.approvalsGranted >= 1,
  },
  {
    id: 'first-retry-to-success',
    title: 'De fallo a éxito',
    description: 'Reintentá un stage fallido y lográ que el pipeline continúe',
    check: (_, stats) => stats.retriesUsed >= 1,
  },
  {
    id: 'pipeline-master',
    title: 'Maestro del pipeline',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Todo en verde',
    description: '3 estrellas en todos los niveles',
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
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `achievements` tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/gamification/achievements.ts src/lib/gamification/achievements.test.ts
git commit -m "feat: add 5 achievements based on player stats and level progress"
```

---

## Task 6: Star scoring

**Files:**
- Create: `src/lib/game/scoring.ts`
- Create: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1).
- Produces: `calculateScore(level, hintsUsed, commandCount): { score: number; stars: number }` — consumed by Task 8 (`game.ts`'s `completeLevel`).

- [ ] **Step 1: Write the failing tests**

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
    category: 'basics',
    initialState: { stages: [] },
    objectives: [{ description: 'do thing', check: { type: 'pipelineSucceeded' } }],
    hints: ['hint1', 'hint2'],
    maxCommands: 5,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star when hints were used and commandCount exceeds maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 2, 10)
    expect(stars).toBe(1)
    expect(score).toBeGreaterThan(0)
  })

  it('gives 2 stars for no hints, even over maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars for no hints and at or under maxCommands', () => {
    expect(calculateScore(testLevel(), 0, 3).stars).toBe(3)
    expect(calculateScore(testLevel(), 0, 5).stars).toBe(3)
  })

  it('does not give 3 stars if hints were used, even under maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 1, 3)
    expect(stars).toBe(2)
  })

  it('treats a missing maxCommands as never qualifying for the 3-star bonus', () => {
    const level = testLevel({ maxCommands: undefined })
    const { stars } = calculateScore(level, 0, 1)
    expect(stars).toBe(2)
  })

  it('the no-hints multiplier raises score vs using hints', () => {
    const withHints = calculateScore(testLevel(), 1, 10)
    const noHints = calculateScore(testLevel(), 0, 10)
    expect(noHints.score).toBeGreaterThan(withHints.score)
  })

  it('the under-budget multiplier raises score further', () => {
    const overBudget = calculateScore(testLevel(), 0, 10)
    const underBudget = calculateScore(testLevel(), 0, 3)
    expect(underBudget.score).toBeGreaterThan(overBudget.score)
  })

  it('score is a positive integer', () => {
    const { score } = calculateScore(testLevel(), 0, 3)
    expect(Number.isInteger(score)).toBe(true)
    expect(score).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./scoring` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/scoring.ts`**

```ts
import type { Level } from './objectives'

const BASE_SCORE = 100
const NO_HINTS_MULTIPLIER = 1.5
const UNDER_BUDGET_MULTIPLIER = 1.3

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = 1
  let multiplier = 1

  const noHints = hintsUsed === 0
  const underBudget = level.maxCommands !== undefined && commandCount <= level.maxCommands

  if (noHints) {
    stars = 2
    multiplier *= NO_HINTS_MULTIPLIER
  }

  if (underBudget) {
    if (noHints) stars = 3
    multiplier *= UNDER_BUDGET_MULTIPLIER
  }

  const score = Math.round(BASE_SCORE * multiplier)
  return { score, stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `scoring` tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add star scoring based on hints used and command budget"
```

---

## Task 7: Player save store (stats, progress, `localStorage` persistence)

**Files:**
- Modify: `package.json` (add `jsdom` devDependency)
- Modify: `vitest.config.ts` (set `environment: 'jsdom'`)
- Create: `src/lib/stores/player.ts`
- Create: `src/lib/stores/player.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1), `PlayerStats` from `../gamification/achievements` (Task 5).
- Produces: `PlayerSave` type; `playerSave` (writable store); `updateLevelProgress`, `incrementPipelinesTriggered`, `incrementApprovalsGranted`, `incrementRetriesUsed`, `incrementCancelsUsed`, `setHasSeenOnboarding`, `saveProgress`, `loadProgress` — consumed by Task 8 (`game.ts`), Task 11 (`LevelSelect.svelte`), Task 12 (`Onboarding.svelte`/`+layout.svelte`).

`player.test.ts` needs a real `localStorage`, and the current `vitest.config.ts` doesn't set an `environment`, so it defaults to Node (no `localStorage` global). This task adds `jsdom` as a **dev**-only dependency (same version already used by the sibling `oh-my-kube` project) and switches the test environment — verified against the existing 49 tests **before** writing anything new, so a broken environment change can't hide inside this task's own new tests.

- [ ] **Step 1: Modify `package.json`** (add `jsdom` to `devDependencies`)

```json
{
  "name": "oh-my-pipeline",
  "version": "0.1.0",
  "description": "Aprendé CI/CD jugando — tercer juego del ecosistema oh-my-devops",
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

- [ ] **Step 2: Modify `vitest.config.ts`**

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
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm install
```

Expected: installs cleanly, `jsdom` appears in `pnpm-lock.yaml`.

- [ ] **Step 4: Run the full test suite to confirm the environment switch alone doesn't break anything**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — same tests as before this task (49 at the start of this task), all still green under `jsdom`.

- [ ] **Step 5: Write the failing tests**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementPipelinesTriggered,
  incrementApprovalsGranted,
  incrementRetriesUsed,
  incrementCancelsUsed,
  setHasSeenOnboarding,
  saveProgress,
  loadProgress,
} from './player'

const STORAGE_KEY = 'oh-my-pipeline-save'

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { pipelinesTriggered: 0, approvalsGranted: 0, retriesUsed: 0, cancelsUsed: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(resetPlayerSave)

  it('starts with no levels, no achievements, and zeroed stats', () => {
    const p = get(playerSave)
    expect(p.levels).toEqual({})
    expect(p.achievements).toEqual([])
    expect(p.totalScore).toBe(0)
    expect(p.stats).toEqual({ pipelinesTriggered: 0, approvalsGranted: 0, retriesUsed: 0, cancelsUsed: 0 })
    expect(p.hasSeenOnboarding).toBe(false)
  })
})

describe('updateLevelProgress', () => {
  beforeEach(resetPlayerSave)

  it('stores progress for a new level', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
  })

  it('recomputes totalScore as 100 per star across all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).totalScore).toBe(500)
  })

  it('merges with an existing entry, keeping the best result seen so far', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })

    const merged = get(playerSave).levels['basics-01']
    expect(merged.stars).toBe(3)
    expect(merged.bestCommands).toBe(2)
    expect(merged.hintsUsed).toBe(0)
  })

  it('keeps completed true once a level has ever been completed', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })
})

describe('stat incrementers', () => {
  beforeEach(resetPlayerSave)

  it('incrementPipelinesTriggered adds one to stats.pipelinesTriggered', () => {
    incrementPipelinesTriggered()
    incrementPipelinesTriggered()
    expect(get(playerSave).stats.pipelinesTriggered).toBe(2)
  })

  it('incrementApprovalsGranted adds one to stats.approvalsGranted', () => {
    incrementApprovalsGranted()
    expect(get(playerSave).stats.approvalsGranted).toBe(1)
  })

  it('incrementRetriesUsed adds one to stats.retriesUsed', () => {
    incrementRetriesUsed()
    expect(get(playerSave).stats.retriesUsed).toBe(1)
  })

  it('incrementCancelsUsed adds one to stats.cancelsUsed', () => {
    incrementCancelsUsed()
    expect(get(playerSave).stats.cancelsUsed).toBe(1)
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(resetPlayerSave)
  afterEach(() => localStorage.removeItem(STORAGE_KEY))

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

describe('saveProgress / loadProgress', () => {
  beforeEach(resetPlayerSave)
  afterEach(() => localStorage.removeItem(STORAGE_KEY))

  it('round-trips the current state through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    saveProgress()

    resetPlayerSave()
    expect(get(playerSave).levels).toEqual({})

    loadProgress()
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
  })

  it('fills in defaults for fields missing from an older save', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ levels: {}, stats: { pipelinesTriggered: 4 } }))

    loadProgress()

    const p = get(playerSave)
    expect(p.stats.pipelinesTriggered).toBe(4)
    expect(p.stats.cancelsUsed).toBe(0)
    expect(p.hasSeenOnboarding).toBe(false)
    expect(p.achievements).toEqual([])
  })

  it('keeps the current state when localStorage is empty', () => {
    updateLevelProgress('basics-02', { completed: true, stars: 1, hintsUsed: 0 })
    loadProgress()
    expect(get(playerSave).levels['basics-02']).toBeDefined()
  })

  it('keeps the current state when localStorage holds corrupted JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    updateLevelProgress('basics-03', { completed: true, stars: 1, hintsUsed: 0 })

    loadProgress()

    expect(get(playerSave).levels['basics-03']).toBeDefined()
  })
})
```

- [ ] **Step 6: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `./player` module does not exist yet.

- [ ] **Step 7: Create `src/lib/stores/player.ts`**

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

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { pipelinesTriggered: 0, approvalsGranted: 0, retriesUsed: 0, cancelsUsed: 0 },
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

export function incrementPipelinesTriggered(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, pipelinesTriggered: $p.stats.pipelinesTriggered + 1 },
  }))
}

export function incrementApprovalsGranted(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, approvalsGranted: $p.stats.approvalsGranted + 1 },
  }))
}

export function incrementRetriesUsed(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, retriesUsed: $p.stats.retriesUsed + 1 },
  }))
}

export function incrementCancelsUsed(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, cancelsUsed: $p.stats.cancelsUsed + 1 },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveProgress()
}

const STORAGE_KEY = 'oh-my-pipeline-save'

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function saveProgress(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

export function loadProgress(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return
  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data — keep whatever is currently in the store
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `player` tests green, plus every earlier test still passing.

- [ ] **Step 9: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add package.json pnpm-lock.yaml vitest.config.ts src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player save store with stats, progress, and localStorage persistence"
```

---

## Task 8: Extend the game store (hints, scoring, stat wiring, `completeLevel`)

**Files:**
- Modify: `src/lib/stores/game.ts`
- Modify: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `calculateScore` from `../game/scoring` (Task 6); `updateLevelProgress`, `saveProgress`, `incrementPipelinesTriggered`, `incrementApprovalsGranted`, `incrementRetriesUsed`, `incrementCancelsUsed` from `./player` (Task 7).
- Produces: extended `GameState` (`commandCount`, `hintsUsed`, `hintsRevealed`), extended `GameScreen` (adds `'onboarding'`), `revealHint(): string | null`, `completeLevel(): { score: number; stars: number } | null` — consumed by Task 12 (`+layout.svelte`/`Onboarding.svelte`) and Task 13 (`Game.svelte`).

- [ ] **Step 1: Write the failing tests**

Replace `src/lib/stores/game.test.ts` in full:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, revealHint, completeLevel, setScreen } from './game'
import { pipelineState } from './pipeline'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      stages: [{ name: 'build', status: 'pending', logs: ['ok'], requiresApproval: false, willFailOnce: false }],
    },
    objectives: [{ description: 'succeed', check: { type: 'pipelineSucceeded' } }],
    hints: ['first hint', 'second hint'],
    maxCommands: 1,
    ...overrides,
  }
}

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { pipelinesTriggered: 0, approvalsGranted: 0, retriesUsed: 0, cancelsUsed: 0 },
    hasSeenOnboarding: false,
  })
}

describe('startLevel', () => {
  beforeEach(resetPlayerSave)

  it('resets pipeline state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('pipeline trigger')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        stages: [{ name: 'deploy', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false }],
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(gameState).hintsRevealed).toBe(0)
    expect(get(pipelineState).stages[0].name).toBe('deploy')
    expect(get(pipelineState).stages[0].status).toBe('pending')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('pipeline trigger')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('pipeline logs nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('pipeline status')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('status')
  })

  it('increments commandCount on every parsed command, error or not', () => {
    executeCommand('pipeline logs nope')
    executeCommand('pipeline status')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('does not increment commandCount for unparseable input', () => {
    executeCommand('not a real command')
    expect(get(gameState).commandCount).toBe(0)
  })

  it('handles the clear builtin without touching pipeline state', () => {
    const before = get(pipelineState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(pipelineState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })

  it('increments stats.pipelinesTriggered on a successful trigger', () => {
    executeCommand('pipeline trigger')
    expect(get(playerSave).stats.pipelinesTriggered).toBe(1)
  })

  it('does not increment stats.pipelinesTriggered on a failed trigger', () => {
    executeCommand('pipeline trigger') // succeeds, single stage resolves
    executeCommand('pipeline trigger') // pipeline already finished -> errors
    expect(get(playerSave).stats.pipelinesTriggered).toBe(1)
  })

  it('increments stats.approvalsGranted on a successful approve', () => {
    startLevel(testLevel({
      id: 'gate-level',
      initialState: {
        stages: [{ name: 'deploy', status: 'pending', logs: [], requiresApproval: true, willFailOnce: false }],
      },
    }))
    executeCommand('pipeline trigger')
    executeCommand('pipeline approve')
    expect(get(playerSave).stats.approvalsGranted).toBe(1)
  })

  it('increments stats.retriesUsed on a successful retry', () => {
    startLevel(testLevel({
      id: 'retry-level',
      initialState: {
        stages: [{ name: 'test', status: 'pending', logs: [], requiresApproval: false, willFailOnce: true }],
      },
    }))
    executeCommand('pipeline trigger')
    executeCommand('pipeline retry test')
    expect(get(playerSave).stats.retriesUsed).toBe(1)
  })

  it('increments stats.cancelsUsed on a successful cancel', () => {
    executeCommand('pipeline cancel')
    expect(get(playerSave).stats.cancelsUsed).toBe(1)
  })

  it('does not increment stats.cancelsUsed when there is nothing left to cancel', () => {
    executeCommand('pipeline cancel') // cancels the only (pending) stage
    executeCommand('pipeline cancel') // nothing cancellable left -> errors
    expect(get(playerSave).stats.cancelsUsed).toBe(1)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('returns hints in order and increments hintsRevealed/hintsUsed', () => {
    expect(revealHint()).toBe('first hint')
    expect(get(gameState).hintsRevealed).toBe(1)
    expect(get(gameState).hintsUsed).toBe(1)

    expect(revealHint()).toBe('second hint')
    expect(get(gameState).hintsRevealed).toBe(2)
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    revealHint()
    revealHint()
    expect(revealHint()).toBeNull()
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null when there is no current level', () => {
    gameState.update((g) => ({ ...g, currentLevel: null }))
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('returns null when the level is not yet complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('returns a score/stars result and records progress once objectives are met', () => {
    executeCommand('pipeline trigger')

    const result = completeLevel()

    expect(result).not.toBeNull()
    expect(result?.stars).toBeGreaterThanOrEqual(1)
    expect(get(playerSave).levels['test-level'].completed).toBe(true)
    expect(get(playerSave).levels['test-level'].stars).toBe(result?.stars)
  })

  it('persists progress to localStorage', () => {
    executeCommand('pipeline trigger')
    completeLevel()

    const raw = localStorage.getItem('oh-my-pipeline-save')
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).levels['test-level'].completed).toBe(true)
  })
})

describe('setScreen', () => {
  beforeEach(resetPlayerSave)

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
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `revealHint`/`completeLevel` don't exist yet, `commandCount`/`hintsUsed`/`hintsRevealed` aren't on `GameState`, `'onboarding'` isn't a valid `GameScreen`, and `stats.*` never move because nothing in `executeCommand` touches `player.ts` yet.

- [ ] **Step 3: Modify `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand, PipelineVerb } from '../engine/resources'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { pipelineState, resetPipelineState } from './pipeline'
import {
  updateLevelProgress,
  saveProgress,
  incrementPipelinesTriggered,
  incrementApprovalsGranted,
  incrementRetriesUsed,
  incrementCancelsUsed,
} from './player'

export type GameScreen = 'select' | 'game' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  commandCount: number
  hintsUsed: number
  hintsRevealed: number
  objectiveResults: boolean[]
  completed: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  commandCount: 0,
  hintsUsed: 0,
  hintsRevealed: 0,
  objectiveResults: [],
  completed: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetPipelineState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

const STAT_INCREMENTERS: Partial<Record<PipelineVerb, () => void>> = {
  trigger: incrementPipelinesTriggered,
  approve: incrementApprovalsGranted,
  retry: incrementRetriesUsed,
  cancel: incrementCancelsUsed,
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(pipelineState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(pipelineState)
  const result = applyCommand(state, cmd)
  pipelineState.set(result.state)

  if (!result.error) {
    STAT_INCREMENTERS[cmd.verb]?.()
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return {
      ...g,
      ranCommands,
      commandCount: g.commandCount + 1,
      objectiveResults,
      completed: objectiveResults.every(Boolean),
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

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || !$g.completed) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  saveProgress()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `game` store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/stores/game.ts src/lib/stores/game.test.ts
git commit -m "feat: wire hints, scoring, and player stats into the game store"
```

---

## Task 9: Level unlock rule (challenges locked until basics complete)

**Files:**
- Modify: `src/lib/game/levelManager.ts`
- Modify: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `Level`, `LevelProgress` from `./objectives` (Task 1).
- Produces: `areAllBasicsComplete(levels, progress): boolean`, `isLevelUnlocked(level, levels, progress): boolean` — consumed by Task 10 (integration test) and Task 11 (`LevelSelect.svelte`).

Both functions take `levels: Level[]` as an explicit parameter rather than reading `getAllLevels()` internally (see spec Decision 6) — this keeps them pure and avoids depending on the shared, never-reset `LEVEL_REGISTRY` module singleton across tests.

- [ ] **Step 1: Add the failing tests to `src/lib/game/levelManager.test.ts`**

Append this new `describe` block at the end of the file:

```ts
describe('level unlocking', () => {
  function basicsLevel(id: string): Level {
    return {
      id,
      title: id,
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
  }

  function challengeLevel(id: string): Level {
    return {
      id,
      title: id,
      description: '',
      category: 'challenges',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
  }

  it('basics levels are always unlocked, regardless of progress', () => {
    const levels = [basicsLevel('b1')]
    expect(isLevelUnlocked(levels[0], levels, {})).toBe(true)
  })

  it('challenges are locked when no basics are completed', () => {
    const levels = [basicsLevel('b1'), challengeLevel('c1')]
    expect(isLevelUnlocked(levels[1], levels, {})).toBe(false)
  })

  it('challenges are locked when only some basics are completed', () => {
    const levels = [basicsLevel('b1'), basicsLevel('b2'), challengeLevel('c1')]
    const progress = { b1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(levels[2], levels, progress)).toBe(false)
  })

  it('challenges unlock once every basics level is completed', () => {
    const levels = [basicsLevel('b1'), basicsLevel('b2'), challengeLevel('c1')]
    const progress = {
      b1: { completed: true, stars: 1, hintsUsed: 0 },
      b2: { completed: true, stars: 2, hintsUsed: 1 },
    }
    expect(isLevelUnlocked(levels[2], levels, progress)).toBe(true)
  })

  it('areAllBasicsComplete is false when there are no basics levels at all', () => {
    expect(areAllBasicsComplete([], {})).toBe(false)
  })

  it('areAllBasicsComplete ignores challenges levels when checking completion', () => {
    const levels = [basicsLevel('b1'), challengeLevel('c1')]
    const progress = { b1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areAllBasicsComplete(levels, progress)).toBe(true)
  })
})
```

Update the import line at the top of the file to also pull in the two new functions:

```ts
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels, areAllBasicsComplete, isLevelUnlocked } from './levelManager'
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — `areAllBasicsComplete`/`isLevelUnlocked` don't exist yet.

- [ ] **Step 3: Modify `src/lib/game/levelManager.ts`**

```ts
import type { PipelineState, ParsedCommand } from '../engine/resources'
import type { Level, LevelProgress, ObjectiveCheck } from './objectives'
import { assertValidLevel } from './levelValidation'

export function checkObjective(
  check: ObjectiveCheck,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'stageStatus': {
      const stage = state.stages.find((s) => s.name === check.stage)
      return stage?.status === check.status
    }
    case 'pipelineSucceeded':
      return state.stages.length > 0 && state.stages.every((s) => s.status === 'success')
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.stage || cmd.stage === check.stage),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: unknown, sourceLabel = 'level'): void {
  const validated = assertValidLevel(level, sourceLabel)
  LEVEL_REGISTRY[validated.id] = validated
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}

export function areAllBasicsComplete(
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const basics = levels.filter((l) => l.category === 'basics')
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function isLevelUnlocked(
  level: Level,
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (level.category !== 'challenges') return true
  return areAllBasicsComplete(levels, progress)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — all `level unlocking` tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add category-based level unlock rule (challenges need all basics done)"
```

---

## Task 10: 4 new `challenges` levels

**Files:**
- Create: `src/levels/challenges-01.json`
- Create: `src/levels/challenges-02.json`
- Create: `src/levels/challenges-03.json`
- Create: `src/levels/challenges-04.json`
- Modify: `src/levels/index.ts`
- Modify: `src/levels/index.test.ts`

**Interfaces:**
- Consumes: `registerLevel` (Task 3), `isLevelUnlocked` (Task 9).
- Produces: `registerAllLevels()` now registers 8 levels total.

Every solution below was traced command-by-command against the real `simulator.ts`/`parser.ts` before being written here (not just inferred by hand) — see spec Decision 5 for why `challenges-03` is a "trigger, hit a risky gate, then cancel" flow rather than a literal cancel-then-resume (the engine makes a full cancel terminal).

- [ ] **Step 1: Modify `src/levels/index.test.ts` first (RED)** — declares the 8-level shape and the 4 new solutions before the JSON files exist

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, isLevelUnlocked } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { PipelineState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['pipeline trigger'],
  'basics-02': ['pipeline trigger', 'pipeline logs test', 'pipeline retry test'],
  'basics-03': ['pipeline trigger', 'pipeline approve'],
  'basics-04': ['pipeline cancel'],
  'challenges-01': [
    'pipeline trigger',
    'pipeline logs test',
    'pipeline retry test',
    'pipeline logs deploy',
    'pipeline retry deploy',
  ],
  'challenges-02': ['pipeline trigger', 'pipeline approve', 'pipeline approve'],
  'challenges-03': ['pipeline trigger', 'pipeline logs deploy', 'pipeline cancel'],
  'challenges-04': [
    'pipeline trigger',
    'pipeline logs test',
    'pipeline retry test',
    'pipeline approve',
    'pipeline logs deploy',
    'pipeline retry deploy',
  ],
}

describe('level content', () => {
  it('registers exactly 8 levels', () => {
    expect(getAllLevels().length).toBe(8)
  })

  it('registers exactly 4 basics and 4 challenges levels', () => {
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
      let state: PipelineState = level.initialState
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

    it(`${level.id}'s solution fits within its own maxCommands`, () => {
      if (level.maxCommands === undefined) return
      expect(SOLUTIONS[level.id].length).toBeLessThanOrEqual(level.maxCommands)
    })
  }
})

describe('challenges are locked until every basics level is complete', () => {
  const levels = getAllLevels()
  const anyChallenge = levels.find((l) => l.category === 'challenges')!

  it('is locked with no progress at all', () => {
    expect(isLevelUnlocked(anyChallenge, levels, {})).toBe(false)
  })

  it('unlocks once all 4 basics levels are completed', () => {
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-03': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-04': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(anyChallenge, levels, progress)).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: FAIL — only 4 levels are registered so far (`registerAllLevels()` in the still-unmodified `index.ts` only knows about the 4 `basics-*.json` files); the "registers exactly 8 levels" and "4 basics and 4 challenges" assertions fail.

- [ ] **Step 3: Create `src/levels/challenges-01.json`** ("Fallos en cadena" — cascading stage failures needing a fix + retry)

```json
{
  "id": "challenges-01",
  "title": "Fallos en cadena",
  "description": "Test y deploy vienen fallando en este pipeline. Investigá cada fallo y reintentalos en orden.",
  "category": "challenges",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "FAILED: se agotó el timeout de un test de integración"], "requiresApproval": false, "willFailOnce": true },
      { "name": "deploy", "status": "pending", "logs": ["Deploying to production...", "FAILED: connection refused al servidor de destino"], "requiresApproval": false, "willFailOnce": true }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": [
    "Probá pipeline trigger",
    "Cuando test falle, mirá pipeline logs test y después pipeline retry test",
    "El deploy también va a fallar la primera vez — mismo patrón: logs y retry"
  ],
  "maxCommands": 6
}
```

- [ ] **Step 4: Create `src/levels/challenges-02.json`** ("Doble aprobación" — approval-gate scenario with two gates)

```json
{
  "id": "challenges-02",
  "title": "Doble aprobación",
  "description": "Este pipeline tiene dos gates de aprobación manual antes de llegar a producción.",
  "category": "challenges",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "security-scan", "status": "pending", "logs": ["Escaneando dependencias...", "Esperando aprobación de seguridad"], "requiresApproval": true, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Esperando aprobación de release...", "Deploy succeeded"], "requiresApproval": true, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": [
    "Probá pipeline trigger",
    "Vas a necesitar pipeline approve más de una vez — cada gate se aprueba por separado"
  ],
  "maxCommands": 4
}
```

- [ ] **Step 5: Create `src/levels/challenges-03.json`** ("Frenar a tiempo" — the cancel-flow level, adapted to the engine's terminal-cancel constraint per spec Decision 5)

```json
{
  "id": "challenges-03",
  "title": "Frenar a tiempo",
  "description": "El deploy quedó esperando tu aprobación. Antes de aprobar, revisá los logs — algo no está bien.",
  "category": "challenges",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Esperando aprobación...", "ADVERTENCIA: este release todavía depende de una feature flag que no está activada en producción"], "requiresApproval": true, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Cancelá el deploy antes de que rompa producción", "check": { "type": "stageStatus", "stage": "deploy", "status": "cancelled" } }
  ],
  "hints": [
    "Probá pipeline trigger",
    "Antes de aprobar, mirá pipeline logs deploy",
    "Esta vez, la jugada correcta es pipeline cancel"
  ],
  "maxCommands": 4
}
```

- [ ] **Step 6: Create `src/levels/challenges-04.json`** ("El release completo" — capstone combining all three mechanisms)

```json
{
  "id": "challenges-04",
  "title": "El release completo",
  "description": "Un pipeline con todo lo que aprendiste: un fallo, un gate de aprobación y otro fallo más antes de llegar a producción.",
  "category": "challenges",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "FAILED: se agotó el timeout de un test de integración"], "requiresApproval": false, "willFailOnce": true },
      { "name": "security-scan", "status": "pending", "logs": ["Escaneando dependencias...", "Esperando aprobación de seguridad"], "requiresApproval": true, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Deploying to production...", "FAILED: connection refused al servidor de destino"], "requiresApproval": false, "willFailOnce": true }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": [
    "Probá pipeline trigger",
    "Vas a necesitar retry para el fallo de test, approve para el scan de seguridad, y retry de nuevo para el fallo de deploy"
  ],
  "maxCommands": 7
}
```

- [ ] **Step 7: Modify `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'
import challenges01 from './challenges-01.json'
import challenges02 from './challenges-02.json'
import challenges03 from './challenges-03.json'
import challenges04 from './challenges-04.json'

const LEVEL_SOURCES: Array<[unknown, string]> = [
  [basics01, 'basics-01.json'],
  [basics02, 'basics-02.json'],
  [basics03, 'basics-03.json'],
  [basics04, 'basics-04.json'],
  [challenges01, 'challenges-01.json'],
  [challenges02, 'challenges-02.json'],
  [challenges03, 'challenges-03.json'],
  [challenges04, 'challenges-04.json'],
]

export function registerAllLevels(): void {
  for (const [level, sourceLabel] of LEVEL_SOURCES) {
    registerLevel(level, sourceLabel)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: PASS — 8 levels registered (4 `basics` + 4 `challenges`), all 8 solutions verified against the real simulator, unlock rule confirmed end-to-end, plus every earlier test still passing.

- [ ] **Step 9: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/levels/challenges-01.json src/levels/challenges-02.json src/levels/challenges-03.json src/levels/challenges-04.json src/levels/index.ts src/levels/index.test.ts
git commit -m "feat: add 4 challenges levels (cascading failures, double approval, cancel, capstone)"
```

---

## Task 11: `LevelSelect.svelte` — lock icon, stars, achievements panel

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- Consumes: `getAllLevels`, `isLevelUnlocked` from `../lib/game/levelManager` (Tasks 3, 9); `getAllAchievements`, `checkAchievements` from `../lib/gamification/achievements` (Task 5); `playerSave` from `../lib/stores/player` (Task 7); `startLevel` from `../lib/stores/game` (existing).

No dedicated test file — leaf UI, same convention already established in the MVP. Verified with `svelte-check` + a full test-suite run (no test count change expected).

- [ ] **Step 1: Modify `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels, isLevelUnlocked } from '../lib/game/levelManager'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  let unlockedIds = $derived(
    new Set(levels.filter((l) => isLevelUnlocked(l, levels, $playerSave.levels)).map((l) => l.id)),
  )
  let earnedAchievements = $derived(
    checkAchievements($playerSave.levels, $playerSave.stats, levels.length),
  )

  function onSelect(level: (typeof levels)[number]) {
    if (unlockedIds.has(level.id)) startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-pipeline</h1>
  <p>Elegí un nivel para empezar</p>

  <ul>
    {#each levels as level (level.id)}
      {@const progress = $playerSave.levels[level.id]}
      {@const unlocked = unlockedIds.has(level.id)}
      <li>
        <button
          class="level-card"
          class:locked={!unlocked}
          class:challenges={level.category === 'challenges'}
          onclick={() => onSelect(level)}
          disabled={!unlocked}
        >
          <span class="info">
            <span class="title">{level.title}</span>
            <span class="desc">{level.description}</span>
          </span>
          {#if progress?.completed}
            <span class="stars">{'★'.repeat(progress.stars)}{'☆'.repeat(3 - progress.stars)}</span>
          {/if}
          {#if !unlocked}<span class="lock">🔒</span>{/if}
        </button>
      </li>
    {/each}
  </ul>

  {#if levels.some((l) => l.category === 'challenges' && !unlockedIds.has(l.id))}
    <p class="unlock-hint">🔒 Completá los 4 niveles básicos para desbloquear los challenges</p>
  {/if}

  <details class="achievements">
    <summary>🏆 Logros ({earnedAchievements.length}/{allAchievements.length})</summary>
    <ul class="achievement-list">
      {#each allAchievements as achievement}
        {@const earned = earnedAchievements.includes(achievement.id)}
        <li class:earned>
          <span class="icon">{earned ? '🏆' : '🔒'}</span>
          <span class="achievement-info">
            <span class="name">{achievement.title}</span>
            <span class="achievement-desc">{achievement.description}</span>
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

  .level-card {
    width: 100%;
    text-align: left;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px 16px;
    color: var(--text);
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .level-card:hover:not(.locked) { border-color: var(--blue); }

  .level-card.challenges { border-left: 3px solid var(--purple); }

  .level-card.locked { opacity: 0.45; cursor: not-allowed; }

  .info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { color: var(--yellow); font-size: 14px; flex-shrink: 0; }

  .lock { font-size: 14px; flex-shrink: 0; }

  .unlock-hint {
    max-width: 480px;
    color: var(--text-muted);
    font-size: 13px;
    text-align: center;
    margin-top: 4px;
  }

  .achievements {
    width: 100%;
    max-width: 480px;
    margin-top: 16px;
    color: var(--text-muted);
  }

  .achievements summary {
    cursor: pointer;
    padding: 8px 0;
    font-size: 14px;
  }

  .achievement-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
  }

  .achievement-list li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 6px;
    opacity: 0.5;
  }

  .achievement-list li.earned {
    opacity: 1;
    border-color: var(--yellow);
  }

  .icon { font-size: 18px; flex-shrink: 0; }

  .achievement-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name { font-weight: 600; font-size: 13px; color: var(--text); }

  .achievement-desc { font-size: 12px; }
</style>
```

- [ ] **Step 2: Run the full test suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
pnpm check
```

Expected: `pnpm test` shows the same test count as after Task 10 (no new tests — leaf UI). `pnpm check` shows `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/screens/LevelSelect.svelte
git commit -m "feat: show stars, lock state, and an achievements panel in LevelSelect"
```

---

## Task 12: One-time onboarding overlay

**Files:**
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+layout.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `setScreen` from `../lib/stores/game` (Task 8); `setHasSeenOnboarding`, `loadProgress`, `playerSave` from `../lib/stores/player` (Task 7); `registerAllLevels` from `../levels` (Task 10).

No dedicated test file for the two `.svelte` files — leaf UI, same convention as the rest of the screens. The `'onboarding'` screen transition itself is already covered by Task 8's `game.test.ts` (`setScreen` "accepts the onboarding screen").

- [ ] **Step 1: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es CI/CD?',
      body: 'CI/CD (Integración y Despliegue Continuos) es la práctica de automatizar el camino que recorre el código desde que se escribe hasta que llega a producción. Un pipeline es esa cadena de pasos automáticos: compilar, testear y desplegar.',
      icon: '🔄',
    },
    {
      title: '¿Qué es un pipeline?',
      body: 'Un pipeline se organiza en stages (etapas) que corren en orden — por ejemplo build → test → deploy. Si una etapa falla, las siguientes no arrancan hasta que se resuelva. Algunas etapas necesitan aprobación manual antes de continuar, algo típico antes de tocar producción.',
      icon: '🚦',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Escribís comandos en la terminal de abajo. Todos empiezan con "pipeline". Mirá el panel de stages para ver el estado de cada etapa en vivo.',
      icon: '⌨️',
      tips: [
        'pipeline trigger dispara la ejecución',
        'pipeline status / pipeline logs <stage> para investigar',
        'pipeline retry <stage> y pipeline approve resuelven fallos y aprobaciones',
        'pipeline cancel frena todo lo que esté en curso',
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

- [ ] **Step 2: Modify `src/routes/+layout.svelte`**

```svelte
<script lang="ts">
  import '../app.css'
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { registerAllLevels } from '../levels'
  import { loadProgress, playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  onMount(() => {
    loadProgress()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
```

- [ ] **Step 3: Modify `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { gameState } from '../lib/stores/game'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
  import Onboarding from '../screens/Onboarding.svelte'
</script>

{#if $gameState.screen === 'onboarding'}
  <Onboarding />
{:else if $gameState.screen === 'game'}
  <Game />
{:else}
  <LevelSelect />
{/if}
```

- [ ] **Step 4: Run the full test suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
pnpm check
```

Expected: `pnpm test` same count as after Task 11. `pnpm check` shows `0 ERRORS 0 WARNINGS`.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/screens/Onboarding.svelte src/routes/+layout.svelte src/routes/+page.svelte
git commit -m "feat: add one-time onboarding overlay"
```

---

## Task 13: `Game.svelte` — incremental hints and score/stars on completion

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `revealHint`, `completeLevel`, `isLevelComplete` from `../lib/stores/game` (Task 8).

No dedicated test file — leaf UI, same convention as the rest of the screens. `revealHint`/`completeLevel` themselves are already fully covered by Task 8's `game.test.ts`.

- [ ] **Step 1: Modify `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import StagePanel from '../components/StagePanel.svelte'
  import { gameState, isLevelComplete, revealHint, completeLevel, setScreen } from '../lib/stores/game'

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
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">{$gameState.currentLevel?.title ?? ''}</span>
  </header>

  <div class="main-area">
    <p class="description">{$gameState.currentLevel?.description ?? ''}</p>
    <StagePanel />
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
        <div class="stars-big">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</div>
        <div class="score">Puntaje: {result.score}</div>
      </div>
    {:else if $isLevelComplete}
      <p class="complete">¡Nivel completo!</p>
    {/if}

    <div class="hints">
      {#each revealedHints as hint}
        <div class="hint">💡 {hint}</div>
      {/each}
      {#if $gameState.currentLevel && $gameState.hintsRevealed < $gameState.currentLevel.hints.length}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel.hints.length})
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

  .back:hover { color: var(--text); }

  .title { font-weight: bold; font-size: 16px; }

  .main-area {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    min-height: 0;
  }

  .description { color: var(--text-muted); margin-bottom: 16px; }

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }

  .objectives li { display: flex; align-items: center; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .complete { color: var(--green); font-weight: bold; margin-top: 16px; }

  .result {
    text-align: center;
    padding: 16px;
    margin-top: 16px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  .stars-big { font-size: 28px; color: var(--yellow); letter-spacing: 4px; }

  .score { font-size: 16px; margin-top: 6px; color: var(--text); font-family: monospace; }

  .hints { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }

  .hint {
    color: var(--yellow);
    font-size: 13px;
    padding: 8px 10px;
    background: var(--bg-surface);
    border-left: 2px solid var(--yellow);
    border-radius: 0 4px 4px 0;
    line-height: 1.4;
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

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 2: Run the full test suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
pnpm check
```

Expected: `pnpm test` same count as after Task 12. `pnpm check` shows `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add src/screens/Game.svelte
git commit -m "feat: reveal hints incrementally and show score/stars on level completion"
```

---

## Task 14: Final verification and docs

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm test
```

Expected: all tests pass — engine (parser/simulator, untouched), `levelValidation`, `levelManager` (objectives, registration/validation, unlocking), `achievements`, `scoring`, `player`, `game` store, and the 8-level `levels/index.test.ts` integration suite.

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-pipeline/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-pipeline" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Modify `README.md`**

```markdown
# oh-my-pipeline

Tercer juego del ecosistema [oh-my-devops](https://github.com/) — aprendé CI/CD jugando, disparando y observando la ejecución de un pipeline.

## MVP (Fase 4)

- Motor de comandos: `pipeline trigger`, `status`, `logs`, `retry`, `approve`, `cancel`.
- Ejecución 100% síncrona y determinística — sin timers, sin `Math.random`.
- Terminal (xterm.js) + panel visual de stages, sin editor de pipelines todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-pipeline-mvp-design.md` para el diseño completo del MVP.

## Wave 1 — Progresión y enganche

- 8 niveles: 4 `basics` + 4 `challenges` (bloqueados hasta completar los 4 `basics`).
- Scoring con estrellas (1-3) según pistas usadas y comandos vs. `maxCommands`.
- 5 logros y 4 stats de jugador (`pipelinesTriggered`, `approvalsGranted`, `retriesUsed`, `cancelsUsed`).
- Progreso guardado en `localStorage` (sin Tauri).
- Onboarding de 3 pantallas, mostrado una sola vez.
- Contenido de niveles validado en runtime al registrarse (sin casts silenciosos).

Ver `docs/superpowers/specs/2026-07-16-oh-my-pipeline-wave1-progression-design.md` para el diseño completo y qué queda fuera de esta wave.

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
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git add README.md
git commit -m "docs: update README for Wave 1 (progresión y enganche)"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-pipeline
git log --oneline
git status
```

Expected: 14 new commits on top of the MVP history (spec, plan, and Tasks 1-14's commits — Task 7's `jsdom`/`vitest.config.ts` change and Task 14's README update are folded into their tasks' own commits, not separate ones), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Visual dashboard improvements to `StagePanel.svelte` (animations, live metrics, graphs) — Wave 2.
- Pipeline-authoring / live config editor — Wave 3.
- New verbs, stage types, or CI/CD concepts beyond the 4 `challenges` levels — Wave 4 (domain depth).
- Tauri, real file-based save, a settings screen, sandbox mode.
- Time-based or difficulty-based scoring bonuses — `Level` has no `timeLimit`/`difficulty` fields in this game.
- A dedicated achievement for `cancelsUsed` — tracked for symmetry with the other stats, no achievement keys off it this wave (see spec Decision 2).
- Resuming a cancelled pipeline — the engine makes `cancel` terminal by design; not touched (see spec Decision 5).
- Achievement-unlocked toast/notification — achievements surface in `LevelSelect.svelte`'s collapsible panel only, no popup at the moment they're earned.
