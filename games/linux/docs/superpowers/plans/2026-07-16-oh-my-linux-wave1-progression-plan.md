# oh-my-linux Wave 1 (progresión y enganche) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 1-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Add progression/engagement to `oh-my-linux` without touching dashboard, config editor, or domain depth (those are Waves 2-4): achievements, `localStorage` save/load, a star-scoring system, 4 new "challenges" levels unlocked only after all 4 "basics" are complete, a runtime level-content validator (fixing the transversal `as unknown as Level` finding), and a one-time onboarding overlay.

**Architecture:** Same SvelteKit 2 + Svelte 5 (runes) + TypeScript SPA, pure/immutable engine, Vitest. No Tauri (never had it). No new production dependency. No new test dependency either — `localStorage` is stubbed with `vi.stubGlobal` instead of adding `jsdom`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-linux-wave1-progression-design.md`

## Global Constraints

- No Tauri. `saveToStorage`/`loadFromStorage` talk to `localStorage` directly, no fallback chain.
- No new `ObjectiveCheck` variants. The 4 new challenge levels combine `cd`/`ls` + `chmod` + `cat` + `ps`/`kill` + `export` using only the 4 existing checks (`cwdEquals`, `commandRan`, `processStatus`, `envVar`). A `chmod` fix is verified transitively through a successful `cat` (same pattern as `basics-02`).
- No `bestTime`/`timeLimit`/cronómetro anywhere — this game has no timers by design.
- `Level` gains two new fields: `category: 'basics' | 'challenges'` (required) and `maxCommands?: number` (optional). Both are retrofitted onto the 4 existing `basics` levels in Task 1.
- `levelValidation.ts` is a hand-written type guard — no schema library.
- No new dependency in `package.json`/`pnpm-lock.yaml` at all, production or dev.
- Every step that changes code shows the complete file — no partial diffs, no "same as Task N".
- Every new pure module (`scoring.ts`, `achievements.ts`, `player.ts`, `levelValidation.ts`, `progression.ts`) gets full Vitest coverage. `.svelte` files stay untested, following this repo's existing convention (only `engine`/`game`/`stores` have `*.test.ts` files today).

---

## Task 1: Extend `Level`/`LevelProgress` types; retrofit basics levels

**Files:**
- Edit: `src/lib/game/objectives.ts`
- Edit: `src/lib/game/levelManager.test.ts`, `src/lib/stores/game.test.ts` (type-fix only, minimal)
- Edit: `src/levels/basics-01.json`, `basics-02.json`, `basics-03.json`, `basics-04.json`

**Interfaces:**
- Produces: `LevelCategory`, `Level.category`, `Level.maxCommands`, new `LevelProgress` interface — consumed by every later task.

- [ ] **Step 1: Edit `src/lib/game/objectives.ts`**

```ts
import type { LinuxState, LinuxVerb, ProcessStatus } from '../engine/filesystem'

export type ObjectiveCheck =
  | { type: 'cwdEquals'; path: string }
  | { type: 'commandRan'; verb: LinuxVerb }
  | { type: 'processStatus'; pid: number; status: ProcessStatus }
  | { type: 'envVar'; name: string; value: string }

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
  initialState: LinuxState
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

- [ ] **Step 2: Run the type checker to see it fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm check
```

Expected: FAIL — `src/lib/game/levelManager.test.ts` and `src/lib/stores/game.test.ts` construct `Level` object literals without the new required `category` field ("Property 'category' is missing in type ... but required in type 'Level'").

- [ ] **Step 3: Fix `src/lib/game/levelManager.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { LinuxState, ParsedCommand } from '../engine/filesystem'
import type { Level } from './objectives'

function baseState(overrides: Partial<LinuxState> = {}): LinuxState {
  return {
    filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
    cwd: '/',
    processes: {},
    env: {},
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('cwdEquals matches the current working directory', () => {
    const state = baseState({ cwd: '/home/user/docs' })
    expect(checkObjective({ type: 'cwdEquals', path: '/home/user/docs' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'cwdEquals', path: '/home/user' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'ls' }]
    expect(checkObjective({ type: 'commandRan', verb: 'ls' }, baseState(), ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'cd' }, baseState(), ranCommands)).toBe(false)
  })

  it('processStatus matches the status of the given pid', () => {
    const state = baseState({ processes: { '4821': { name: 'runaway-worker', status: 'killed' } } })
    expect(checkObjective({ type: 'processStatus', pid: 4821, status: 'killed' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'processStatus', pid: 4821, status: 'running' }, state, [])).toBe(false)
  })

  it('processStatus is false when the pid does not exist', () => {
    expect(checkObjective({ type: 'processStatus', pid: 9999, status: 'killed' }, baseState(), [])).toBe(false)
  })

  it('envVar matches the name/value pair in the env map', () => {
    const state = baseState({ env: { API_TOKEN: 'prod-9f1a' } })
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'prod-9f1a' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'wrong' }, state, [])).toBe(false)
  })

  it('envVar is false when the variable is not set', () => {
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'prod-9f1a' }, baseState(), [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: baseState(),
      objectives: [
        { description: 'a', check: { type: 'cwdEquals', path: '/' } },
        { description: 'b', check: { type: 'cwdEquals', path: '/nope' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, baseState(), [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test', title: 'RT', description: '', category: 'basics',
      initialState: baseState(), objectives: [], hints: [],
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
      initialState: baseState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })

  it('preserves the category field through registration', () => {
    const level: Level = {
      id: 'registry-test-3', title: 'RT3', description: '', category: 'challenges',
      initialState: baseState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test-3')?.category).toBe('challenges')
  })
})
```

- [ ] **Step 4: Fix `testLevel()` in `src/lib/stores/game.test.ts`**

Only the helper function changes in this task — the rest of the file (and the new describe blocks for `commandCount`/`revealHint`/`completeLevel`/stat wiring) is rewritten in full in Task 6, once `player.ts`/`scoring.ts` exist. For now, just add `category: 'basics'`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { linuxState } from './linux'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      filesystem: {
        '/': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/home': { type: 'dir', permissions: 'rwxr-xr-x' },
      },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [{ description: 'succeed', check: { type: 'cwdEquals', path: '/home' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets linux state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cd home')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        filesystem: {
          '/': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/etc': { type: 'dir', permissions: 'rwxr-xr-x' },
        },
        cwd: '/etc',
        processes: {},
        env: {},
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(linuxState).cwd).toBe('/etc')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cd home')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('cd nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('ls')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('ls')
  })

  it('handles the clear builtin without touching linux state', () => {
    const before = get(linuxState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(linuxState)).toEqual(before)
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

- [ ] **Step 5: Retrofit the 4 basics JSON levels with `category`/`maxCommands`**

`maxCommands` is set to the exact length of each level's scripted solution in `src/levels/index.test.ts` (`basics-01`: 2, `basics-02`: 2, `basics-03`: 2, `basics-04`: 1) so 3-star play is achievable end to end from day one.

Create/overwrite `src/levels/basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "El archivo perdido",
  "description": "Alguien dejó un archivo de configuración en algún lado de tu home. Navegá con cd y listá el contenido con ls hasta encontrar la carpeta que lo tiene.",
  "category": "basics",
  "maxCommands": 2,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/fotos": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/docs": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/docs/config.txt": { "type": "file", "permissions": "rw-r--r--", "content": "puerto=8080" }
    },
    "cwd": "/home/user",
    "processes": {},
    "env": {}
  },
  "objectives": [
    { "description": "Llegá a la carpeta que tiene el archivo", "check": { "type": "cwdEquals", "path": "/home/user/docs" } },
    { "description": "Listá el contenido de esa carpeta", "check": { "type": "commandRan", "verb": "ls" } }
  ],
  "hints": ["Probá ls para ver qué hay en tu carpeta actual", "cd docs", "ls"]
}
```

Create/overwrite `src/levels/basics-02.json`:

```json
{
  "id": "basics-02",
  "title": "Permiso denegado",
  "description": "Necesitás leer secreto.txt, pero no tenés permiso de lectura. Arreglalo con chmod y después leelo con cat.",
  "category": "basics",
  "maxCommands": 2,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/secreto.txt": { "type": "file", "permissions": "---r--r--", "content": "clave=hunter2" }
    },
    "cwd": "/home/user",
    "processes": {},
    "env": {}
  },
  "objectives": [
    { "description": "Leé secreto.txt sin que te rebote el permiso", "check": { "type": "commandRan", "verb": "cat" } }
  ],
  "hints": ["cat te va a decir Permission denied", "chmod 644 secreto.txt", "cat secreto.txt"]
}
```

Create/overwrite `src/levels/basics-03.json`:

```json
{
  "id": "basics-03",
  "title": "Proceso fuera de control",
  "description": "Un proceso está consumiendo todos los recursos del sistema. Encontralo con ps y matalo con kill.",
  "category": "basics",
  "maxCommands": 2,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" }
    },
    "cwd": "/",
    "processes": {
      "512": { "name": "sshd", "status": "running" },
      "4821": { "name": "runaway-worker", "status": "running" }
    },
    "env": {}
  },
  "objectives": [
    { "description": "Terminá el proceso runaway-worker", "check": { "type": "processStatus", "pid": 4821, "status": "killed" } }
  ],
  "hints": ["Probá ps para ver los procesos activos", "kill 4821"]
}
```

Create/overwrite `src/levels/basics-04.json`:

```json
{
  "id": "basics-04",
  "title": "Variable de entorno faltante",
  "description": "La aplicación necesita la variable API_TOKEN con el valor 'prod-9f1a' para arrancar. Configurala.",
  "category": "basics",
  "maxCommands": 1,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" }
    },
    "cwd": "/",
    "processes": {},
    "env": {}
  },
  "objectives": [
    { "description": "Definí API_TOKEN con el valor prod-9f1a", "check": { "type": "envVar", "name": "API_TOKEN", "value": "prod-9f1a" } }
  ],
  "hints": ["export API_TOKEN=prod-9f1a"]
}
```

- [ ] **Step 6: Run the full suite to confirm green**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm check && pnpm test
```

