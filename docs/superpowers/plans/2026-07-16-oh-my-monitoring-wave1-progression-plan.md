# oh-my-monitoring Wave 1 (Progresión y enganche) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-12 modify a shared, growing set of files sequentially and MUST run in order, never in parallel** — later tasks depend on types and functions introduced by earlier ones.

**Goal:** Add progression and engagement to the existing `oh-my-monitoring` MVP (4 "basics" levels, no achievements, no save/load, no unlock rule, no onboarding): achievements (`achievements.ts`), `localStorage`-backed save/load (`player.ts`, no Tauri), 1-3 star scoring (`scoring.ts`), 4 new "challenges" levels (multi-alert triage), a `basics`-before-`challenges` unlock rule in `LevelSelect.svelte`, and a 3-screen onboarding overlay shown once. Also fixes a transversal type-safety finding: `src/levels/index.ts` currently force-casts level JSON via `as unknown as Level` with zero runtime validation — this plan replaces that with a hand-written type-guard (`validateLevel`) that fails loudly (throws + `console.error`, naming the level id and the exact field) on a malformed level.

**Architecture:** No changes to the command engine (`parser.ts`/`simulator.ts`/`monitoring.ts`) or the terminal — this wave adds a progression layer *around* the existing 5-verb `mon` engine. See `docs/superpowers/specs/2026-07-16-oh-my-monitoring-wave1-progression-design.md` for the full design and every decision's rationale.

**Reference implementation:** `oh-my-kube`'s `src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/`, `src/screens/Onboarding.svelte` — adapted to `oh-my-monitoring`'s actual engine (5 `mon` verbs, no Tauri, no time-based scoring, no per-level tutorial system).

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest (+ `jsdom` environment, added in Task 1), `pnpm`.

## Global Constraints

- **This is Wave 1 of 4 (progression/engagement only).** Do not add a visual dashboard, a live config/metric editor, or extra domain depth — those are Waves 2-4, out of scope here.
- No Tauri. `saveProgress()`/`loadProgress()` are synchronous `localStorage` calls — no try-Tauri-then-fallback dance.
- No `unlocks` graph. Only a two-way split: `challenges` levels are locked as a group until every `basics` level is `completed`.
- `PlayerSave` stays minimal for this wave: `levels`, `achievements`, `totalScore`, `stats`, `hasSeenOnboarding`. No `settings`/theme/locale, no per-level tutorial tracking (`seenConcepts`/`seenTutorials`) — not requested for this game in this wave.
- `LevelProgress` has no `bestTime` and `scoring.ts` has no time or difficulty bonus — the engine is fully synchronous/deterministic and this wave does not add a session timer.
- Every mutator in `player.ts` (including `updateLevelProgress`) calls `saveProgress()` internally. `game.ts` never calls `saveProgress()` itself.
- Prose (level titles/descriptions/objectives/hints, achievement titles/descriptions, onboarding copy) is in Spanish. Code, types, comments, identifiers are in English.
- `MonitoringState`/`PlayerSave`/`GameState` updates are always immutable (new objects, never in-place mutation).
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Add `jsdom` test environment

**Why:** `player.ts` (Task 6) reads/writes `localStorage`, which the current Node/vitest default environment doesn't provide. `oh-my-kube` solves this the same way (`environment: 'jsdom'` + a `jsdom` devDependency).

**Files:**
- Modify: `package.json` (add `jsdom` devDependency)
- Modify: `vitest.config.ts` (set `environment: 'jsdom'`, add `setupFiles`)
- Create: `src/lib/game/levelManager.test-setup.ts`

**Interfaces:**
- Produces: a test environment where `localStorage` is available and every test file starts with all levels already registered (via `registerAllLevels()`), consumed implicitly by every later test file that needs `getAllLevels().length` (achievements' `totalLevels`, unlock logic).

- [ ] **Step 1: Modify `package.json`**

```json
{
  "name": "oh-my-monitoring",
  "version": "0.1.0",
  "description": "Aprendé Monitoring / Observability jugando — sexto juego del ecosistema oh-my-devops",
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

- [ ] **Step 2: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm install
```

- [ ] **Step 3: Create `src/lib/game/levelManager.test-setup.ts`**

```ts
import { registerAllLevels } from '../../levels'

registerAllLevels()
```

- [ ] **Step 4: Modify `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/lib/game/levelManager.test-setup.ts'],
  },
})
```

- [ ] **Step 5: Run the existing test suite to confirm nothing broke**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — every test that existed before this task (parser, simulator, levelManager, level content, stores) still passes under `jsdom`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add package.json pnpm-lock.yaml vitest.config.ts src/lib/game/levelManager.test-setup.ts
git commit -m "chore: add jsdom test environment for upcoming localStorage-backed save/load"
```

---

## Task 2: Extend `objectives.ts` with progression types

**Files:**
- Modify: `src/lib/game/objectives.ts` (add `LevelCategory`, `category`/`maxCommands` on `Level`, add `LevelProgress`)
- Modify: `src/lib/game/levelManager.test.ts` (existing inline `Level` literals need the new required `category` field)

**Interfaces:**
- Produces: `LevelCategory`, extended `Level`, `LevelProgress` — consumed by every later task (`achievements.ts`, `levelValidation.ts`, `scoring.ts`, `player.ts`, the new challenge levels, `game.ts`, `LevelSelect.svelte`).

This task is types-only (no new runtime logic), so its verification step is a type-check rather than a red/green test cycle — same convention the original MVP plan used for type-only/no-test-file steps.

- [ ] **Step 1: Modify `src/lib/game/objectives.ts`**

```ts
import type { MonitoringState, MonVerb, AlertStatus } from '../engine/monitoring'

export type LevelCategory = 'basics' | 'challenges'

export type ObjectiveCheck =
  | { type: 'commandRan'; verb: MonVerb; name?: string }
  | { type: 'alertStatus'; name: string; status: AlertStatus }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: MonitoringState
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

- [ ] **Step 2: Modify `src/lib/game/levelManager.test.ts`** (add the new required `category` field to its inline `Level` literals — everything else in this file is unchanged)

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { MonitoringState, ParsedCommand, AlertRule } from '../engine/monitoring'
import type { Level } from './objectives'

function alertRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing', ...overrides }
}