Expected: PASS — type errors gone, all existing tests green, the new `preserves the category field through registration` test passes too.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/game/objectives.ts src/lib/game/levelManager.test.ts src/lib/stores/game.test.ts src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json
git commit -m "feat: add category/maxCommands to Level, LevelProgress type"
```

---

## Task 2: Scoring (stars + points)

**Files:**
- Create: `src/lib/game/scoring.ts`
- Test: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1).
- Produces: `calculateScore(level, hintsUsed, commandCount): { score: number; stars: number }` — consumed by Task 6.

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
    initialState: {
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [],
    hints: [],
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star and the base score when hints were used and commands exceed the budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 1, 5)
    expect(result.stars).toBe(1)
    expect(result.score).toBe(100)
  })

  it('gives 2 stars when no hints were used but commands exceed the budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 0, 5)
    expect(result.stars).toBe(2)
    expect(result.score).toBe(150)
  })

  it('gives 3 stars when no hints were used and commands are within budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 0, 2)
    expect(result.stars).toBe(3)
    expect(result.score).toBe(195)
  })

  it('keeps 1 star when hints were used even if commands are within budget, but still applies the budget multiplier', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 2, 2)
    expect(result.stars).toBe(1)
    expect(result.score).toBe(130)
  })

  it('never grants 3 stars when the level has no maxCommands defined', () => {
    const result = calculateScore(testLevel(), 0, 1)
    expect(result.stars).toBe(2)
    expect(result.score).toBe(150)
  })

  it('treats commandCount exactly equal to maxCommands as within budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 3 }), 0, 3)
    expect(result.stars).toBe(3)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./scoring` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/scoring.ts`**

```ts
import type { Level } from './objectives'

const BASE_SCORE = 100
const NO_HINTS_MULTIPLIER = 1.5
const UNDER_MAX_COMMANDS_MULTIPLIER = 1.3

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = 1
  let multiplier = 1

  const usedNoHints = hintsUsed === 0
  const underBudget = level.maxCommands !== undefined && commandCount <= level.maxCommands

  if (usedNoHints) {
    stars = 2
    multiplier *= NO_HINTS_MULTIPLIER
  }

  if (underBudget) {
    if (usedNoHints) stars = 3
    multiplier *= UNDER_MAX_COMMANDS_MULTIPLIER
  }

  const score = Math.round(BASE_SCORE * multiplier)

  return { score, stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `calculateScore` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add star/score calculation"
```

---

## Task 3: Achievements

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Test: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1).
- Produces: `PlayerStats`, `Achievement`, `checkAchievements(progress, stats, totalLevels?): string[]`, `getAllAchievements(): Achievement[]` — consumed by Task 4 (`PlayerStats` type) and Task 7 (`LevelSelect.svelte`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0, ...overrides }
}

describe('checkAchievements', () => {
  it('returns no achievements for a fresh player', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })

  it('unlocks first-cat after reading one file', () => {
    expect(checkAchievements({}, stats({ filesRead: 1 }), 8)).toContain('first-cat')
  })

  it('unlocks first-chmod-fix after one successful chmod', () => {
    expect(checkAchievements({}, stats({ permissionsChanged: 1 }), 8)).toContain('first-chmod-fix')
  })

  it('unlocks first-kill after one successful kill', () => {
    expect(checkAchievements({}, stats({ processesKilled: 1 }), 8)).toContain('first-kill')
  })

  it('does not unlock all-levels-complete until every level is completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('all-levels-complete')
  })

  it('unlocks all-levels-complete when completed count reaches totalLevels', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 0; i < 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).toContain('all-levels-complete')
  })

  it('unlocks perfectionist only when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 0; i < 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: i === 0 ? 2 : 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('perfectionist')

    progress['level-0'] = { completed: true, stars: 3, hintsUsed: 0 }
    expect(checkAchievements(progress, stats(), 8)).toContain('perfectionist')
  })

  it('getAllAchievements returns all 5 achievement definitions', () => {
    expect(getAllAchievements()).toHaveLength(5)
  })

  it('every achievement has a non-empty Spanish title and description', () => {
    for (const achievement of getAllAchievements()) {
      expect(achievement.title.length).toBeGreaterThan(0)
      expect(achievement.description.length).toBeGreaterThan(0)
    }
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  filesRead: number
  permissionsChanged: number
  processesKilled: number
  envVarsSet: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-cat',
    title: 'Primer vistazo',
    description: 'Leé un archivo con cat por primera vez',
    check: (_, stats) => stats.filesRead >= 1,
  },
  {
    id: 'first-chmod-fix',
    title: 'Permiso concedido',
    description: 'Cambiá los permisos de un archivo con chmod por primera vez',
    check: (_, stats) => stats.permissionsChanged >= 1,
  },
  {
    id: 'first-kill',
    title: 'Mano dura',
    description: 'Terminá un proceso con kill por primera vez',
    check: (_, stats) => stats.processesKilled >= 1,
  },
  {
    id: 'all-levels-complete',
    title: 'Terminal domada',
    description: 'Completá todos los niveles',
    check: (progress, _stats, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Sin margen de error',
    description: 'Conseguí 3 estrellas en todos los niveles',
    check: (progress, _stats, totalLevels) =>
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `checkAchievements`/`getAllAchievements` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/gamification/achievements.ts src/lib/gamification/achievements.test.ts
git commit -m "feat: add achievements (first-cat, first-chmod-fix, first-kill, all-levels-complete, perfectionist)"
```

---

## Task 4: Player save/load store

**Files:**
- Create: `src/lib/stores/player.ts`
- Test: `src/lib/stores/player.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1), `PlayerStats` from `../gamification/achievements` (Task 3).
- Produces: `PlayerSave`, `playerSave` store, `updateLevelProgress`, `incrementFilesRead`, `incrementPermissionsChanged`, `incrementProcessesKilled`, `incrementEnvVarsSet`, `setHasSeenOnboarding`, `saveToStorage`, `loadFromStorage` — consumed by Task 6 (`game.ts`) and Task 7 (`LevelSelect.svelte`, `OnboardingOverlay.svelte`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementFilesRead,
  incrementPermissionsChanged,
  incrementProcessesKilled,
  incrementEnvVarsSet,
  setHasSeenOnboarding,
  saveToStorage,
  loadFromStorage,
} from './player'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
    key: () => null,
    get length() {
      return store.size
    },
  } as Storage
}

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    totalScore: 0,
    stats: { filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0 },
    hasSeenOnboarding: false,
  })
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage())
  resetPlayerSave()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('updateLevelProgress', () => {
  it('stores a new level progress entry', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
  })

  it('keeps the best stars across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(2)
  })

  it('keeps the lowest hintsUsed across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 3 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('keeps the lowest bestCommands across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 10 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 4 })
    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(4)
  })

  it('recomputes totalScore from stars across all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 0 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('stat incrementers', () => {
  it('incrementFilesRead increases stats.filesRead by 1', () => {
    incrementFilesRead()
    incrementFilesRead()
    expect(get(playerSave).stats.filesRead).toBe(2)
  })

  it('incrementPermissionsChanged increases stats.permissionsChanged by 1', () => {
    incrementPermissionsChanged()
    expect(get(playerSave).stats.permissionsChanged).toBe(1)
  })

  it('incrementProcessesKilled increases stats.processesKilled by 1', () => {
    incrementProcessesKilled()
    expect(get(playerSave).stats.processesKilled).toBe(1)
  })

  it('incrementEnvVarsSet increases stats.envVarsSet by 1', () => {
    incrementEnvVarsSet()
    expect(get(playerSave).stats.envVarsSet).toBe(1)
  })
})

describe('setHasSeenOnboarding', () => {
  it('updates the flag and persists immediately', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
    expect(localStorage.getItem('oh-my-linux-save')).not.toBeNull()
  })
})

describe('saveToStorage / loadFromStorage', () => {
  it('round-trips the current save through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    saveToStorage()

    resetPlayerSave()
    loadFromStorage()

    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
  })

  it('does nothing when there is no saved data', () => {
    loadFromStorage()
    expect(get(playerSave).levels).toEqual({})
  })

  it('falls back to defaults when the stored JSON is corrupted', () => {
    localStorage.setItem('oh-my-linux-save', '{not valid json')
    loadFromStorage()
    expect(get(playerSave).levels).toEqual({})
  })

  it('merges a partial saved object with defaults, filling missing stats', () => {
    localStorage.setItem('oh-my-linux-save', JSON.stringify({ hasSeenOnboarding: true }))
    loadFromStorage()

    const saved = get(playerSave)
    expect(saved.hasSeenOnboarding).toBe(true)
    expect(saved.stats).toEqual({ filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0 })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./player` module does not exist yet.

- [ ] **Step 3: Create `src/lib/stores/player.ts`**

```ts
import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-linux-save'
const STARS_SCORE_MULTIPLIER = 100

const defaultSave: PlayerSave = {
  levels: {},
  totalScore: 0,
  stats: {
    filesRead: 0,
    permissionsChanged: 0,
    processesKilled: 0,
    envVarsSet: 0,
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
    const totalScore = Object.values(updatedLevels).reduce(
      (sum, lp) => sum + lp.stars * STARS_SCORE_MULTIPLIER,
      0,
    )

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function incrementFilesRead(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, filesRead: $p.stats.filesRead + 1 },
  }))
}

export function incrementPermissionsChanged(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, permissionsChanged: $p.stats.permissionsChanged + 1 },
  }))
}

export function incrementProcessesKilled(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, processesKilled: $p.stats.processesKilled + 1 },
  }))
}

export function incrementEnvVarsSet(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, envVarsSet: $p.stats.envVarsSet + 1 },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToStorage()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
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
    // corrupted localStorage data, use defaults
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `player.ts` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add playerSave store with localStorage persistence"
```

---

## Task 5: Runtime level validation guard (fixes the `as unknown as Level` finding)

**Files:**
- Create: `src/lib/game/levelValidation.ts`
- Test: `src/lib/game/levelValidation.test.ts`
- Edit: `src/levels/index.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1).
- Produces: `validateLevel(raw: unknown, source: string): Level`, `LevelValidationError` — consumed by `src/levels/index.ts` now, and by Task 8 when the challenge levels are added.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'
import { validateLevel, LevelValidationError } from './levelValidation'

function validRawLevel(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'test-level',
    title: 'Test',
    description: 'A test level',
    category: 'basics',
    initialState: {
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [{ description: 'do a thing', check: { type: 'cwdEquals', path: '/' } }],
    hints: ['try this'],
    ...overrides,
  }
}

describe('validateLevel', () => {
  it('accepts a well-formed level and returns it typed as Level', () => {
    const level = validateLevel(validRawLevel(), 'test.json')
    expect(level.id).toBe('test-level')
  })

  it('accepts an optional maxCommands when it is a positive number', () => {
    const level = validateLevel(validRawLevel({ maxCommands: 3 }), 'test.json')
    expect(level.maxCommands).toBe(3)
  })

  it('throws when the raw value is not an object', () => {
    expect(() => validateLevel(null, 'test.json')).toThrow(LevelValidationError)
    expect(() => validateLevel('nope', 'test.json')).toThrow(LevelValidationError)
  })

  it('throws with the field name when id is missing', () => {
    const raw = validRawLevel({ id: undefined })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/field "id"/)
  })

  it('throws when category is not "basics" or "challenges"', () => {
    const raw = validRawLevel({ category: 'expert' })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/field "category"/)
  })

  it('throws when maxCommands is present but not a positive number', () => {
    const raw = validRawLevel({ maxCommands: 0 })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/field "maxCommands"/)
  })

  it('throws when initialState.filesystem is missing the root path', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/home': { type: 'dir', permissions: 'rwxr-xr-x' } },
        cwd: '/home',
        processes: {},
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/initialState\.filesystem/)
  })

  it('throws when a filesystem entry has an invalid permissions string', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/': { type: 'dir', permissions: 'not-valid' } },
        cwd: '/',
        processes: {},
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/permissions/)
  })

  it('throws when initialState.cwd does not exist in the filesystem', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
        cwd: '/nope',
        processes: {},
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/initialState\.cwd/)
  })

  it('throws when a process entry has an invalid status', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
        cwd: '/',
        processes: { '1': { name: 'worker', status: 'sleeping' } },
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/status/)
  })

  it('throws when objectives is empty', () => {
    const raw = validRawLevel({ objectives: [] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/objectives/)
  })

  it('throws when an objective check has an unknown type', () => {
    const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'teleport' } }] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/check\.type/)
  })

  it('throws when a commandRan check references an unknown verb', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'rm' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/verb/)
  })

  it('throws when a processStatus check has a non-numeric pid', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'processStatus', pid: '123', status: 'killed' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/pid/)
  })

  it('throws when an envVar check is missing value', () => {
    const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'envVar', name: 'X' } }] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/value/)
  })

  it('throws when hints is not an array of strings', () => {
    const raw = validRawLevel({ hints: ['ok', 42] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/hints/)
  })

  it('logs the error to the console before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => validateLevel(validRawLevel({ id: undefined }), 'test.json')).toThrow()
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./levelValidation` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level } from './objectives'