describe('checkObjective', () => {
  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'logs', name: 'checkout' }]
    const state: MonitoringState = { metrics: {}, alerts: {}, logs: [] }
    expect(checkObjective({ type: 'commandRan', verb: 'logs' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'checkout' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'auth' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'ack' }, state, ranCommands)).toBe(false)
  })

  it('alertStatus matches a rule in the expected status', () => {
    const state: MonitoringState = { metrics: {}, alerts: { high_cpu: alertRule({ status: 'firing' }) }, logs: [] }
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'firing' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'acked' }, state, [])).toBe(false)
  })

  it('alertStatus is false when the rule does not exist', () => {
    const state: MonitoringState = { metrics: {}, alerts: {}, logs: [] }
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'firing' }, state, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: { metrics: {}, alerts: { high_cpu: alertRule({ status: 'firing' }) }, logs: [] },
      objectives: [
        { description: 'a', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } },
        { description: 'b', check: { type: 'alertStatus', name: 'high_cpu', status: 'acked' } },
      ],
      hints: [],
    }
    const state = level.initialState
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test', title: 'RT', description: '', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] }, objectives: [], hints: [],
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
      initialState: { metrics: {}, alerts: {}, logs: [] }, objectives: [], hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to confirm they still pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS. (`pnpm check` is intentionally deferred to Task 8 — `src/lib/stores/game.test.ts` still builds `Level` literals missing the new `category` field until Task 8 rewrites that file. `vitest` doesn't enforce TypeScript's structural typing at runtime, so this doesn't fail `pnpm test`.)

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/game/objectives.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add category, maxCommands and LevelProgress to the Level shape"
```

---

## Task 3: Achievements

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Test: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 2).
- Produces: `PlayerStats`, `Achievement`, `checkAchievements(progress, stats, totalLevels = 8): string[]`, `getAllAchievements(): Achievement[]` — consumed by `player.ts` (Task 6) and `LevelSelect.svelte` (Task 9).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0, ...overrides }
}

describe('checkAchievements', () => {
  it('awards "first-alert" when at least one alert rule has been created', () => {
    expect(checkAchievements({}, stats({ alertsCreated: 1 }))).toContain('first-alert')
  })

  it('does not award "first-alert" with zero alerts created', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-alert')
  })

  it('awards "first-ack" when at least one alert has been acknowledged', () => {
    expect(checkAchievements({}, stats({ alertsAcked: 1 }))).toContain('first-ack')
  })

  it('does not award "first-ack" with zero acks', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-ack')
  })

  it('awards "metric-watcher" when metrics have been checked 10+ times', () => {
    expect(checkAchievements({}, stats({ metricsChecked: 10 }))).toContain('metric-watcher')
  })

  it('does not award "metric-watcher" under the threshold', () => {
    expect(checkAchievements({}, stats({ metricsChecked: 9 }))).not.toContain('metric-watcher')
  })

  it('awards "all-levels" when every level is completed', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).toContain('all-levels')
  })

  it('does not award "all-levels" when a level is missing', () => {
    const progress: Record<string, LevelProgress> = { 'level-1': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('all-levels')
  })

  it('awards "perfectionist" when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).toContain('perfectionist')
  })

  it('does not award "perfectionist" when only some levels have 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'level-1': { completed: true, stars: 3, hintsUsed: 0 },
      'level-2': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('perfectionist')
  })

  it('returns an empty array when nothing has been unlocked', () => {
    expect(checkAchievements({}, stats(), 8)).toHaveLength(0)
  })

  it('defaults totalLevels to 8 when not provided', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats())).toContain('all-levels')
    expect(checkAchievements(progress, stats())).toContain('perfectionist')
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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  alertsCreated: number
  alertsAcked: number
  metricsChecked: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-alert',
    title: 'Primera alerta',
    description: 'Creá tu primera regla de alerta.',
    check: (_, stats) => stats.alertsCreated >= 1,
  },
  {
    id: 'first-ack',
    title: 'Primer reconocimiento',
    description: 'Reconocé (ack) tu primera alerta.',
    check: (_, stats) => stats.alertsAcked >= 1,
  },
  {
    id: 'metric-watcher',
    title: 'Ojo clínico',
    description: 'Consultá métricas 10 veces.',
    check: (_, stats) => stats.metricsChecked >= 10,
  },
  {
    id: 'all-levels',
    title: 'SRE completo',
    description: 'Completá todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles.',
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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `achievements.ts` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/gamification
git commit -m "feat: add achievements (first-alert, first-ack, metric-watcher, all-levels, perfectionist)"
```

---

## Task 4: Runtime level validation (fixes the `as unknown as Level` finding)

**Files:**
- Create: `src/lib/game/levelValidation.ts`
- Test: `src/lib/game/levelValidation.test.ts`

**Interfaces:**
- Consumes: `Level`, `Objective`, `ObjectiveCheck`, `LevelCategory` from `./objectives` (Task 2); `MonitoringState`, `AlertRule`, `LogLine`, `MonVerb`, `AlertStatus` from `../engine/monitoring` (unchanged).
- Produces: `validateLevel(data: unknown): Level` — consumed by `src/levels/index.ts` (Task 7), replacing its `as unknown as Level` cast.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'
import { validateLevel } from './levelValidation'

function validRawLevel(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: 'test-level',
    title: 'Nivel de prueba',
    description: 'Una descripción',
    category: 'basics',
    initialState: {
      metrics: { cpu_usage: 92 },
      alerts: {
        high_cpu: { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing' },
      },
      logs: [{ service: 'checkout', message: 'ERROR retry exhausted' }],
    },
    objectives: [
      { description: 'Reconocé la alerta', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } },
    ],
    hints: ['Probá mon ack high_cpu'],
    ...overrides,
  }
}