export class LevelValidationError extends Error {
  constructor(levelId: string, field: string, reason: string) {
    super(`Invalid level "${levelId}": field "${field}" ${reason}`)
    this.name = 'LevelValidationError'
  }
}

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges'])
const VALID_ENTRY_TYPES: ReadonlySet<string> = new Set(['file', 'dir'])
const VALID_PROCESS_STATUSES: ReadonlySet<string> = new Set(['running', 'killed'])
const VALID_VERBS: ReadonlySet<string> = new Set(['ls', 'cd', 'cat', 'chmod', 'ps', 'kill', 'export'])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set(['cwdEquals', 'commandRan', 'processStatus', 'envVar'])
const PERMISSIONS_PATTERN = /^[r-][w-][x-][r-][w-][x-][r-][w-][x-]$/

function fail(levelId: string, field: string, reason: string): never {
  const error = new LevelValidationError(levelId, field, reason)
  console.error(error.message)
  throw error
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireRecord(value: unknown, levelId: string, field: string): Record<string, unknown> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  return value
}

function requireNonEmptyString(value: unknown, levelId: string, field: string): string {
  if (typeof value !== 'string') fail(levelId, field, `must be a string, got ${JSON.stringify(value)}`)
  if (value.length === 0) fail(levelId, field, 'must not be empty')
  return value
}

function validateFileSystemEntry(value: unknown, levelId: string, path: string): void {
  const field = `initialState.filesystem["${path}"]`
  const entry = requireRecord(value, levelId, field)

  const type = entry.type
  if (typeof type !== 'string') fail(levelId, `${field}.type`, `must be a string, got ${JSON.stringify(type)}`)
  if (!VALID_ENTRY_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be "file" or "dir", got ${JSON.stringify(type)}`)
  }

  const permissions = entry.permissions
  if (typeof permissions !== 'string') {
    fail(levelId, `${field}.permissions`, `must be a string, got ${JSON.stringify(permissions)}`)
  }
  if (!PERMISSIONS_PATTERN.test(permissions)) {
    fail(levelId, `${field}.permissions`, `must be a 9-character rwx string, got ${JSON.stringify(permissions)}`)
  }

  const content = entry.content
  if (content !== undefined && typeof content !== 'string') {
    fail(levelId, `${field}.content`, 'must be a string when present')
  }
}

function validateProcessEntry(value: unknown, levelId: string, pid: string): void {
  const field = `initialState.processes["${pid}"]`
  const entry = requireRecord(value, levelId, field)

  const name = entry.name
  if (typeof name !== 'string') fail(levelId, `${field}.name`, `must be a string, got ${JSON.stringify(name)}`)
  if (name.length === 0) fail(levelId, `${field}.name`, 'must not be empty')

  const status = entry.status
  if (typeof status !== 'string') fail(levelId, `${field}.status`, `must be a string, got ${JSON.stringify(status)}`)
  if (!VALID_PROCESS_STATUSES.has(status)) {
    fail(levelId, `${field}.status`, `must be "running" or "killed", got ${JSON.stringify(status)}`)
  }
}

function validateInitialState(value: unknown, levelId: string): void {
  const state = requireRecord(value, levelId, 'initialState')

  const filesystem = requireRecord(state.filesystem, levelId, 'initialState.filesystem')
  for (const [path, entry] of Object.entries(filesystem)) {
    validateFileSystemEntry(entry, levelId, path)
  }
  if (!('/' in filesystem)) {
    fail(levelId, 'initialState.filesystem', 'must include the root path "/"')
  }

  const cwd = state.cwd
  if (typeof cwd !== 'string') fail(levelId, 'initialState.cwd', `must be a string, got ${JSON.stringify(cwd)}`)
  if (cwd.length === 0) fail(levelId, 'initialState.cwd', 'must not be empty')
  if (!(cwd in filesystem)) {
    fail(levelId, 'initialState.cwd', `path "${cwd}" must exist in initialState.filesystem`)
  }

  const processes = requireRecord(state.processes, levelId, 'initialState.processes')
  for (const [pid, entry] of Object.entries(processes)) {
    validateProcessEntry(entry, levelId, pid)
  }

  const env = requireRecord(state.env, levelId, 'initialState.env')
  for (const [key, val] of Object.entries(env)) {
    if (typeof val !== 'string') fail(levelId, `initialState.env["${key}"]`, 'must be a string')
  }
}

function validateObjectiveCheck(value: unknown, levelId: string, index: number): void {
  const field = `objectives[${index}].check`
  const check = requireRecord(value, levelId, field)

  const type = check.type
  if (typeof type !== 'string') fail(levelId, `${field}.type`, `must be a string, got ${JSON.stringify(type)}`)
  if (!VALID_CHECK_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be one of cwdEquals/commandRan/processStatus/envVar, got ${JSON.stringify(type)}`)
  }

  if (type === 'cwdEquals') {
    if (typeof check.path !== 'string') fail(levelId, `${field}.path`, 'must be a string for cwdEquals')
    return
  }

  if (type === 'commandRan') {
    const verb = check.verb
    if (typeof verb !== 'string') fail(levelId, `${field}.verb`, `must be a string, got ${JSON.stringify(verb)}`)
    if (!VALID_VERBS.has(verb)) fail(levelId, `${field}.verb`, `must be a known verb, got ${JSON.stringify(verb)}`)
    return
  }

  if (type === 'processStatus') {
    if (typeof check.pid !== 'number') {
      fail(levelId, `${field}.pid`, `must be a number for processStatus, got ${JSON.stringify(check.pid)}`)
    }
    const status = check.status
    if (typeof status !== 'string') fail(levelId, `${field}.status`, `must be a string, got ${JSON.stringify(status)}`)
    if (!VALID_PROCESS_STATUSES.has(status)) {
      fail(levelId, `${field}.status`, `must be "running" or "killed", got ${JSON.stringify(status)}`)
    }
    return
  }

  // type === 'envVar'
  if (typeof check.name !== 'string') fail(levelId, `${field}.name`, 'must be a string for envVar')
  if (typeof check.value !== 'string') fail(levelId, `${field}.value`, 'must be a string for envVar')
}

function validateObjective(value: unknown, levelId: string, index: number): void {
  const field = `objectives[${index}]`
  const objective = requireRecord(value, levelId, field)
  requireNonEmptyString(objective.description, levelId, `${field}.description`)
  validateObjectiveCheck(objective.check, levelId, index)
}

export function validateLevel(raw: unknown, source: string): Level {
  const level = requireRecord(raw, source, '(root)')

  const id = requireNonEmptyString(level.id, source, 'id')
  requireNonEmptyString(level.title, id, 'title')
  requireNonEmptyString(level.description, id, 'description')

  const category = level.category
  if (typeof category !== 'string') fail(id, 'category', `must be a string, got ${JSON.stringify(category)}`)
  if (!VALID_CATEGORIES.has(category)) {
    fail(id, 'category', `must be "basics" or "challenges", got ${JSON.stringify(category)}`)
  }

  const maxCommands = level.maxCommands
  if (maxCommands !== undefined) {
    if (typeof maxCommands !== 'number') fail(id, 'maxCommands', 'must be a number when present')
    if (maxCommands <= 0) fail(id, 'maxCommands', 'must be a positive number when present')
  }

  validateInitialState(level.initialState, id)

  const objectives = level.objectives
  if (!Array.isArray(objectives)) fail(id, 'objectives', 'must be an array')
  if (objectives.length === 0) fail(id, 'objectives', 'must not be empty')
  objectives.forEach((objective, index) => validateObjective(objective, id, index))

  const hints = level.hints
  if (!Array.isArray(hints)) fail(id, 'hints', 'must be an array')
  if (hints.some((h) => typeof h !== 'string')) fail(id, 'hints', 'must be an array of strings')

  return level as unknown as Level
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `validateLevel` tests green.

- [ ] **Step 5: Wire the guard into `src/levels/index.ts`, replacing the `as unknown as Level` cast**

```ts
import { registerLevel } from '../lib/game/levelManager'
import { validateLevel } from '../lib/game/levelValidation'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

interface LevelSource {
  data: unknown
  source: string
}

const ALL_LEVEL_SOURCES: LevelSource[] = [
  { data: basics01, source: 'basics-01.json' },
  { data: basics02, source: 'basics-02.json' },
  { data: basics03, source: 'basics-03.json' },
  { data: basics04, source: 'basics-04.json' },
]

export function registerAllLevels(): void {
  for (const { data, source } of ALL_LEVEL_SOURCES) {
    const level: Level = validateLevel(data, source)
    registerLevel(level)
  }
}
```

- [ ] **Step 6: Run the full suite to confirm the 4 real levels still validate and register correctly**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test && pnpm check
```

Expected: PASS — `src/levels/index.test.ts` still registers and solves all 4 basics levels (it calls `registerAllLevels()` at import time, so a malformed level here would fail the whole test file loudly).

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts src/levels/index.ts
git commit -m "feat: validate level content at registration instead of blind casting"
```

---

## Task 6: Wire progression into the game store and Game screen

**Files:**
- Edit: `src/lib/stores/game.ts`
- Edit: `src/lib/stores/game.test.ts` (full rewrite)
- Edit: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `calculateScore` from `../game/scoring` (Task 2), `updateLevelProgress`/`saveToStorage`/`incrementFilesRead`/`incrementPermissionsChanged`/`incrementProcessesKilled`/`incrementEnvVarsSet` from `./player` (Task 4).
- Produces: `GameState.commandCount`, `GameState.hintsUsed`, `revealHint()`, `completeLevel()` — consumed by `Game.svelte` in this task, and by `LevelSelect.svelte`/`progression.ts` indirectly (via `playerSave.levels`) in Task 7.

- [ ] **Step 1: Rewrite `src/lib/stores/game.test.ts` with the new failing tests**

```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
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
import { linuxState } from './linux'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
    key: () => null,
    get length() {
      return store.size
    },
  } as Storage
}

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      filesystem: {
        '/': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/home': { type: 'dir', permissions: 'rwxr-xr-x' },
      },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [{ description: 'succeed', check: { type: 'cwdEquals', path: '/home' } }],
    hints: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage())
  playerSave.set({
    levels: {},
    totalScore: 0,
    stats: { filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0 },
    hasSeenOnboarding: false,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('startLevel', () => {
  it('resets linux state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cd home')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        filesystem: {
          '/': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/etc': { type: 'dir', permissions: 'rwxr-xr-x' },
        },
        cwd: '/etc',
        processes: {},
        env: {},
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(linuxState).cwd).toBe('/etc')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cd home')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('cd nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('ls')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('ls')
  })

  it('handles the clear builtin without touching linux state', () => {
    const before = get(linuxState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(linuxState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })

  it('increments commandCount for every recognized command, success or error', () => {
    executeCommand('ls')
    executeCommand('cd nope')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('does not increment commandCount for unrecognized input or clear', () => {
    executeCommand('not a real command')
    executeCommand('clear')

    expect(get(gameState).commandCount).toBe(0)
  })

  it('increments stats.filesRead in the player store on a successful cat', () => {
    startLevel(
      testLevel({
        initialState: {
          filesystem: {
            '/': { type: 'dir', permissions: 'rwxr-xr-x' },
            '/secreto.txt': { type: 'file', permissions: 'rw-r--r--', content: 'x' },
          },
          cwd: '/',
          processes: {},
          env: {},
        },
      }),
    )
    executeCommand('cat secreto.txt')

    expect(get(playerSave).stats.filesRead).toBe(1)
  })

  it('does not increment stats on a failed command', () => {
    executeCommand('cat nope.txt')
    expect(get(playerSave).stats.filesRead).toBe(0)
  })

  it('increments stats.permissionsChanged on a successful chmod', () => {
    startLevel(
      testLevel({
        initialState: {
          filesystem: {
            '/': { type: 'dir', permissions: 'rwxr-xr-x' },
            '/f.txt': { type: 'file', permissions: '---r--r--' },
          },
          cwd: '/',
          processes: {},
          env: {},
        },
      }),
    )
    executeCommand('chmod 644 f.txt')

    expect(get(playerSave).stats.permissionsChanged).toBe(1)
  })

  it('increments stats.processesKilled on a successful kill', () => {
    startLevel(
      testLevel({
        initialState: {
          filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
          cwd: '/',
          processes: { '99': { name: 'worker', status: 'running' } },
          env: {},
        },
      }),
    )
    executeCommand('kill 99')

    expect(get(playerSave).stats.processesKilled).toBe(1)
  })

  it('increments stats.envVarsSet on a successful export', () => {
    executeCommand('export FOO=bar')
    expect(get(playerSave).stats.envVarsSet).toBe(1)
  })
})

describe('revealHint', () => {
  it('returns hints one at a time and increments hintsUsed', () => {
    startLevel(testLevel({ hints: ['first', 'second'] }))

    expect(revealHint()).toBe('first')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(revealHint()).toBe('second')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    startLevel(testLevel({ hints: ['only'] }))
    revealHint()
    expect(revealHint()).toBeNull()
  })

  it('returns null when there is no current level', () => {
    setScreen('select')
    gameState.update((g) => ({ ...g, currentLevel: null }))
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  it('returns null when the level is not complete', () => {
    startLevel(testLevel())
    expect(completeLevel()).toBeNull()
  })

  it('returns a score and stars once the level is solved', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('cd home')

    const result = completeLevel()
    expect(result).not.toBeNull()
    expect(result?.stars).toBe(3)
  })

  it('persists the result into the player store', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('cd home')
    completeLevel()

    expect(get(playerSave).levels['test-level'].completed).toBe(true)
    expect(get(playerSave).levels['test-level'].stars).toBe(3)
  })

  it('only persists once even if called again after more commands', () => {
    startLevel(testLevel({ maxCommands: 5 }))
    executeCommand('cd home')
    completeLevel()
    executeCommand('ls')

    expect(completeLevel()).toBeNull()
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
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `commandCount`/`hintsUsed`/`revealHint`/`completeLevel` don't exist yet on `game.ts`.

- [ ] **Step 3: Rewrite `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand, LinuxVerb } from '../engine/filesystem'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { linuxState, resetLinuxState } from './linux'
import {
  updateLevelProgress,
  saveToStorage,
  incrementFilesRead,
  incrementPermissionsChanged,
  incrementProcessesKilled,
  incrementEnvVarsSet,
} from './player'

export type GameScreen = 'select' | 'game'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  commandCount: number
  hintsUsed: number
  resultShown: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  commandCount: 0,
  hintsUsed: 0,
  resultShown: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetLinuxState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