describe('validateLevel', () => {
  it('returns the level unchanged when every field is valid', () => {
    const raw = validRawLevel()
    expect(validateLevel(raw)).toEqual(raw)
  })

  it('accepts a level without maxCommands', () => {
    expect(validateLevel(validRawLevel()).maxCommands).toBeUndefined()
  })

  it('accepts a level with a valid maxCommands', () => {
    expect(validateLevel(validRawLevel({ maxCommands: 5 })).maxCommands).toBe(5)
  })

  it('throws mentioning the field when id is missing', () => {
    const raw = validRawLevel({ id: undefined })
    expect(() => validateLevel(raw)).toThrow(/field "id"/)
  })

  it('throws mentioning the level id and field when title is missing', () => {
    const raw = validRawLevel({ title: '' })
    expect(() => validateLevel(raw)).toThrow(/"test-level".*field "title"/)
  })

  it('throws when category is not one of the valid values', () => {
    const raw = validRawLevel({ category: 'advanced' })
    expect(() => validateLevel(raw)).toThrow(/field "category"/)
  })

  it('throws when a metric value is not a number', () => {
    const raw = validRawLevel({
      initialState: { metrics: { cpu_usage: 'high' }, alerts: {}, logs: [] },
    })
    expect(() => validateLevel(raw)).toThrow(/initialState\.metrics\.cpu_usage/)
  })

  it('throws when an alert rule has an invalid status', () => {
    const raw = validRawLevel({
      initialState: {
        metrics: { cpu_usage: 92 },
        alerts: { high_cpu: { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'exploding' } },
        logs: [],
      },
    })
    expect(() => validateLevel(raw)).toThrow(/initialState\.alerts\.high_cpu\.status/)
  })

  it('throws when a log line is missing its message', () => {
    const raw = validRawLevel({
      initialState: { metrics: {}, alerts: {}, logs: [{ service: 'checkout' }] },
    })
    expect(() => validateLevel(raw)).toThrow(/initialState\.logs\[0\]\.message/)
  })

  it('throws when objectives is empty', () => {
    const raw = validRawLevel({ objectives: [] })
    expect(() => validateLevel(raw)).toThrow(/field "objectives"/)
  })

  it('throws when an objective check has an invalid verb', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'delete' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/objectives\[0\]\.check\.verb/)
  })

  it('throws when an objective check has an invalid type', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'somethingElse' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/objectives\[0\]\.check\.type/)
  })

  it('throws when hints is not an array of strings', () => {
    const raw = validRawLevel({ hints: ['ok', 42] })
    expect(() => validateLevel(raw)).toThrow(/field "hints"/)
  })

  it('throws when maxCommands is not positive', () => {
    const raw = validRawLevel({ maxCommands: 0 })
    expect(() => validateLevel(raw)).toThrow(/field "maxCommands"/)
  })

  it('logs to console.error before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const raw = validRawLevel({ title: '' })

    expect(() => validateLevel(raw)).toThrow()
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('field "title"'))

    spy.mockRestore()
  })

  it('throws when the level itself is not an object', () => {
    expect(() => validateLevel('not an object')).toThrow(/expected an object/)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./levelValidation` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level, Objective, ObjectiveCheck, LevelCategory } from './objectives'
import type { MonitoringState, AlertRule, LogLine, MonVerb, AlertStatus } from '../engine/monitoring'

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges'])
const VALID_VERBS: ReadonlySet<string> = new Set(['metrics', 'logs', 'alertCreate', 'alertList', 'ack'])
const VALID_ALERT_STATUSES: ReadonlySet<string> = new Set(['ok', 'firing', 'acked'])

function fail(levelId: string, field: string, reason: string): never {
  const message = `Invalid level "${levelId}": field "${field}" ${reason}`
  console.error(message)
  throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

function requireNonEmptyString(value: unknown, levelId: string, field: string): string {
  if (typeof value !== 'string') fail(levelId, field, 'must be a non-empty string')
  if (value.length === 0) fail(levelId, field, 'must be a non-empty string')
  return value
}

function requireCategory(value: unknown, levelId: string, field: string): LevelCategory {
  const allowed = `must be one of: ${[...VALID_CATEGORIES].join(', ')}`
  if (typeof value !== 'string') fail(levelId, field, allowed)
  if (!VALID_CATEGORIES.has(value)) fail(levelId, field, allowed)
  return value as LevelCategory
}

function requireAlertStatus(value: unknown, levelId: string, field: string): AlertStatus {
  const allowed = `must be one of: ${[...VALID_ALERT_STATUSES].join(', ')}`
  if (typeof value !== 'string') fail(levelId, field, allowed)
  if (!VALID_ALERT_STATUSES.has(value)) fail(levelId, field, allowed)
  return value as AlertStatus
}

function validateMetrics(value: unknown, levelId: string, field: string): Record<string, number> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object of metric name to number')
  for (const [key, metricValue] of Object.entries(value)) {
    if (typeof metricValue !== 'number') fail(levelId, `${field}.${key}`, 'must be a number')
  }
  return value as Record<string, number>
}

function validateAlertRule(value: unknown, levelId: string, field: string): AlertRule {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.threshold !== 'number') fail(levelId, `${field}.threshold`, 'must be a number')
  const threshold = value.threshold as number
  const status = requireAlertStatus(value.status, levelId, `${field}.status`)
  return { name, metric, threshold, status }
}

function validateAlerts(value: unknown, levelId: string, field: string): Record<string, AlertRule> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object of alert name to AlertRule')
  const alerts: Record<string, AlertRule> = {}
  for (const [key, rule] of Object.entries(value)) {
    alerts[key] = validateAlertRule(rule, levelId, `${field}.${key}`)
  }
  return alerts
}

function validateLogLine(value: unknown, levelId: string, field: string): LogLine {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const service = requireNonEmptyString(value.service, levelId, `${field}.service`)
  const message = requireNonEmptyString(value.message, levelId, `${field}.message`)
  return { service, message }
}

function validateLogs(value: unknown, levelId: string, field: string): LogLine[] {
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array')
  return value.map((entry, i) => validateLogLine(entry, levelId, `${field}[${i}]`))
}

function validateInitialState(value: unknown, levelId: string): MonitoringState {
  const field = 'initialState'
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  return {
    metrics: validateMetrics(value.metrics, levelId, `${field}.metrics`),
    alerts: validateAlerts(value.alerts, levelId, `${field}.alerts`),
    logs: validateLogs(value.logs, levelId, `${field}.logs`),
  }
}

function validateObjectiveCheck(value: unknown, levelId: string, field: string): ObjectiveCheck {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  if (value.type === 'commandRan') {
    const allowedVerbs = `must be one of: ${[...VALID_VERBS].join(', ')}`
    if (typeof value.verb !== 'string') fail(levelId, `${field}.verb`, allowedVerbs)
    if (!VALID_VERBS.has(value.verb)) fail(levelId, `${field}.verb`, allowedVerbs)
    if (value.name !== undefined && typeof value.name !== 'string') {
      fail(levelId, `${field}.name`, 'must be a string when present')
    }
    return { type: 'commandRan', verb: value.verb as MonVerb, name: value.name as string | undefined }
  }

  if (value.type === 'alertStatus') {
    const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
    const status = requireAlertStatus(value.status, levelId, `${field}.status`)
    return { type: 'alertStatus', name, status }
  }

  return fail(levelId, `${field}.type`, 'must be one of: commandRan, alertStatus')
}

function validateObjective(value: unknown, levelId: string, field: string): Objective {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const description = requireNonEmptyString(value.description, levelId, `${field}.description`)
  const check = validateObjectiveCheck(value.check, levelId, `${field}.check`)
  return { description, check }
}

function validateObjectives(value: unknown, levelId: string): Objective[] {
  const field = 'objectives'
  if (!Array.isArray(value)) fail(levelId, field, 'must be a non-empty array')
  if (value.length === 0) fail(levelId, field, 'must be a non-empty array')
  return value.map((entry, i) => validateObjective(entry, levelId, `${field}[${i}]`))
}

function validateMaxCommands(value: unknown, levelId: string, field: string): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number') fail(levelId, field, 'must be a positive number when present')
  if (value <= 0) fail(levelId, field, 'must be a positive number when present')
  return value
}

export function validateLevel(data: unknown): Level {
  if (!isRecord(data)) {
    const message = `Invalid level: expected an object, got ${typeof data}`
    console.error(message)
    throw new Error(message)
  }

  const rawId = data.id
  if (typeof rawId !== 'string') fail('(unknown id)', 'id', 'must be a non-empty string')
  if (rawId.length === 0) fail('(unknown id)', 'id', 'must be a non-empty string')
  const id = rawId

  const title = requireNonEmptyString(data.title, id, 'title')
  const description = requireNonEmptyString(data.description, id, 'description')
  const category = requireCategory(data.category, id, 'category')
  const initialState = validateInitialState(data.initialState, id)
  const objectives = validateObjectives(data.objectives, id)
  if (!isStringArray(data.hints)) fail(id, 'hints', 'must be an array of strings')
  const hints = data.hints
  const maxCommands = validateMaxCommands(data.maxCommands, id, 'maxCommands')

  return { id, title, description, category, initialState, objectives, hints, maxCommands }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `levelValidation.ts` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts
git commit -m "fix: replace 'as unknown as Level' with a runtime-validating type guard"
```

---

## Task 5: Scoring

**Files:**
- Create: `src/lib/game/scoring.ts`
- Test: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 2).
- Produces: `calculateScore(level, hintsUsed, commandCount): { score: number; stars: number }` — consumed by `game.ts` (Task 8).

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
    initialState: { metrics: {}, alerts: {}, logs: [] },
    objectives: [{ description: 'do thing', check: { type: 'alertStatus', name: 'x', status: 'firing' } }],
    hints: ['hint1', 'hint2'],
    maxCommands: 5,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star and 100 points when hints were used and over maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 2, 10)
    expect(stars).toBe(1)
    expect(score).toBe(100)
  })

  it('gives 2 stars and 200 points when no hints were used but over maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
    expect(score).toBe(200)
  })

  it('gives 3 stars and 300 points when no hints were used and within maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 0, 5)
    expect(stars).toBe(3)
    expect(score).toBe(300)
  })

  it('does not give 3 stars when hints were used, even within maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 1, 3)
    expect(stars).toBe(2)
  })

  it('caps at 2 stars when the level has no maxCommands defined', () => {
    const { stars } = calculateScore(testLevel({ maxCommands: undefined }), 0, 1)
    expect(stars).toBe(2)
  })

  it('never returns fewer than 1 star', () => {
    const { stars } = calculateScore(testLevel(), 5, 50)
    expect(stars).toBe(1)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./scoring` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/scoring.ts`**

```ts
import type { Level } from './objectives'

const STARS_BASE = 1
const STARS_NO_HINTS = 2
const STARS_EFFICIENT = 3
const SCORE_PER_STAR = 100

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = STARS_BASE

  if (hintsUsed === 0) {
    stars = STARS_NO_HINTS
  }

  if (hintsUsed === 0 && level.maxCommands !== undefined && commandCount <= level.maxCommands) {
    stars = STARS_EFFICIENT
  }

  return { score: stars * SCORE_PER_STAR, stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `scoring.ts` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add 1-3 star scoring based on hints used and maxCommands"
```

---

## Task 6: Player store (achievements, save/load, stats)

**Files:**
- Create: `src/lib/stores/player.ts`
- Test: `src/lib/stores/player.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 2); `PlayerStats`, `checkAchievements` from `../gamification/achievements` (Task 3); `getAllLevels` from `../game/levelManager` (existing).
- Produces: `PlayerSave`, `playerSave` store, `updateLevelProgress`, `incrementAlertsCreated`, `incrementAlertsAcked`, `incrementMetricsChecked`, `setHasSeenOnboarding`, `saveProgress`, `loadProgress` — consumed by `game.ts` (Task 8), `LevelSelect.svelte` (Task 9), `+page.svelte` (Task 11).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementAlertsCreated,
  incrementAlertsAcked,
  incrementMetricsChecked,
  setHasSeenOnboarding,
  loadProgress,
} from './player'

const SAVE_KEY = 'oh-my-monitoring-save'

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(resetPlayerSave)

  it('starts with no levels, no achievements, zero score and zero stats', () => {
    const p = get(playerSave)
    expect(p.levels).toEqual({})
    expect(p.achievements).toEqual([])
    expect(p.totalScore).toBe(0)
    expect(p.stats).toEqual({ alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 })
  })

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })
})

describe('updateLevelProgress', () => {
  beforeEach(resetPlayerSave)

  it('stores progress for a new level and recomputes totalScore', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    const p = get(playerSave)
    expect(p.levels['basics-01']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
    expect(p.totalScore).toBe(200)
  })

  it('keeps the best stars and lowest hintsUsed across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })

    const p = get(playerSave)
    expect(p.levels['basics-01'].stars).toBe(3)
    expect(p.levels['basics-01'].hintsUsed).toBe(0)
    expect(p.totalScore).toBe(300)
  })

  it('does not unlock "first-alert" from level progress alone', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).achievements).not.toContain('first-alert')
  })
})

describe('stat increments', () => {
  beforeEach(resetPlayerSave)

  it('incrementAlertsCreated increases the stat and unlocks "first-alert"', () => {
    incrementAlertsCreated()
    const p = get(playerSave)
    expect(p.stats.alertsCreated).toBe(1)
    expect(p.achievements).toContain('first-alert')
  })

  it('incrementAlertsAcked increases the stat and unlocks "first-ack"', () => {
    incrementAlertsAcked()
    const p = get(playerSave)
    expect(p.stats.alertsAcked).toBe(1)
    expect(p.achievements).toContain('first-ack')
  })

  it('incrementMetricsChecked increases the stat without unlocking "metric-watcher" too early', () => {
    for (let i = 0; i < 5; i++) incrementMetricsChecked()
    const p = get(playerSave)
    expect(p.stats.metricsChecked).toBe(5)
    expect(p.achievements).not.toContain('metric-watcher')
  })

  it('unlocks "metric-watcher" at the 10th metrics check', () => {
    for (let i = 0; i < 10; i++) incrementMetricsChecked()
    expect(get(playerSave).achievements).toContain('metric-watcher')
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(resetPlayerSave)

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
  beforeEach(() => {
    resetPlayerSave()
    localStorage.removeItem(SAVE_KEY)
  })

  afterEach(() => {
    localStorage.removeItem(SAVE_KEY)
  })

  it('round-trips the current save through localStorage', () => {
    incrementAlertsCreated()
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })

    resetPlayerSave()
    loadProgress()

    const p = get(playerSave)
    expect(p.stats.alertsCreated).toBe(1)
    expect(p.levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
  })

  it('keeps defaults when there is nothing saved yet', () => {
    loadProgress()
    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 },
      hasSeenOnboarding: false,
    })
  })

  it('falls back to defaults when the saved data is corrupted', () => {
    localStorage.setItem(SAVE_KEY, '{not valid json')
    loadProgress()
    expect(get(playerSave).levels).toEqual({})
  })

  it('fills in missing fields from a save written before they existed', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ levels: {}, stats: { alertsCreated: 3 } }))
    loadProgress()
    const p = get(playerSave)
    expect(p.stats.alertsCreated).toBe(3)
    expect(p.stats.alertsAcked).toBe(0)
    expect(p.hasSeenOnboarding).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `./player` module does not exist yet.

- [ ] **Step 3: Create `src/lib/stores/player.ts`**

```ts
import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'
import { checkAchievements } from '../gamification/achievements'
import { getAllLevels } from '../game/levelManager'

const SAVE_KEY = 'oh-my-monitoring-save'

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
  stats: {
    alertsCreated: 0,
    alertsAcked: 0,
    metricsChecked: 0,
  },
  hasSeenOnboarding: false,
}

export const playerSave = writable<PlayerSave>(defaultSave)

function withRecomputedAchievements(save: PlayerSave): PlayerSave {
  const totalLevels = getAllLevels().length
  const achievements = checkAchievements(save.levels, save.stats, totalLevels)
  return { ...save, achievements }
}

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

    const levels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(levels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return withRecomputedAchievements({ ...$p, levels, totalScore })
  })
  saveProgress()
}