const STAT_INCREMENTERS: Partial<Record<LinuxVerb, () => void>> = {
  cat: incrementFilesRead,
  chmod: incrementPermissionsChanged,
  kill: incrementProcessesKilled,
  export: incrementEnvVarsSet,
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(linuxState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(linuxState)
  const result = applyCommand(state, cmd)
  linuxState.set(result.state)

  if (!result.error) {
    STAT_INCREMENTERS[cmd.verb]?.()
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
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.hintsUsed >= $g.currentLevel.hints.length) return null

  const hint = $g.currentLevel.hints[$g.hintsUsed]
  gameState.update((g) => ({ ...g, hintsUsed: g.hintsUsed + 1 }))
  return hint
}

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || $g.resultShown) return null
  if ($g.objectiveResults.length === 0 || !$g.objectiveResults.every(Boolean)) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  saveToStorage()
  gameState.update((g) => ({ ...g, resultShown: true }))

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — all `game.ts` tests green, including the new `commandCount`/`revealHint`/`completeLevel`/stat-wiring ones.

- [ ] **Step 5: Rewrite `src/screens/Game.svelte`**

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
    if ($isLevelComplete) {
      const res = completeLevel()
      if (res) result = res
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
      <p class="complete">
        ¡Nivel completo! {'⭐'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)} · {result.score} pts
      </p>
    {/if}

    <div class="hints">
      <div class="hints-header">
        <span>Pistas ({revealedHints.length}/{totalHints})</span>
        <button onclick={onRevealHint} disabled={allHintsRevealed || totalHints === 0}>
          Ver otra pista
        </button>
      </div>
      {#if revealedHints.length > 0}
        <ul class="hints-list">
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

  .hints { margin-top: 16px; }

  .hints-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    color: var(--text-muted);
  }

  .hints-header button {
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--text);
    padding: 4px 10px;
    cursor: pointer;
    font-size: 13px;
  }

  .hints-header button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .hints-list {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--yellow);
    font-size: 13px;
  }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 6: Run the full suite and the type checker**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test && pnpm check
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/stores/game.ts src/lib/stores/game.test.ts src/screens/Game.svelte
git commit -m "feat: wire hints/commands/scoring into the game store and Game screen"
```

---

## Task 7: Unlock rule, level select UI, onboarding overlay

**Files:**
- Create: `src/lib/game/progression.ts`
- Test: `src/lib/game/progression.test.ts`
- Edit: `src/screens/LevelSelect.svelte`
- Create: `src/components/OnboardingOverlay.svelte`
- Edit: `src/routes/+layout.svelte`

**Interfaces:**
- Consumes: `Level`/`LevelProgress` from `../game/objectives` (Task 1), `playerSave`/`setHasSeenOnboarding`/`loadFromStorage` from `../lib/stores/player` (Task 4), `getAllAchievements`/`checkAchievements` from `../lib/gamification/achievements` (Task 3).
- Produces: `areBasicsComplete`, `isLevelLocked` — consumed by `LevelSelect.svelte`.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/progression.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { areBasicsComplete, isLevelLocked } from './progression'
import type { Level, LevelProgress } from './objectives'

function level(id: string, category: 'basics' | 'challenges'): Level {
  return {
    id,
    title: id,
    description: '',
    category,
    initialState: { filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } }, cwd: '/', processes: {}, env: {} },
    objectives: [],
    hints: [],
  }
}

const ALL_LEVELS: Level[] = [
  level('basics-01', 'basics'),
  level('basics-02', 'basics'),
  level('challenges-01', 'challenges'),
]

describe('areBasicsComplete', () => {
  it('is false when no basics levels are completed', () => {
    expect(areBasicsComplete({}, ALL_LEVELS)).toBe(false)
  })

  it('is false when only some basics levels are completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(areBasicsComplete(progress, ALL_LEVELS)).toBe(false)
  })

  it('is true when every basics level is completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 2, hintsUsed: 1 },
    }
    expect(areBasicsComplete(progress, ALL_LEVELS)).toBe(true)
  })

  it('is false when there are no basics levels at all', () => {
    expect(areBasicsComplete({}, [level('challenges-01', 'challenges')])).toBe(false)
  })
})

describe('isLevelLocked', () => {
  it('never locks a basics level', () => {
    expect(isLevelLocked(level('basics-01', 'basics'), {}, ALL_LEVELS)).toBe(false)
  })

  it('locks a challenges level when basics are not all complete', () => {
    expect(isLevelLocked(level('challenges-01', 'challenges'), {}, ALL_LEVELS)).toBe(true)
  })

  it('unlocks a challenges level once all basics are complete', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelLocked(level('challenges-01', 'challenges'), progress, ALL_LEVELS)).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — `./progression` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/progression.ts`**

```ts
import type { Level, LevelProgress } from './objectives'

export function areBasicsComplete(
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  const basics = allLevels.filter((l) => l.category === 'basics')
  return basics.length > 0 && basics.every((l) => levels[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  if (level.category !== 'challenges') return false
  return !areBasicsComplete(levels, allLevels)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS.

- [ ] **Step 5: Create `src/components/OnboardingOverlay.svelte`**

```svelte
<script lang="ts">
  interface Props {
    onDismiss: () => void
  }

  let { onDismiss }: Props = $props()
</script>

<div class="overlay">
  <div class="card">
    <div class="icon">💻</div>
    <h2>Bienvenido a la terminal</h2>
    <p>
      Este juego simula una shell real de Linux. Vas a escribir comandos de verdad
      (<code>ls</code>, <code>cd</code>, <code>cat</code>, <code>chmod</code>, <code>ps</code>,
      <code>kill</code>, <code>export</code>) en la terminal de abajo para resolver cada nivel.
    </p>
    <ul class="tips">
      <li>
        Los comandos que sólo cambian estado (<code>cd</code>, <code>chmod</code>, <code>kill</code>,
        <code>export</code>) no imprimen nada si salen bien — es el comportamiento real de bash.
      </li>
      <li>Usá el botón de pistas si te trabás; cada pista que pedís resta una estrella posible.</li>
      <li>Los niveles "challenges" se destraban cuando completás los 4 básicos.</li>
    </ul>
    <button onclick={onDismiss}>Entendido, ¡a jugar! →</button>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10;
  }

  .card {
    max-width: 480px;
    width: calc(100% - 32px);
    padding: 32px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    text-align: center;
  }

  .icon { font-size: 40px; margin-bottom: 8px; }

  h2 { margin-bottom: 12px; }

  p { color: var(--text-muted); margin-bottom: 16px; line-height: 1.5; }

  code {
    background: var(--bg-overlay);
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 0.9em;
  }

  .tips {
    text-align: left;
    list-style: disc;
    padding-left: 20px;
    color: var(--text-muted);
    font-size: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 24px;
  }

  button {
    background: var(--blue);
    border: none;
    border-radius: 6px;
    color: var(--bg);
    padding: 10px 20px;
    font-weight: bold;
    cursor: pointer;
  }
</style>
```

- [ ] **Step 6: Rewrite `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave, setHasSeenOnboarding } from '../lib/stores/player'
  import { isLevelLocked } from '../lib/game/progression'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'
  import OnboardingOverlay from '../components/OnboardingOverlay.svelte'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  const earnedAchievements = $derived(
    checkAchievements($playerSave.levels, $playerSave.stats, levels.length),
  )

  function onSelect(level: (typeof levels)[number]) {
    if (isLevelLocked(level, $playerSave.levels, levels)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-linux</h1>
  <p>Elegí un nivel para empezar</p>
  <p class="achievements-summary">🏆 {earnedAchievements.length}/{allAchievements.length} logros</p>

  <ul>
    {#each levels as level (level.id)}
      {@const locked = isLevelLocked(level, $playerSave.levels, levels)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button onclick={() => onSelect(level)} disabled={locked} class:locked>
          <span class="title">
            {#if locked}<span class="lock-icon">🔒</span>{/if}
            {level.title}
          </span>
          <span class="desc">{level.description}</span>
          {#if progress?.completed}
            <span class="stars">{'⭐'.repeat(progress.stars)}{'☆'.repeat(3 - progress.stars)}</span>
          {:else if locked}
            <span class="hint-text">Completá todos los niveles básicos para destrabarlo</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
</div>

{#if !$playerSave.hasSeenOnboarding}
  <OnboardingOverlay onDismiss={() => setHasSeenOnboarding(true)} />
{/if}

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

  .achievements-summary {
    font-size: 14px;
    margin-bottom: 24px;
  }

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

  button:hover { border-color: var(--blue); }

  button.locked {
    opacity: 0.55;
    cursor: not-allowed;
  }

  button.locked:hover { border-color: var(--border); }

  .title { font-weight: bold; display: flex; align-items: center; gap: 6px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { font-size: 14px; }

  .hint-text { font-size: 12px; color: var(--orange); }

  .lock-icon { font-size: 13px; }
</style>
```

- [ ] **Step 7: Edit `src/routes/+layout.svelte` to hydrate the save on mount**

```svelte
<script lang="ts">
  import '../app.css'
  import { onMount } from 'svelte'
  import { registerAllLevels } from '../levels'
  import { loadFromStorage } from '../lib/stores/player'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  onMount(() => {
    loadFromStorage()
  })

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
```

- [ ] **Step 8: Run the full suite and the type checker**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test && pnpm check
```

Expected: PASS. (`.svelte` files are not covered by Vitest in this repo — this step is verifying nothing else broke, plus the type checker walks the new `.svelte` files too.)

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/lib/game/progression.ts src/lib/game/progression.test.ts src/components/OnboardingOverlay.svelte src/screens/LevelSelect.svelte src/routes/+layout.svelte
git commit -m "feat: lock challenges until basics are complete, add onboarding overlay"
```

---

## Task 8: 4 new "challenges" levels

**Files:**
- Create: `src/levels/challenges-01.json`, `challenges-02.json`, `challenges-03.json`, `challenges-04.json`
- Edit: `src/levels/index.ts`
- Edit: `src/levels/index.test.ts`

**Interfaces:**
- Consumes: `validateLevel` from `../lib/game/levelValidation` (Task 5).
- Produces: 4 additional registered `Level`s with `category: 'challenges'`.

Narrative arc: a week of on-call, continuing the tone of the 4 basics levels. Each level combines navigation (`cd`/`ls`) + `chmod` + `cat` + `ps`/`kill` + `export` in one scenario, using only the 4 existing `ObjectiveCheck` types (a `chmod` fix is proved transitively via a successful `cat`, same pattern as `basics-02`).

- [ ] **Step 1: Extend `src/levels/index.test.ts` with the failing assertions**

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { LinuxState, ParsedCommand } from '../lib/engine/filesystem'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['cd docs', 'ls'],
  'basics-02': ['chmod 644 secreto.txt', 'cat secreto.txt'],
  'basics-03': ['ps', 'kill 4821'],
  'basics-04': ['export API_TOKEN=prod-9f1a'],
  'challenges-01': [
    'cd payments',
    'chmod 644 runbook.txt',
    'cat runbook.txt',
    'ps',
    'kill 7002',
    'export DB_HOST=payments-db.internal',
  ],
  'challenges-02': [
    'ls',
    'cd payments-live',
    'chmod 644 runbook.txt',
    'cat runbook.txt',
    'ps',
    'kill 7102',
    'export CACHE_MODE=bypass',
  ],
  'challenges-03': [
    'cd apps',
    'cd billing',
    'chmod 644 incident.log',
    'cat incident.log',
    'ps',
    'kill 8001',
    'export RETRY_LIMIT=3',
  ],
  'challenges-04': [
    'cd checkout',
    'cd logs',
    'chmod 644 postmortem.txt',
    'cat postmortem.txt',
    'ps',
    'kill 9001',
    'export FEATURE_FLAG=rollback-enabled',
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
      let state: LinuxState = level.initialState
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

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: FAIL — only 4 levels registered so far; `challenges-01.json`..`challenges-04.json` don't exist yet.

- [ ] **Step 3: Create `src/levels/challenges-01.json`**

```json
{
  "id": "challenges-01",
  "title": "Guardia nocturna",
  "description": "Son las 3 AM y saltó una alerta: el servicio de pagos está caído. Navegá hasta el runbook del incidente, arreglá sus permisos para poder leerlo, terminá el proceso que lo tiene bloqueado y configurá la variable de entorno que pide para reconectarse a la base de datos.",
  "category": "challenges",
  "maxCommands": 6,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var/incidents": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var/incidents/payments": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var/incidents/payments/runbook.txt": { "type": "file", "permissions": "---r--r--", "content": "1. Matá el proceso payments-lock. 2. Configurá DB_HOST=payments-db.internal." }
    },
    "cwd": "/var/incidents",
    "processes": {
      "7001": { "name": "payments-worker", "status": "running" },
      "7002": { "name": "payments-lock", "status": "running" }
    },
    "env": {}
  },
  "objectives": [
    { "description": "Llegá a la carpeta del incidente de pagos", "check": { "type": "cwdEquals", "path": "/var/incidents/payments" } },
    { "description": "Leé el runbook (vas a necesitar arreglar sus permisos primero)", "check": { "type": "commandRan", "verb": "cat" } },
    { "description": "Terminá el proceso payments-lock", "check": { "type": "processStatus", "pid": 7002, "status": "killed" } },
    { "description": "Configurá DB_HOST con el valor correcto", "check": { "type": "envVar", "name": "DB_HOST", "value": "payments-db.internal" } }
  ],
  "hints": [
    "cd payments",
    "chmod 644 runbook.txt",
    "cat runbook.txt",
    "ps",
    "kill 7002",
    "export DB_HOST=payments-db.internal"
  ]
}
```

- [ ] **Step 4: Create `src/levels/challenges-02.json`**

```json
{
  "id": "challenges-02",
  "title": "El directorio equivocado",
  "description": "Después de una migración quedaron dos carpetas de pagos con nombre parecido. Usá ls para distinguir cuál es la vigente, arreglá el runbook, terminá el proceso que quedó pegado y configurá el modo de caché que pide.",
  "category": "challenges",
  "maxCommands": 7,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var/incidents": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var/incidents/payments-old": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var/incidents/payments-old/runbook.txt": { "type": "file", "permissions": "---r--r--", "content": "Este runbook está desactualizado. Ignoralo." },
      "/var/incidents/payments-live": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/var/incidents/payments-live/runbook.txt": { "type": "file", "permissions": "---r--r--", "content": "Matá el proceso stale-cache-sync (pid 7102) y configurá CACHE_MODE=bypass." }
    },
    "cwd": "/var/incidents",
    "processes": {
      "7101": { "name": "payments-worker", "status": "running" },
      "7102": { "name": "stale-cache-sync", "status": "running" }
    },
    "env": {}
  },
  "objectives": [
    { "description": "Llegá a la carpeta vigente (payments-live, no payments-old)", "check": { "type": "cwdEquals", "path": "/var/incidents/payments-live" } },
    { "description": "Listá para distinguir las dos carpetas antes de elegir", "check": { "type": "commandRan", "verb": "ls" } },
    { "description": "Terminá el proceso stale-cache-sync", "check": { "type": "processStatus", "pid": 7102, "status": "killed" } },
    { "description": "Configurá CACHE_MODE con el valor correcto", "check": { "type": "envVar", "name": "CACHE_MODE", "value": "bypass" } }
  ],
  "hints": [
    "ls — vas a ver dos carpetas parecidas",
    "cd payments-live",
    "chmod 644 runbook.txt",
    "cat runbook.txt",
    "ps",
    "kill 7102",
    "export CACHE_MODE=bypass"
  ]
}
```

- [ ] **Step 5: Create `src/levels/challenges-03.json`**

```json
{
  "id": "challenges-03",
  "title": "El proceso impostor",
  "description": "Hay dos procesos con nombre parecido corriendo en el servicio de facturación. El log del incidente aclara cuál de los dos hay que terminar — no vale matar el que no es. Navegá, arreglá permisos, leé el log, y configurá el límite de reintentos.",
  "category": "challenges",
  "maxCommands": 7,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv/apps": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv/apps/billing": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv/apps/billing/incident.log": { "type": "file", "permissions": "---r--r--", "content": "Matá payments-sync-worker (pid 8001). No toques payments-sync-backup (pid 8002), ese es el respaldo. Configurá RETRY_LIMIT=3." }
    },
    "cwd": "/srv",
    "processes": {
      "8001": { "name": "payments-sync-worker", "status": "running" },
      "8002": { "name": "payments-sync-backup", "status": "running" }
    },
    "env": {}
  },
  "objectives": [
    { "description": "Llegá a la carpeta de facturación", "check": { "type": "cwdEquals", "path": "/srv/apps/billing" } },
    { "description": "Leé el log del incidente (vas a necesitar arreglar sus permisos primero)", "check": { "type": "commandRan", "verb": "cat" } },
    { "description": "Terminá payments-sync-worker — no el de respaldo", "check": { "type": "processStatus", "pid": 8001, "status": "killed" } },
    { "description": "Configurá RETRY_LIMIT con el valor correcto", "check": { "type": "envVar", "name": "RETRY_LIMIT", "value": "3" } }
  ],
  "hints": [
    "cd apps",
    "cd billing",
    "chmod 644 incident.log",
    "cat incident.log — hay dos procesos parecidos, leé bien cuál matar",
    "ps",
    "kill 8001",
    "export RETRY_LIMIT=3"
  ]
}
```

- [ ] **Step 6: Create `src/levels/challenges-04.json`**

```json
{
  "id": "challenges-04",
  "title": "La causa raíz",
  "description": "El post-mortem del incidente de checkout está en una subcarpeta de logs. A diferencia de los incidentes anteriores, acá no se te dice de antemano qué variable de entorno hay que configurar — sólo lo vas a saber leyendo el archivo.",
  "category": "challenges",
  "maxCommands": 7,
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv/apps": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv/apps/checkout": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv/apps/checkout/logs": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/srv/apps/checkout/logs/postmortem.txt": { "type": "file", "permissions": "---r--r--", "content": "Causa raíz: checkout-worker-9 (pid 9001) quedó zombie tras el deploy. Terminalo. La app necesita FEATURE_FLAG=rollback-enabled para volver a la versión estable." }
    },
    "cwd": "/srv/apps",
    "processes": {
      "9001": { "name": "checkout-worker-9", "status": "running" },
      "9002": { "name": "checkout-worker-10", "status": "running" }
    },
    "env": {}
  },
  "objectives": [
    { "description": "Llegá a la carpeta de logs de checkout", "check": { "type": "cwdEquals", "path": "/srv/apps/checkout/logs" } },
    { "description": "Leé el post-mortem para descubrir la causa raíz", "check": { "type": "commandRan", "verb": "cat" } },
    { "description": "Terminá checkout-worker-9 — es el que quedó zombie", "check": { "type": "processStatus", "pid": 9001, "status": "killed" } },
    { "description": "Configurá FEATURE_FLAG con el valor que descubriste en el log", "check": { "type": "envVar", "name": "FEATURE_FLAG", "value": "rollback-enabled" } }
  ],
  "hints": [
    "cd checkout",
    "cd logs",
    "chmod 644 postmortem.txt",
    "cat postmortem.txt",
    "ps",
    "kill 9001",
    "export FEATURE_FLAG=rollback-enabled"
  ]
}
```

- [ ] **Step 7: Extend `src/levels/index.ts` to register the 4 new levels**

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

interface LevelSource {
  data: unknown
  source: string
}

const ALL_LEVEL_SOURCES: LevelSource[] = [
  { data: basics01, source: 'basics-01.json' },
  { data: basics02, source: 'basics-02.json' },
  { data: basics03, source: 'basics-03.json' },
  { data: basics04, source: 'basics-04.json' },
  { data: challenges01, source: 'challenges-01.json' },
  { data: challenges02, source: 'challenges-02.json' },
  { data: challenges03, source: 'challenges-03.json' },
  { data: challenges04, source: 'challenges-04.json' },
]

export function registerAllLevels(): void {
  for (const { data, source } of ALL_LEVEL_SOURCES) {
    const level: Level = validateLevel(data, source)
    registerLevel(level)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
```