export function incrementAlertsCreated(): void {
  playerSave.update(($p) =>
    withRecomputedAchievements({ ...$p, stats: { ...$p.stats, alertsCreated: $p.stats.alertsCreated + 1 } }),
  )
  saveProgress()
}

export function incrementAlertsAcked(): void {
  playerSave.update(($p) =>
    withRecomputedAchievements({ ...$p, stats: { ...$p.stats, alertsAcked: $p.stats.alertsAcked + 1 } }),
  )
  saveProgress()
}

export function incrementMetricsChecked(): void {
  playerSave.update(($p) =>
    withRecomputedAchievements({ ...$p, stats: { ...$p.stats, metricsChecked: $p.stats.metricsChecked + 1 } }),
  )
  saveProgress()
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveProgress()
}

export function saveProgress(): void {
  localStorage.setItem(SAVE_KEY, JSON.stringify(get(playerSave)))
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function loadProgress(): void {
  const raw = localStorage.getItem(SAVE_KEY)
  if (!raw) return

  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data, keep defaults
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `player.ts` tests green, plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player store with achievements, stats and localStorage save/load"
```

---

## Task 7: Level content — migrate `basics` categories + 4 new `challenges` levels

**Files:**
- Modify: `src/levels/basics-01.json`, `src/levels/basics-02.json`, `src/levels/basics-03.json`, `src/levels/basics-04.json` (add `"category": "basics"`)
- Create: `src/levels/challenges-01.json`, `src/levels/challenges-02.json`, `src/levels/challenges-03.json`, `src/levels/challenges-04.json`
- Modify: `src/levels/index.ts` (use `validateLevel` instead of `as unknown as Level`, register the 4 new levels)
- Modify: `src/levels/index.test.ts` (extend `SOLUTIONS` to 8 levels, update assertions)

**Interfaces:**
- Consumes: `validateLevel` from `../lib/game/levelValidation` (Task 4); `registerLevel`, `getAllLevels`, `checkAllObjectives` from `../lib/game/levelManager` (existing); `parseCommand` from `../lib/engine/parser` (existing); `applyCommand` from `../lib/engine/simulator` (existing).
- Produces: `registerAllLevels(): void` (same signature as before) now registering 8 levels — consumed by Task 8's `levelManager.test-setup.ts` (already wired in Task 1) and by Task 11's `+layout.svelte`.

- [ ] **Step 1: Modify `src/levels/basics-01.json`** (add `category`)

```json
{
  "id": "basics-01",
  "title": "Tu primera métrica",
  "description": "Un servicio nuevo ya está exponiendo métricas. Fijate cuánto está usando de CPU.",
  "category": "basics",
  "initialState": {
    "metrics": { "cpu_usage": 87 },
    "alerts": {},
    "logs": []
  },
  "objectives": [
    { "description": "Consultá el valor de cpu_usage", "check": { "type": "commandRan", "verb": "metrics", "name": "cpu_usage" } }
  ],
  "hints": ["Probá mon metrics cpu_usage"]
}
```

- [ ] **Step 2: Modify `src/levels/basics-02.json`** (add `category`)

```json
{
  "id": "basics-02",
  "title": "Una alerta que dispara",
  "description": "cpu_usage sigue arriba de lo normal. Creá una alerta con un umbral razonable y mirá qué pasa.",
  "category": "basics",
  "initialState": {
    "metrics": { "cpu_usage": 92 },
    "alerts": {},
    "logs": []
  },
  "objectives": [
    { "description": "Creá la alerta 'high_cpu' sobre cpu_usage con umbral 80", "check": { "type": "alertStatus", "name": "high_cpu", "status": "firing" } }
  ],
  "hints": ["Probá mon alert create high_cpu cpu_usage 80"]
}
```

- [ ] **Step 3: Modify `src/levels/basics-03.json`** (add `category`)

```json
{
  "id": "basics-03",
  "title": "Reconocer la alerta",
  "description": "La alerta 'high_cpu' sigue en 'firing' desde hace rato. El equipo ya la vio — reconocela.",
  "category": "basics",
  "initialState": {
    "metrics": { "cpu_usage": 92 },
    "alerts": {
      "high_cpu": { "name": "high_cpu", "metric": "cpu_usage", "threshold": 80, "status": "firing" }
    },
    "logs": []
  },
  "objectives": [
    { "description": "Reconocé la alerta 'high_cpu'", "check": { "type": "alertStatus", "name": "high_cpu", "status": "acked" } }
  ],
  "hints": ["Probá mon ack high_cpu"]
}
```

- [ ] **Step 4: Modify `src/levels/basics-04.json`** (add `category`)

```json
{
  "id": "basics-04",
  "title": "Encontrar el servicio",
  "description": "La alerta 'high_latency' está en 'firing'. El equipo sospecha que el servicio de checkout es el responsable — revisá sus logs.",
  "category": "basics",
  "initialState": {
    "metrics": { "checkout_latency_ms": 1450 },
    "alerts": {
      "high_latency": { "name": "high_latency", "metric": "checkout_latency_ms", "threshold": 800, "status": "firing" }
    },
    "logs": [
      { "service": "checkout", "message": "WARN timeout connecting to payments-db after 1400ms" },
      { "service": "checkout", "message": "ERROR retry exhausted, falling back to cache" },
      { "service": "auth", "message": "INFO token refreshed for user 4821" }
    ]
  },
  "objectives": [
    { "description": "Revisá los logs del servicio 'checkout'", "check": { "type": "commandRan", "verb": "logs", "name": "checkout" } }
  ],
  "hints": ["Probá mon logs checkout"]
}
```

- [ ] **Step 5: Create `src/levels/challenges-01.json`**

```json
{
  "id": "challenges-01",
  "title": "Guardia de la mañana",
  "description": "Llegaste al inicio del turno y hay 3 alertas disparadas de la noche. Antes de reconocer cualquiera, confirmá los valores actuales de sus métricas — no todas necesitan acción inmediata.",
  "category": "challenges",
  "initialState": {
    "metrics": { "cpu_usage": 91, "disk_usage_pct": 88, "requests_errors_pct": 1 },
    "alerts": {
      "high_cpu": { "name": "high_cpu", "metric": "cpu_usage", "threshold": 80, "status": "firing" },
      "disk_pressure": { "name": "disk_pressure", "metric": "disk_usage_pct", "threshold": 85, "status": "firing" },
      "noisy_check": { "name": "noisy_check", "metric": "requests_errors_pct", "threshold": 5, "status": "firing" }
    },
    "logs": []
  },
  "objectives": [
    { "description": "Confirmá el valor actual de cpu_usage", "check": { "type": "commandRan", "verb": "metrics", "name": "cpu_usage" } },
    { "description": "Confirmá el valor actual de disk_usage_pct", "check": { "type": "commandRan", "verb": "metrics", "name": "disk_usage_pct" } },
    { "description": "Reconocé la alerta 'high_cpu'", "check": { "type": "alertStatus", "name": "high_cpu", "status": "acked" } },
    { "description": "Reconocé la alerta 'disk_pressure'", "check": { "type": "alertStatus", "name": "disk_pressure", "status": "acked" } }
  ],
  "hints": [
    "Probá mon metrics cpu_usage",
    "Probá mon metrics disk_usage_pct",
    "Probá mon ack high_cpu",
    "Probá mon ack disk_pressure"
  ],
  "maxCommands": 6
}
```

- [ ] **Step 6: Create `src/levels/challenges-02.json`**

```json
{
  "id": "challenges-02",
  "title": "El servicio lento",
  "description": "'high_payments_latency' está disparada. Revisá los logs de 'payments' para confirmar la causa, reconocela, y creá una alerta nueva para 'queue_depth' — nadie la estaba vigilando y ya está alta.",
  "category": "challenges",
  "initialState": {
    "metrics": { "payments_latency_ms": 1800, "auth_latency_ms": 120, "queue_depth": 340 },
    "alerts": {
      "high_payments_latency": { "name": "high_payments_latency", "metric": "payments_latency_ms", "threshold": 1000, "status": "firing" },
      "auth_latency_ok": { "name": "auth_latency_ok", "metric": "auth_latency_ms", "threshold": 1000, "status": "acked" }
    },
    "logs": [
      { "service": "payments", "message": "ERROR timeout calling payments-db after 1750ms" },
      { "service": "payments", "message": "WARN connection pool exhausted" },
      { "service": "auth", "message": "INFO token refreshed" }
    ]
  },
  "objectives": [
    { "description": "Revisá los logs de 'payments' para confirmar la causa", "check": { "type": "commandRan", "verb": "logs", "name": "payments" } },
    { "description": "Reconocé la alerta 'high_payments_latency'", "check": { "type": "alertStatus", "name": "high_payments_latency", "status": "acked" } },
    { "description": "Creá la alerta 'high_queue_depth' sobre queue_depth con umbral 200", "check": { "type": "alertStatus", "name": "high_queue_depth", "status": "firing" } }
  ],
  "hints": [
    "Probá mon logs payments",
    "Probá mon ack high_payments_latency",
    "Probá mon alert create high_queue_depth queue_depth 200"
  ],
  "maxCommands": 5
}
```

- [ ] **Step 7: Create `src/levels/challenges-03.json`**

```json
{
  "id": "challenges-03",
  "title": "Falsos positivos",
  "description": "memory_usage_pct viene creciendo sin que nadie la vigile. El resto del panel son alertas viejas ya resueltas o que nunca debieron dispararse — no las toques. Creá una alerta nueva con un umbral que realmente la deje disparada, y reconocela.",
  "category": "challenges",
  "initialState": {
    "metrics": { "cpu_usage": 45, "memory_usage_pct": 96, "gc_pause_ms": 30 },
    "alerts": {
      "low_cpu_ok": { "name": "low_cpu_ok", "metric": "cpu_usage", "threshold": 80, "status": "ok" },
      "gc_pressure": { "name": "gc_pressure", "metric": "gc_pause_ms", "threshold": 50, "status": "acked" }
    },
    "logs": []
  },
  "objectives": [
    { "description": "Creá la alerta 'high_memory' sobre memory_usage_pct con un umbral que la deje disparada", "check": { "type": "alertStatus", "name": "high_memory", "status": "firing" } },
    { "description": "Reconocé la alerta 'high_memory'", "check": { "type": "alertStatus", "name": "high_memory", "status": "acked" } }
  ],
  "hints": [
    "Probá mon alert create high_memory memory_usage_pct 90",
    "Probá mon ack high_memory"
  ],
  "maxCommands": 4
}
```

- [ ] **Step 8: Create `src/levels/challenges-04.json`**

```json
{
  "id": "challenges-04",
  "title": "Guardia nocturna",
  "description": "Turno pesado: hay alertas de checkout disparadas, una alerta de caché mal calibrada que nunca dispara, y una de inventory ya resuelta. Revisá los logs de 'checkout', confirmá la causa, y reconocé solo las dos alertas de checkout.",
  "category": "challenges",
  "initialState": {
    "metrics": { "checkout_latency_ms": 1600, "checkout_error_rate_pct": 7, "inventory_latency_ms": 150, "cache_hit_pct": 40 },
    "alerts": {
      "high_checkout_latency": { "name": "high_checkout_latency", "metric": "checkout_latency_ms", "threshold": 800, "status": "firing" },
      "high_checkout_errors": { "name": "high_checkout_errors", "metric": "checkout_error_rate_pct", "threshold": 5, "status": "firing" },
      "low_cache_hit": { "name": "low_cache_hit", "metric": "cache_hit_pct", "threshold": 80, "status": "ok" },
      "inventory_latency_acked": { "name": "inventory_latency_acked", "metric": "inventory_latency_ms", "threshold": 500, "status": "acked" }
    },
    "logs": [
      { "service": "checkout", "message": "ERROR checkout timeout calling payments-gateway after 1550ms" },
      { "service": "checkout", "message": "WARN retrying payment 3 times" },
      { "service": "inventory", "message": "INFO stock levels nominal" },
      { "service": "cache", "message": "WARN eviction rate high" }
    ]
  },
  "objectives": [
    { "description": "Revisá los logs de 'checkout' para confirmar la causa de la latencia", "check": { "type": "commandRan", "verb": "logs", "name": "checkout" } },
    { "description": "Reconocé la alerta 'high_checkout_latency'", "check": { "type": "alertStatus", "name": "high_checkout_latency", "status": "acked" } },
    { "description": "Reconocé la alerta 'high_checkout_errors'", "check": { "type": "alertStatus", "name": "high_checkout_errors", "status": "acked" } }
  ],
  "hints": [
    "Probá mon logs checkout",
    "Probá mon ack high_checkout_latency",
    "Probá mon ack high_checkout_errors"
  ],
  "maxCommands": 5
}
```

- [ ] **Step 9: Write the failing integration test first**

Modify `src/levels/index.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { MonitoringState, ParsedCommand } from '../lib/engine/monitoring'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['mon metrics cpu_usage'],
  'basics-02': ['mon alert create high_cpu cpu_usage 80'],
  'basics-03': ['mon ack high_cpu'],
  'basics-04': ['mon logs checkout'],
  'challenges-01': [
    'mon metrics cpu_usage',
    'mon metrics disk_usage_pct',
    'mon ack high_cpu',
    'mon ack disk_pressure',
  ],
  'challenges-02': [
    'mon logs payments',
    'mon ack high_payments_latency',
    'mon alert create high_queue_depth queue_depth 200',
  ],
  'challenges-03': ['mon alert create high_memory memory_usage_pct 90', 'mon ack high_memory'],
  'challenges-04': ['mon logs checkout', 'mon ack high_checkout_latency', 'mon ack high_checkout_errors'],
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

  it('every level id has a category consistent with its file prefix', () => {
    for (const level of getAllLevels()) {
      const expectedCategory = level.id.startsWith('challenges') ? 'challenges' : 'basics'
      expect(level.category).toBe(expectedCategory)
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: MonitoringState = level.initialState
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

  for (const level of getAllLevels().filter((l) => l.category === 'challenges')) {
    it(`${level.id} solves within its maxCommands budget`, () => {
      expect(level.maxCommands).toBeDefined()
      expect(SOLUTIONS[level.id].length).toBeLessThanOrEqual(level.maxCommands as number)
    })
  }
})
```

- [ ] **Step 10: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `registers exactly 8 levels` fails (still 4), `challenges-0X` solutions undefined, because `src/levels/index.ts` hasn't been updated yet.

- [ ] **Step 11: Modify `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import { validateLevel } from '../lib/game/levelValidation'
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

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    const level: Level = validateLevel(raw)
    registerLevel(level)
  }
}
```

- [ ] **Step 12: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — 8 levels registered, one passing solved-objectives test per level id, `maxCommands` budget test for the 4 `challenges` levels, plus every earlier test still green. (This also exercises `validateLevel` against 8 real, hand-written JSON files — a good end-to-end confirmation that the guard from Task 4 accepts well-formed content without throwing.)

- [ ] **Step 13: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/levels
git commit -m "feat: add 4 challenges levels (multi-alert triage) and migrate basics to validateLevel"
```

---

## Task 8: Wire hints, command count, stat tracking and level completion into `game.ts`

**Files:**
- Modify: `src/lib/stores/game.ts`
- Modify: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `calculateScore` from `../game/scoring` (Task 5); `updateLevelProgress`, `incrementAlertsCreated`, `incrementAlertsAcked`, `incrementMetricsChecked`, `playerSave` from `./player` (Task 6, test only).
- Produces: extended `GameState` (`commandCount`, `hintsUsed`, `hintsRevealed`, `completed`), `GameScreen` gains `'onboarding'`, `revealHint()`, `completeLevel()` — consumed by `Game.svelte` (Task 10) and `+page.svelte` (Task 11).

- [ ] **Step 1: Write the failing tests**

Modify `src/lib/stores/game.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  gameState,
  isLevelComplete,
  startLevel,
  executeCommand,
  setScreen,
  revealHint,
  completeLevel,
} from './game'
import { monitoringState } from './monitoring'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      metrics: { cpu_usage: 92 },
      alerts: {},
      logs: [],
    },
    objectives: [{ description: 'succeed', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } }],
    hints: ['Probá mon alert create high_cpu cpu_usage 80'],
    ...overrides,
  }
}

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 },
    hasSeenOnboarding: false,
  })
}

describe('startLevel', () => {
  it('resets monitoring state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('mon alert create high_cpu cpu_usage 80')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        metrics: { checkout_latency_ms: 1450 },
        alerts: {},
        logs: [{ service: 'checkout', message: 'ERROR retry exhausted' }],
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(monitoringState).metrics.checkout_latency_ms).toBe(1450)
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
    expect(get(gameState).completed).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('mon ack does_not_exist')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands and increments commandCount', () => {
    executeCommand('mon alert list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('alertList')
    expect(get(gameState).commandCount).toBe(1)
  })

  it('increments commandCount even for a failing command', () => {
    executeCommand('mon ack does_not_exist')

    expect(get(gameState).commandCount).toBe(1)
  })

  it('handles the clear builtin without touching monitoring state or commandCount', () => {
    const before = get(monitoringState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(monitoringState)).toEqual(before)
    expect(get(gameState).commandCount).toBe(0)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })

  it('increments alertsCreated in the player store on a successful "mon alert create"', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    expect(get(playerSave).stats.alertsCreated).toBe(1)
  })

  it('does not increment alertsCreated when "mon alert create" fails', () => {
    executeCommand('mon alert create high_cpu missing_metric 80')

    expect(get(playerSave).stats.alertsCreated).toBe(0)
  })

  it('increments alertsAcked on a successful "mon ack"', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')
    executeCommand('mon ack high_cpu')

    expect(get(playerSave).stats.alertsAcked).toBe(1)
  })

  it('increments metricsChecked on a successful "mon metrics"', () => {
    executeCommand('mon metrics cpu_usage')

    expect(get(playerSave).stats.metricsChecked).toBe(1)
  })

  it('does not increment metricsChecked when the metric does not exist', () => {
    executeCommand('mon metrics missing_metric')

    expect(get(playerSave).stats.metricsChecked).toBe(0)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel({ hints: ['hint one', 'hint two'] }))
  })

  it('returns hints in order and tracks hintsUsed/hintsRevealed', () => {
    expect(revealHint()).toBe('hint one')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(get(gameState).hintsRevealed).toBe(1)

    expect(revealHint()).toBe('hint two')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    revealHint()
    revealHint()
    expect(revealHint()).toBeNull()
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null when there is no current level', () => {
    setScreen('select')
    gameState.update((g) => ({ ...g, currentLevel: null }))
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel({ maxCommands: 1 }))
  })

  it('returns null when the level is not complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('returns the score/stars and persists progress once the level is complete', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    const result = completeLevel()

    expect(result).toEqual({ score: 300, stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('records hintsUsed when a hint was revealed before completing', () => {
    revealHint()
    executeCommand('mon alert create high_cpu cpu_usage 80')

    const result = completeLevel()

    expect(result?.stars).toBe(1)
    expect(get(playerSave).levels['test-level'].hintsUsed).toBe(1)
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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: FAIL — `revealHint`/`completeLevel` are not exported yet, `commandCount`/`hintsUsed` don't exist on `GameState` yet.

- [ ] **Step 3: Modify `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/monitoring'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { monitoringState, resetMonitoringState } from './monitoring'
import {
  updateLevelProgress,
  incrementAlertsCreated,
  incrementAlertsAcked,
  incrementMetricsChecked,
} from './player'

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
  resetMonitoringState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

function trackStatForCommand(cmd: ParsedCommand): void {
  if (cmd.verb === 'metrics') incrementMetricsChecked()
  if (cmd.verb === 'alertCreate') incrementAlertsCreated()
  if (cmd.verb === 'ack') incrementAlertsAcked()
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(monitoringState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(monitoringState)
  const result = applyCommand(state, cmd)
  monitoringState.set(result.state)

  if (!result.error) trackStatForCommand(cmd)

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

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — all `game.ts` tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check the whole project**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS` — this is the first full type-check since Task 2 introduced the required `category` field; both `levelManager.test.ts` (fixed in Task 2) and `game.test.ts` (fixed in this task) now provide it, so the whole project should be clean.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/lib/stores/game.ts src/lib/stores/game.test.ts
git commit -m "feat: wire hints, command count, stat tracking and level completion into game.ts"
```

---

## Task 9: Unlock rule and achievements panel in `LevelSelect.svelte`

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- Consumes: `getAllLevels` from `../lib/game/levelManager` (existing); `getAllAchievements` from `../lib/gamification/achievements` (Task 3); `startLevel` from `../lib/stores/game` (existing); `playerSave` from `../lib/stores/player` (Task 6); `Level` from `../lib/game/objectives` (Task 2).
- Produces: the updated `LevelSelect` screen — no test file (leaf UI screen, same convention as sibling projects and as the rest of this repo's screens).

- [ ] **Step 1: Modify `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { getAllAchievements } from '../lib/gamification/achievements'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import type { Level } from '../lib/game/objectives'

  const levels = getAllLevels()
  const achievementDefs = getAllAchievements()
  const basicsLevels = levels.filter((l) => l.category === 'basics')

  const allBasicsComplete = $derived(
    basicsLevels.length > 0 && basicsLevels.every((l) => $playerSave.levels[l.id]?.completed === true),
  )

  function isLocked(level: Level): boolean {
    return level.category === 'challenges' && !allBasicsComplete
  }

  function onSelectLevel(level: Level): void {
    if (isLocked(level)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-monitoring</h1>
  <p>Elegí un nivel para empezar</p>

  <details class="achievements-panel">
    <summary>🏆 Logros: {$playerSave.achievements.length}/{achievementDefs.length}</summary>
    <ul>
      {#each achievementDefs as achievement (achievement.id)}
        {@const earned = $playerSave.achievements.includes(achievement.id)}
        <li class:earned>
          <span class="badge">{earned ? '🏆' : '🔒'}</span>
          <span class="achievement-text">
            <span class="achievement-title">{achievement.title}</span>
            <span class="achievement-desc">{achievement.description}</span>
          </span>
        </li>
      {/each}
    </ul>
  </details>

  <ul class="levels">
    {#each levels as level (level.id)}
      {@const locked = isLocked(level)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button class:locked onclick={() => onSelectLevel(level)} disabled={locked}>
          <span class="title">{locked ? '🔒 ' : ''}{level.title}</span>
          <span class="desc">{locked ? 'Completá los niveles básicos para desbloquear' : level.description}</span>
          {#if progress?.completed}
            <span class="stars">{'⭐'.repeat(progress.stars)}</span>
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

  .achievements-panel {
    width: 100%;
    max-width: 480px;
    margin-bottom: 16px;
    color: var(--text-muted);
  }

  .achievements-panel summary {
    cursor: pointer;
    color: var(--yellow);
    font-weight: bold;
  }

  .achievements-panel ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 12px;
  }

  .achievements-panel li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    opacity: 0.5;
  }

  .achievements-panel li.earned {
    opacity: 1;
  }

  .badge { font-size: 18px; }

  .achievement-text { display: flex; flex-direction: column; }

  .achievement-title { font-weight: bold; color: var(--text); font-size: 14px; }

  .achievement-desc { font-size: 12px; }

  ul.levels {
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

  button:hover:not(:disabled) { border-color: var(--blue); }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { font-size: 13px; }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Run the test suite** (unaffected — no new test file in this task)

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — same tests as Task 8.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/screens/LevelSelect.svelte
git commit -m "feat: lock challenges levels until basics are complete, show achievements panel"
```

---

## Task 10: Hint reveal and level-complete result in `Game.svelte`

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `gameState`, `isLevelComplete`, `setScreen`, `revealHint`, `completeLevel` from `../lib/stores/game` (Task 8).
- Produces: the updated `Game` screen — no test file (leaf UI screen, same convention as the rest of this repo).

- [ ] **Step 1: Modify `src/screens/Game.svelte`**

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

  const allHintsRevealed = $derived(
    $gameState.currentLevel !== null && $gameState.hintsRevealed >= $gameState.currentLevel.hints.length,
  )

  function onRevealHint(): void {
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
      <p class="complete">¡Nivel completo! {'⭐'.repeat(result.stars)} — {result.score} puntos</p>
    {/if}

    <div class="hints">
      {#each revealedHints as hint}
        <div class="hint">💡 {hint}</div>
      {/each}
      {#if !allHintsRevealed && ($gameState.currentLevel?.hints.length ?? 0) > 0}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel?.hints.length ?? 0})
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

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; }

  .objectives li { display: flex; align-items: center; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .complete { color: var(--green); font-weight: bold; margin-top: 16px; }

  .hints {
    margin-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hint {
    color: var(--yellow);
    font-size: 14px;
  }

  .hint-btn {
    align-self: flex-start;
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 12px;
    color: var(--text);
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover { border-color: var(--yellow); }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Run the test suite** (unaffected — no new test file in this task)

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — same tests as Task 8.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/screens/Game.svelte
git commit -m "feat: reveal hints one at a time and show score/stars on level completion"
```

---

## Task 11: Onboarding overlay and routing

**Files:**
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `setScreen` from `../lib/stores/game` (Task 8); `setHasSeenOnboarding`, `loadProgress`, `playerSave` from `../lib/stores/player` (Task 6).
- Produces: the onboarding screen shown once via `hasSeenOnboarding` — this task completes the playable app for this wave; Task 12 only verifies it.

- [ ] **Step 1: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es una métrica?',
      body: 'Una métrica es un número que describe el estado de un sistema en un momento dado — uso de CPU, latencia de una request, porcentaje de errores. Los equipos de observability las consultan todo el tiempo para saber si algo anda mal antes de que un usuario lo note.',
      icon: '📊',
    },
    {
      title: '¿Qué es una alerta?',
      body: 'Una regla de alerta compara una métrica contra un umbral: si lo supera, la alerta pasa a estado "firing" (disparada) y alguien tiene que ocuparse. Reconocerla ("ack") le dice al resto del equipo "ya la vi, me estoy ocupando" — no la apaga, solo la reconoce.',
      icon: '🚨',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Vas a usar un CLI simulado llamado "mon" desde la terminal de abajo. Con él podés consultar métricas, crear alertas, listarlas, reconocerlas y revisar logs para diagnosticar la causa antes de actuar.',
      icon: '⌨️',
      tips: [
        'mon metrics <nombre> — consultá el valor de una métrica',
        'mon alert create <nombre> <métrica> <umbral> — creá una regla',
        'mon ack <nombre> — reconocé una alerta disparada',
        'mon logs <servicio> — revisá los logs de un servicio',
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
    max-width: 520px;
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
    font-family: monospace;
  }

  .tips li::before {
    content: '→ ';
    color: var(--green);
    font-family: system-ui, sans-serif;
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

- [ ] **Step 2: Modify `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { gameState, setScreen } from '../lib/stores/game'
  import { playerSave, loadProgress } from '../lib/stores/player'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
  import Onboarding from '../screens/Onboarding.svelte'

  onMount(() => {
    loadProgress()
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

- [ ] **Step 3: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 4: Run the test suite** (unaffected — no new test file in this task)

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: PASS — same tests as Task 8.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add src/screens/Onboarding.svelte src/routes/+page.svelte
git commit -m "feat: add onboarding overlay shown once, wire it into routing"
```

---

## Task 12: Final verification and docs

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm test
```

Expected: all tests pass — parser, simulator (unchanged), `objectives`/`levelManager` (Task 2), `achievements` (Task 3), `levelValidation` (Task 4), `scoring` (Task 5), `player` (Task 6), level content (Task 7, 8 levels), `game` (Task 8).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-monitoring/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-monitoring" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Modify `README.md`**

```markdown
# oh-my-monitoring

Sexto juego del ecosistema oh-my-devops — aprendé Monitoring / Observability jugando, con un CLI simulado propio (`mon`).

## MVP (Fase 6)

- Motor de comandos: `mon metrics`, `logs`, `alert create`, `alert list`, `ack`.
- Ejecución 100% síncrona y determinística — las métricas son fijas por nivel.
- Solo terminal (xterm.js) — sin dashboard visual, sin edición de métricas ni reglas en vivo.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-monitoring-mvp-design.md` para el diseño completo del MVP.

## Wave 1 — Progresión y enganche

- **8 niveles**: 4 `basics` (como el MVP) + 4 `challenges` nuevos de triage multi-alerta, bloqueados hasta completar los `basics`.
- **Logros** (`src/lib/gamification/achievements.ts`): `first-alert`, `first-ack`, `metric-watcher`, `all-levels`, `perfectionist`.
- **Puntaje de 1 a 3 estrellas** (`src/lib/game/scoring.ts`) según pistas usadas y comandos vs. el presupuesto (`maxCommands`) de cada nivel.
- **Guardado de progreso en `localStorage`** (`src/lib/stores/player.ts`) — sin Tauri, síncrono.
- **Onboarding** de 3 pantallas, mostrado una sola vez.
- **Validación runtime de niveles** (`src/lib/game/levelValidation.ts`): cada nivel JSON se valida al registrarse — un nivel mal formado hace `console.error` y lanza, en vez de fallar silenciosamente.

Ver `docs/superpowers/specs/2026-07-16-oh-my-monitoring-wave1-progression-design.md` para el diseño completo de esta ola y qué queda fuera (dashboard visual, editor de config en vivo y profundidad de dominio son las próximas 3 olas).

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
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git add README.md
git commit -m "docs: update README for oh-my-monitoring Wave 1 (progresión y enganche)"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-monitoring
git log --oneline
git status
```

Expected: 13 new commits since the MVP's `README.md` commit (this wave's spec, plan, and Tasks 1-12's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Visual dashboard, live config/metric editor, extra domain depth — Waves 2, 3 and 4, not this one.
- Per-level tutorial system (`TutorialOverlay`/`seenTutorials` in `oh-my-kube`) — this wave's onboarding is a single welcome overlay, not a per-level system.
- `PlayerSettings` (theme/locale/`learningMode`) — `oh-my-monitoring` stays single-theme/single-locale for now.
- `bestTime` in `LevelProgress` and any time-based bonus in `scoring.ts` — no session timer is instrumented in this wave.
- A level-to-level `unlocks` graph — the `basics`-before-`challenges` category split is enough for this wave.
- Sandbox mode, secret/hidden achievements, "achievement unlocked" toast animations — achievements only show up in `LevelSelect`'s panel for this wave.
- Updating `docs/Roadmap.md` in the `oh-my-devops` hub — tracked separately, transversal to all 10 games.
- Changing the command engine (`parser.ts`/`simulator.ts`/`monitoring.ts`) or `Terminal.svelte` — unchanged in this wave.