Expected: PASS — 8 levels registered, every scripted solution satisfies its level's objectives, and `registerAllLevels()` running cleanly at import time is itself proof all 8 JSON files pass `validateLevel`.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add src/levels/challenges-01.json src/levels/challenges-02.json src/levels/challenges-03.json src/levels/challenges-04.json src/levels/index.ts src/levels/index.test.ts
git commit -m "feat: add 4 challenges levels combining navigation, chmod, kill and export"
```

---

## Task 9: Final verification and docs

**Files:**
- Edit: `README.md`

- [ ] **Step 1: Run the full verification suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
pnpm test
pnpm check
pnpm build
```

Expected: all three PASS — full Vitest suite green, `svelte-check` reports 0 errors, production build succeeds (`build/index.html` created). If `pnpm build` fails with a flaky `ERR_MODULE_NOT_FOUND`, check for orphaned `vite dev`/`preview` processes in the working directory before suspecting the code (known root cause, documented in the hub's `Roadmap.md` Fase 0 note).

- [ ] **Step 2: Update `README.md`**

```md
# oh-my-linux

Sexto juego del ecosistema oh-my-devops — aprendé Linux y la terminal jugando, con una shell simulada que acepta comandos reales.

## Estado actual: MVP + Wave 1 (progresión y enganche)

- Motor de comandos: `ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export` — sin verbo raíz compartido, como una terminal real.
- Ejecución 100% síncrona y determinística.
- 8 niveles: 4 "basics" (navegación, permisos, procesos, variables de entorno) + 4 "challenges" (escenarios de incidente que combinan los 4 verbos en un solo nivel), desbloqueados recién al completar los 4 básicos.
- Puntaje de 1-3 estrellas por nivel según pistas usadas y comandos vs. presupuesto (`maxCommands`).
- 5 logros (`first-cat`, `first-chmod-fix`, `first-kill`, completar todo, 3 estrellas en todo), visibles como contador compacto en el selector de niveles.
- Progreso guardado en `localStorage` (sin Tauri — este juego nunca lo tuvo).
- Overlay de bienvenida (una única vez, vía `hasSeenOnboarding`).
- El contenido de nivel se valida en runtime al registrarse (`levelValidation.ts`) — un nivel JSON malformado falla fuerte con el id del nivel y el campo específico, en vez de castear silenciosamente.
- Solo terminal (xterm.js) — sin dashboard visual, sin editor de archivos, sin modelo de usuarios/grupos todavía (quedan para las Olas 2-4 de la expansión "make every game a robust product").

Ver `docs/superpowers/specs/2026-07-16-oh-my-linux-mvp-design.md` (MVP) y `docs/superpowers/specs/2026-07-16-oh-my-linux-wave1-progression-design.md` (Wave 1) para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
```

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-linux
git add README.md
git commit -m "docs: update README for Wave 1 (progresión y enganche)"
```
