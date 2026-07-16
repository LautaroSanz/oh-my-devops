# oh-my-git — Wave 1 (Progresión y enganche) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Every task in this plan modifies a shared set of files sequentially (`objectives.ts`, `levelManager.ts`, `game.ts`, `src/levels/index.ts`) and MUST run in order, never in parallel** — later tasks depend on types/functions earlier tasks introduce.

**Goal:** Add Wave 1 (progression/engagement) to `oh-my-git`: player stats + achievements, localStorage save/load, a star/score system, 4 new `challenges` levels gated behind completing the 4 `basics` levels, a one-time onboarding overlay, and a hand-written runtime validation guard that replaces the unguarded `as unknown as Level` cast flagged in the Fase 6 roadmap review.

**Architecture:** Same SvelteKit 2 + Svelte 5 (runes) + TypeScript SPA as the MVP (`2026-07-16-oh-my-git-mvp-plan.md`) — no new architectural layer, no Tauri, no dashboard. Every addition in this wave is either a new pure module (`achievements.ts`, `scoring.ts`, `levelValidation.ts`), a store (`player.ts`), or a wiring change to existing stores/components.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-git-wave1-progression-design.md`

**Reference implementation (concrete, working code) for the categories/shapes being adapted here:** `oh-my-kube`'s `src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/screens/Onboarding.svelte`.

## Global Constraints

- No Tauri. `saveToStorage`/`loadFromStorage` go straight to `localStorage`, synchronously — no `try { Tauri } catch { localStorage }` fallback dance.
- No timers, no `Math.random`, anywhere — same determinism constraint as the MVP. `LevelProgress`/`scoring.ts` have no `bestTime`/`timeLimit` — only `hintsUsed` and `commandCount`/`maxCommands` feed stars and score.
- Merge is still fast-forward only. Every new `challenges` level's scripted solution was executed by hand against the real `simulator.ts` logic before being written down here — do not redesign a level's `initialState`/objectives without re-verifying the solution still reaches them through a valid fast-forward chain.
- `PlayerStats` counts successful verb executions (`commitsCreated`, `branchesCreated`, `mergesRun`, `checkoutsRun`) — including no-op successes (e.g. a `merge` that resolves to "Already up to date." still increments `mergesRun`). It does not count failed commands.
- Unlock is a single category gate (`challenges` locked until every `basics` level is `completed`), not a per-level `unlocks` chain like `oh-my-kube`.
- All prose shown to the player (level titles/descriptions/hints, achievement titles/descriptions, onboarding copy) is in Spanish. Code/types/comments are in English.
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".
- Every task in this plan was built and verified end-to-end (`pnpm test`, `pnpm check`, `pnpm build`) in a scratch copy of the repo before being written down — the code below is the exact, verified version, not a first draft.

---

## Task 1: Level domain types — `category`, `maxCommands`, `LevelProgress`

**Files:**
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/levels/basics-01.json`, `src/levels/basics-02.json`, `src/levels/basics-03.json`, `src/levels/basics-04.json`
- Modify: `src/lib/game/levelManager.test.ts`, `src/lib/stores/game.test.ts` (fixture updates only)

**Interfaces:**
- Produces: `LevelCategory`, `Level.category` (required), `Level.maxCommands` (optional), `LevelProgress` — consumed by every later task in this plan.

This task has no new runtime behavior of its own — it's a schema change. The "RED" signal here is `pnpm check` (a real type error), not a new failing unit test; the fixture updates in Step 4 are the "GREEN" fix.

- [ ] **Step 1: Update `src/lib/game/objectives.ts`**

```ts
import type { GitState, GitVerb, FileStatus } from '../engine/repo'

export type LevelCategory = 'basics' | 'challenges'

export type ObjectiveCheck =
  | { type: 'fileStatus'; path: string; status: FileStatus }
  | { type: 'branchExists'; name: string }
  | { type: 'currentBranch'; name: string }
  | { type: 'branchHead'; name: string; commitId: string }
  | { type: 'commandRan'; verb: GitVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: GitState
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

- [ ] **Step 2: Add `"category": "basics"` to each of the 4 existing level JSON files**

In `src/levels/basics-01.json`, `basics-02.json`, `basics-03.json`, `basics-04.json`, insert a `"category": "basics"` line right after `"description"` (leave everything else in each file unchanged). Example for `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primer commit",
  "description": "Tenés un archivo nuevo sin trackear. Agregalo al staging area y commiteálo.",
  "category": "basics",
  "initialState": {
    "files": { "README.md": "untracked" },
    "commits": {},
    "branches": {},
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Agregá README.md al staging area y commiteálo", "check": { "type": "fileStatus", "path": "README.md", "status": "committed" } },
    { "description": "Debe quedar un commit en main", "check": { "type": "branchHead", "name": "main", "commitId": "c1" } }
  ],
  "hints": ["Probá git add README.md", "git commit -m \"Primer commit\""]
}
```

Apply the same single-line insertion (`"category": "basics",` right after `"description"`) to `basics-02.json`, `basics-03.json`, and `basics-04.json` — do not touch any other field.

- [ ] **Step 3: Run `pnpm check` to see the RED (real type errors from missing `category`)**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: 4 errors, all "Property 'category' is missing in type '...' but required in type 'Level'.", in `src/lib/game/levelManager.test.ts` (3 occurrences) and `src/lib/stores/game.test.ts` (1 occurrence).

- [ ] **Step 4: Fix the fixtures — add `category: 'basics'` to every hand-built `Level` literal in the two test files**

In `src/lib/game/levelManager.test.ts`, the `describe('checkAllObjectives', ...)` block's level literal becomes:

```ts
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' },
      objectives: [
        { description: 'a', check: { type: 'currentBranch', name: 'main' } },
        { description: 'b', check: { type: 'currentBranch', name: 'feature' } },
      ],
      hints: [],
    }
```

The `describe('level registry', ...)` block's two level literals become:

```ts
    const level: Level = { id: 'registry-test', title: 'RT', description: '', category: 'basics', initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' }, objectives: [], hints: [] }
```

```ts
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', category: 'basics', initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' }, objectives: [], hints: [] }
```

In `src/lib/stores/game.test.ts`, `testLevel()` becomes:

```ts
function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      files: { 'README.md': 'untracked' },
      commits: {},
      branches: {},
      currentBranch: 'main',
    },
    objectives: [{ description: 'succeed', check: { type: 'fileStatus', path: 'README.md', status: 'staged' } }],
    hints: [],
  }
}
```

- [ ] **Step 5: Run `pnpm check` and `pnpm test` — verify GREEN**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
pnpm test
```

Expected: `0 ERRORS 0 WARNINGS` from `pnpm check`; all existing tests still pass from `pnpm test`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/game/objectives.ts src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json src/lib/game/levelManager.test.ts src/lib/stores/game.test.ts
git commit -m "feat: add category, maxCommands, and LevelProgress to the Level domain types"
```

---

## Task 2: Achievements module

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Test: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1).
- Produces: `PlayerStats`, `Achievement`, `checkAchievements(progress, stats, totalLevels): string[]`, `getAllAchievements(): Achievement[]` — consumed by Task 3 (`player.ts`) and Task 7 (`game.ts`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from './achievements'

function emptyStats(): PlayerStats {
  return { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 }
}

describe('checkAchievements', () => {
  it('awards "first-commit" when at least one commit has been created', () => {
    const stats = { ...emptyStats(), commitsCreated: 1 }
    const achievements = checkAchievements({}, stats, 8)
    expect(achievements).toContain('first-commit')
  })

  it('awards "first-branch" when at least one branch has been created', () => {
    const stats = { ...emptyStats(), branchesCreated: 1 }
    const achievements = checkAchievements({}, stats, 8)
    expect(achievements).toContain('first-branch')
  })

  it('awards "first-merge" when at least one merge has been run', () => {
    const stats = { ...emptyStats(), mergesRun: 1 }
    const achievements = checkAchievements({}, stats, 8)
    expect(achievements).toContain('first-merge')
  })

  it('awards "git-graduate" when all levels are completed', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).toContain('git-graduate')
  })

  it('does not award "git-graduate" when not all levels are completed', () => {
    const progress: Record<string, LevelProgress> = {
      'level-1': { completed: true, stars: 1, hintsUsed: 0 },
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).not.toContain('git-graduate')
  })

  it('awards "perfectionist" when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).toContain('perfectionist')
  })

  it('does not award "perfectionist" when only some levels have 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'level-1': { completed: true, stars: 3, hintsUsed: 0 },
      'level-2': { completed: true, stars: 1, hintsUsed: 0 },
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).not.toContain('perfectionist')
  })

  it('returns an empty array when nothing has been unlocked', () => {
    const achievements = checkAchievements({}, emptyStats(), 8)
    expect(achievements).toHaveLength(0)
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
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  commitsCreated: number
  branchesCreated: number
  mergesRun: number
  checkoutsRun: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-commit',
    title: 'Primer commit',
    description: 'Creá tu primer commit',
    check: (_, stats) => stats.commitsCreated >= 1,
  },
  {
    id: 'first-branch',
    title: 'Primera rama',
    description: 'Creá tu primera rama',
    check: (_, stats) => stats.branchesCreated >= 1,
  },
  {
    id: 'first-merge',
    title: 'Primer merge',
    description: 'Corré tu primer merge',
    check: (_, stats) => stats.mergesRun >= 1,
  },
  {
    id: 'git-graduate',
    title: 'Graduado de Git',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
  },
]

export function checkAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
  totalLevels: number,
): string[] {
  return ACHIEVEMENTS.filter((a) => a.check(progress, stats, totalLevels)).map((a) => a.id)
}

export function getAllAchievements(): Achievement[] {
  return ACHIEVEMENTS
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all `achievements` tests green, plus every earlier test still passing (71 tests total after this task).

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/gamification
git commit -m "feat: add PlayerStats and achievements module"
```

---

## Task 3: Player store (save/load, stats, onboarding flag)

**Files:**
- Modify: `package.json` (add `jsdom` devDependency)
- Create: `src/lib/stores/player.ts`
- Test: `src/lib/stores/player.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1); `PlayerStats`, `checkAchievements` from `../gamification/achievements` (Task 2).
- Produces: `PlayerSave`, `playerSave` store, `updateLevelProgress`, `incrementStat`, `setHasSeenOnboarding`, `refreshAchievements`, `saveToStorage`, `loadFromStorage` — consumed by Task 7 (`game.ts`), Task 8 (`LevelSelect.svelte`), Task 10 (`Onboarding.svelte`/`+page.svelte`).

This store's tests need `localStorage`, which the plain Node test environment does not provide — this task adds `jsdom` as a devDependency (same package `oh-my-kube` already uses for the identical reason) and opts `player.test.ts` into it with a per-file `// @vitest-environment jsdom` pragma, instead of switching the whole suite's environment (every other test file in this project is pure engine logic with no DOM need).

- [ ] **Step 1: Add `jsdom` to `package.json` devDependencies**

```json
{
  "name": "oh-my-git",
  "version": "0.1.0",
  "description": "Aprendé Git / control de versiones jugando — sexto juego del ecosistema oh-my-devops",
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

- [ ] **Step 2: Install**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm install
```

- [ ] **Step 3: Write the failing tests**

Create `src/lib/stores/player.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementStat,
  setHasSeenOnboarding,
  refreshAchievements,
  saveToStorage,
  loadFromStorage,
} from './player'

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(resetPlayerSave)

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('stats default to all zeros', () => {
    expect(get(playerSave).stats).toEqual({
      commitsCreated: 0,
      branchesCreated: 0,
      mergesRun: 0,
      checkoutsRun: 0,
    })
  })
})

describe('updateLevelProgress', () => {
  beforeEach(resetPlayerSave)

  it('stores a new level result', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
  })

  it('keeps the best stars across repeated attempts', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('keeps the fewest hints used across repeated attempts', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('keeps the lowest bestCommands seen', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 10 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 4 })
    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(4)
  })

  it('recomputes totalScore from all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 0 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('incrementStat', () => {
  beforeEach(resetPlayerSave)

  it('increments the given stat by 1 by default', () => {
    incrementStat('commitsCreated')
    expect(get(playerSave).stats.commitsCreated).toBe(1)
  })

  it('increments by a custom amount', () => {
    incrementStat('mergesRun', 3)
    expect(get(playerSave).stats.mergesRun).toBe(3)
  })

  it('does not affect other stats', () => {
    incrementStat('branchesCreated')
    expect(get(playerSave).stats.checkoutsRun).toBe(0)
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(resetPlayerSave)

  it('sets the flag to true', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })

  it('sets the flag to false', () => {
    setHasSeenOnboarding(true)
    setHasSeenOnboarding(false)
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })
})

describe('refreshAchievements', () => {
  beforeEach(resetPlayerSave)

  it('recomputes achievements from current levels and stats', () => {
    incrementStat('commitsCreated')
    refreshAchievements(8)
    expect(get(playerSave).achievements).toContain('first-commit')
  })
})

describe('saveToStorage / loadFromStorage', () => {
  beforeEach(resetPlayerSave)
  afterEach(() => {
    localStorage.removeItem('oh-my-git-save')
  })

  it('round-trips the current save through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    incrementStat('commitsCreated')
    saveToStorage()

    resetPlayerSave()
    loadFromStorage()

    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).stats.commitsCreated).toBe(1)
  })

  it('fills in fields missing from a save written before they existed', () => {
    const legacy = { levels: {}, achievements: [], totalScore: 0 }
    localStorage.setItem('oh-my-git-save', JSON.stringify(legacy))

    loadFromStorage()

    expect(get(playerSave).hasSeenOnboarding).toBe(false)
    expect(get(playerSave).stats).toEqual({
      commitsCreated: 0,
      branchesCreated: 0,
      mergesRun: 0,
      checkoutsRun: 0,
    })
  })

  it('does nothing when there is no saved data', () => {
    loadFromStorage()
    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 },
      hasSeenOnboarding: false,
    })
  })

  it('ignores corrupted localStorage data and keeps current state', () => {
    localStorage.setItem('oh-my-git-save', '{not valid json')
    incrementStat('mergesRun')
    loadFromStorage()
    expect(get(playerSave).stats.mergesRun).toBe(1)
  })
})
```

- [ ] **Step 4: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `./player` module does not exist yet.

- [ ] **Step 5: Create `src/lib/stores/player.ts`**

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

const STORAGE_KEY = 'oh-my-git-save'

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: {
    commitsCreated: 0,
    branchesCreated: 0,
    mergesRun: 0,
    checkoutsRun: 0,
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

export function incrementStat(key: keyof PlayerStats, amount = 1): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, [key]: $p.stats[key] + amount },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToStorage()
}

export function refreshAchievements(totalLevels: number): void {
  playerSave.update(($p) => ({
    ...$p,
    achievements: checkAchievements($p.levels, $p.stats, totalLevels),
  }))
}

export function saveToStorage(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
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

- [ ] **Step 6: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all `player` tests green (88 tests total after this task), plus every earlier test still passing.

- [ ] **Step 7: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 8: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add package.json pnpm-lock.yaml src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player save/load store (localStorage, no Tauri)"
```

---

## Task 4: Scoring (stars + score)

**Files:**
- Create: `src/lib/game/scoring.ts`
- Test: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1).
- Produces: `calculateScore(level, hintsUsed, commandCount): { score, stars }` — consumed by Task 7 (`game.ts`).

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
    initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' },
    objectives: [],
    hints: ['a', 'b'],
    maxCommands: 5,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star for just completing, with hints used and over maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 2, 10)
    expect(stars).toBe(1)
    expect(score).toBeGreaterThan(0)
  })

  it('gives 2 stars for completing with no hints, but over maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars for no hints and at or under maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 5)
    expect(stars).toBe(3)
  })

  it('caps stars at 1 when any hint was used, even under maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 1, 3)
    expect(stars).toBe(1)
  })

  it('treats a level with no maxCommands as never eligible for the commandCount bonus', () => {
    const { stars } = calculateScore(testLevel({ maxCommands: undefined }), 0, 1)
    expect(stars).toBe(2)
  })

  it('a no-hints run scores strictly higher than a hints-used run with the same commands', () => {
    const withHints = calculateScore(testLevel(), 1, 10)
    const noHints = calculateScore(testLevel(), 0, 10)
    expect(noHints.score).toBeGreaterThan(withHints.score)
  })

  it('an under-maxCommands run scores strictly higher than an over-maxCommands run, both with no hints', () => {
    const overBudget = calculateScore(testLevel(), 0, 10)
    const underBudget = calculateScore(testLevel(), 0, 5)
    expect(underBudget.score).toBeGreaterThan(overBudget.score)
  })
})
```

> Note: an earlier draft of the "does not give 3 stars when hints were used" case asserted `stars === 2`. Running it against the real algorithm shows that's wrong — using **any** hint at all caps stars at **1**, regardless of `commandCount` (the `if (hintsUsed === 0)` gate that raises stars to 2 never fires, so the later `maxCommands` branch has nothing to escalate). The test above encodes the verified behavior — don't "fix" the implementation to match the wrong expectation.

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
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
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all `scoring` tests green (95 tests total after this task), plus every earlier test still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add star/score calculation"
```

---

## Task 5: Level-validation runtime guard (fixes the `as unknown as Level` finding)

**Files:**
- Create: `src/lib/game/levelValidation.ts`
- Test: `src/lib/game/levelValidation.test.ts`
- Modify: `src/lib/game/levelManager.ts` (`registerLevel` now takes `unknown`, validates internally)
- Modify: `src/lib/game/levelManager.test.ts` (one new regression test)
- Modify: `src/levels/index.ts` (drop the cast — pass raw JSON straight to `registerLevel`)

**Interfaces:**
- Consumes: `Level`, `LevelCategory` from `./objectives` (Task 1); `FileStatus`, `GitVerb` from `../engine/repo`.
- Produces: `assertValidLevel(raw: unknown): Level`, `LevelValidationError` — consumed internally by `registerLevel` (this task) and Task 6 (new challenge levels register through the same guard automatically).

This is the fix for the transversal finding noted in the hub roadmap (Fase 6): level JSON was force-cast via `as unknown as Level` with zero runtime validation, shared across all 6 games built that day. `registerLevel` is the single point every level (JSON-sourced or hand-built in a test) passes through before entering the registry — putting the guard there means `index.ts` no longer needs to cast at all, and no second copy of the check has to be kept in sync.

- [ ] **Step 1: Write the failing tests for the guard**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { assertValidLevel, LevelValidationError } from './levelValidation'

function validLevelData(): Record<string, unknown> {
  return {
    id: 'test-level',
    title: 'Test',
    description: 'desc',
    category: 'basics',
    initialState: {
      files: { 'a.txt': 'untracked' },
      commits: { c1: { id: 'c1', message: 'x', parent: null } },
      branches: { main: 'c1' },
      currentBranch: 'main',
    },
    objectives: [{ description: 'do it', check: { type: 'currentBranch', name: 'main' } }],
    hints: ['hint 1'],
    maxCommands: 5,
  }
}

describe('assertValidLevel', () => {
  it('accepts a well-formed level and returns it unchanged', () => {
    const data = validLevelData()
    expect(assertValidLevel(data)).toEqual(data)
  })

  it('accepts a level without the optional maxCommands field', () => {
    const data = validLevelData()
    delete data.maxCommands
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('throws when the level is not an object', () => {
    expect(() => assertValidLevel('not an object')).toThrow(LevelValidationError)
  })

  it('throws naming the field when id is missing', () => {
    const data = validLevelData()
    delete data.id
    expect(() => assertValidLevel(data)).toThrow(/field "id"/)
  })

  it('throws naming the level id when category is invalid', () => {
    const data = validLevelData()
    data.category = 'not-a-real-category'
    expect(() => assertValidLevel(data)).toThrow(/Invalid level "test-level": field "category"/)
  })

  it('throws when initialState.files has an invalid status value', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    ;(initialState.files as Record<string, unknown>)['a.txt'] = 'not-a-status'
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.files\["a\.txt"\]"/)
  })

  it('throws when a commit is missing required fields', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    ;(initialState.commits as Record<string, unknown>).c1 = { id: 'c1' }
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.commits\["c1"\]"/)
  })

  it('throws when currentBranch is missing', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    delete initialState.currentBranch
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.currentBranch"/)
  })

  it('throws when an objective check has an unknown type', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'not-a-real-check' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.type"/)
  })

  it('throws when a fileStatus check has an invalid status', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'fileStatus', path: 'a.txt', status: 'bogus' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.status"/)
  })

  it('throws when a commandRan check has an unknown verb', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'push' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.verb"/)
  })

  it('throws when hints is not an array of strings', () => {
    const data = validLevelData()
    data.hints = ['ok', 42]
    expect(() => assertValidLevel(data)).toThrow(/field "hints"/)
  })

  it('throws when maxCommands is present but not a number', () => {
    const data = validLevelData()
    data.maxCommands = 'five'
    expect(() => assertValidLevel(data)).toThrow(/field "maxCommands"/)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `./levelValidation` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level, LevelCategory } from './objectives'
import type { FileStatus, GitVerb } from '../engine/repo'

const VALID_CATEGORIES: ReadonlySet<LevelCategory> = new Set(['basics', 'challenges'])
const VALID_FILE_STATUSES: ReadonlySet<FileStatus> = new Set([
  'untracked',
  'staged',
  'committed',
  'modified',
])
const VALID_VERBS: ReadonlySet<GitVerb> = new Set([
  'add',
  'commit',
  'branch',
  'checkout',
  'merge',
  'log',
])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'fileStatus',
  'branchExists',
  'currentBranch',
  'branchHead',
  'commandRan',
])

export class LevelValidationError extends Error {
  constructor(levelId: string, field: string, reason: string) {
    super(`Invalid level "${levelId}": field "${field}" ${reason}`)
    this.name = 'LevelValidationError'
  }
}

function fail(levelId: string, field: string, reason: string): never {
  const error = new LevelValidationError(levelId, field, reason)
  console.error(error.message)
  throw error
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function validateGitState(raw: unknown, levelId: string): void {
  if (!isRecord(raw)) fail(levelId, 'initialState', 'must be an object')

  const files = raw.files
  if (!isRecord(files)) fail(levelId, 'initialState.files', 'must be an object')
  for (const [path, status] of Object.entries(files)) {
    if (typeof status !== 'string' || !VALID_FILE_STATUSES.has(status as FileStatus)) {
      fail(levelId, `initialState.files["${path}"]`, `must be one of ${[...VALID_FILE_STATUSES].join(', ')}`)
    }
  }

  const commits = raw.commits
  if (!isRecord(commits)) fail(levelId, 'initialState.commits', 'must be an object')
  for (const [id, commit] of Object.entries(commits)) {
    if (
      !isRecord(commit) ||
      !isNonEmptyString(commit.id) ||
      typeof commit.message !== 'string' ||
      !(commit.parent === null || typeof commit.parent === 'string')
    ) {
      fail(levelId, `initialState.commits["${id}"]`, 'must be a Commit object ({ id, message, parent })')
    }
  }

  const branches = raw.branches
  if (!isRecord(branches)) fail(levelId, 'initialState.branches', 'must be an object')
  for (const [name, headId] of Object.entries(branches)) {
    if (typeof headId !== 'string') {
      fail(levelId, `initialState.branches["${name}"]`, 'must be a commit id string')
    }
  }

  if (!isNonEmptyString(raw.currentBranch)) {
    fail(levelId, 'initialState.currentBranch', 'must be a non-empty string')
  }
}

function validateObjectiveCheck(raw: unknown, levelId: string, index: number): void {
  const field = `objectives[${index}].check`
  if (!isRecord(raw)) fail(levelId, field, 'must be an object')

  const type = raw.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be one of ${[...VALID_CHECK_TYPES].join(', ')}`)
  }

  switch (type) {
    case 'fileStatus':
      if (!isNonEmptyString(raw.path)) fail(levelId, `${field}.path`, 'must be a non-empty string')
      if (typeof raw.status !== 'string' || !VALID_FILE_STATUSES.has(raw.status as FileStatus)) {
        fail(levelId, `${field}.status`, `must be one of ${[...VALID_FILE_STATUSES].join(', ')}`)
      }
      return
    case 'branchExists':
    case 'currentBranch':
      if (!isNonEmptyString(raw.name)) fail(levelId, `${field}.name`, 'must be a non-empty string')
      return
    case 'branchHead':
      if (!isNonEmptyString(raw.name)) fail(levelId, `${field}.name`, 'must be a non-empty string')
      if (!isNonEmptyString(raw.commitId)) fail(levelId, `${field}.commitId`, 'must be a non-empty string')
      return
    case 'commandRan':
      if (typeof raw.verb !== 'string' || !VALID_VERBS.has(raw.verb as GitVerb)) {
        fail(levelId, `${field}.verb`, `must be one of ${[...VALID_VERBS].join(', ')}`)
      }
      if (raw.name !== undefined && typeof raw.name !== 'string') {
        fail(levelId, `${field}.name`, 'must be a string when present')
      }
      return
  }
}

function validateObjectives(raw: unknown, levelId: string): void {
  if (!Array.isArray(raw)) fail(levelId, 'objectives', 'must be an array')

  raw.forEach((entry, index) => {
    if (!isRecord(entry) || !isNonEmptyString(entry.description)) {
      fail(levelId, `objectives[${index}].description`, 'must be a non-empty string')
    }
    validateObjectiveCheck((entry as Record<string, unknown>).check, levelId, index)
  })
}

/**
 * Validates that `raw` (parsed level JSON, or any hand-built candidate) matches the
 * `Level` shape before it enters the registry. Throws `LevelValidationError` — naming
 * the level id and the offending field — on the first mismatch found, instead of
 * letting a malformed level silently pass through an `as unknown as Level` cast.
 */
export function assertValidLevel(raw: unknown): Level {
  if (!isRecord(raw)) throw new LevelValidationError('(unknown)', 'root', 'must be an object')

  const levelId = isNonEmptyString(raw.id) ? raw.id : '(missing id)'

  if (!isNonEmptyString(raw.id)) fail(levelId, 'id', 'must be a non-empty string')
  if (!isNonEmptyString(raw.title)) fail(levelId, 'title', 'must be a non-empty string')
  if (typeof raw.description !== 'string') fail(levelId, 'description', 'must be a string')
  if (typeof raw.category !== 'string' || !VALID_CATEGORIES.has(raw.category as LevelCategory)) {
    fail(levelId, 'category', `must be one of ${[...VALID_CATEGORIES].join(', ')}`)
  }

  validateGitState(raw.initialState, levelId)
  validateObjectives(raw.objectives, levelId)

  if (!Array.isArray(raw.hints) || !raw.hints.every((h) => typeof h === 'string')) {
    fail(levelId, 'hints', 'must be an array of strings')
  }

  if (raw.maxCommands !== undefined && typeof raw.maxCommands !== 'number') {
    fail(levelId, 'maxCommands', 'must be a number when present')
  }

  return raw as unknown as Level
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all `levelValidation` tests green (108 tests total after this task).

- [ ] **Step 5: Wire the guard into `registerLevel` — modify `src/lib/game/levelManager.ts`**

```ts
import type { GitState, ParsedCommand } from '../engine/repo'
import type { Level, ObjectiveCheck } from './objectives'
import { assertValidLevel } from './levelValidation'

export function checkObjective(
  check: ObjectiveCheck,
  state: GitState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'fileStatus':
      return state.files[check.path] === check.status
    case 'branchExists':
      return state.branches[check.name] !== undefined
    case 'currentBranch':
      return state.currentBranch === check.name
    case 'branchHead':
      return state.branches[check.name] === check.commitId
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: GitState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(raw: unknown): void {
  const level = assertValidLevel(raw)
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}
```

- [ ] **Step 6: Add a regression test to `src/lib/game/levelManager.test.ts`**

Append to the `describe('level registry', ...)` block (after the existing `'getAllLevels includes every registered level'` test, still inside the same `describe`):

```ts
  it('throws instead of registering a malformed level', () => {
    expect(() => registerLevel({ id: 'bad-level' })).toThrow(/Invalid level "bad-level"/)
    expect(loadLevel('bad-level')).toBeUndefined()
  })
```

- [ ] **Step 7: Run tests to verify the new regression test fails, then wire, then passes**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected (before Step 5's edit lands): the new test fails with "expected [Function] to throw an error" since `registerLevel` previously accepted anything typed as `Level` with no runtime check. After Step 5's edit: PASS.

- [ ] **Step 8: Drop the `as unknown as Level` cast — replace `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const RAW_LEVELS: unknown[] = [basics01, basics02, basics03, basics04]

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    registerLevel(raw)
  }
}
```

- [ ] **Step 9: Run the full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
pnpm check
```

Expected: PASS — 109 tests total, `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts src/levels/index.ts
git commit -m "fix: replace unchecked Level cast with a hand-written runtime validation guard"
```

---

## Task 6: 4 new `challenges` levels

**Files:**
- Create: `src/levels/challenges-01.json`, `challenges-02.json`, `challenges-03.json`, `challenges-04.json`
- Modify: `src/levels/index.ts` (register the 4 new levels)
- Modify: `src/levels/index.test.ts` (solutions + updated counts)

**Interfaces:**
- Consumes: `registerLevel` from `../lib/game/levelManager` (Task 5, now validating); `parseCommand`/`applyCommand` (existing, from the MVP).
- Produces: 8 total registered levels — consumed by Task 7 (score/achievements totals), Task 8 (unlock gate).

Every solution below was executed by hand against the real `simulator.ts`/`parser.ts` logic before being written down, to guarantee each scripted merge is a valid fast-forward (this engine has no conflict machinery — a level requiring a non-fast-forward merge would be unsolvable by design).

- [ ] **Step 1: Create `src/levels/challenges-01.json`** — "Cadena de ramas": branch off a branch, not off main, then fast-forward both back into main in order.

```json
{
  "id": "challenges-01",
  "title": "Cadena de ramas",
  "description": "Encadená dos ramas de feature: creá 'feature-a' desde main, commiteá ahí, después creá 'feature-b' desde la punta de 'feature-a' y commiteá también. Al final, traé todo de vuelta a main con dos merges.",
  "category": "challenges",
  "initialState": {
    "files": { "app.py": "committed", "feature-a.txt": "untracked", "feature-b.txt": "untracked" },
    "commits": { "c1": { "id": "c1", "message": "Primer commit", "parent": null } },
    "branches": { "main": "c1" },
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Creá 'feature-b' a partir de la punta de 'feature-a' (no de main)", "check": { "type": "branchExists", "name": "feature-b" } },
    { "description": "Main termina con el historial de las dos ramas integrado", "check": { "type": "branchHead", "name": "main", "commitId": "c3" } },
    { "description": "Terminá parado en main", "check": { "type": "currentBranch", "name": "main" } }
  ],
  "hints": [
    "git branch feature-a",
    "git checkout feature-a",
    "git add feature-a.txt",
    "git commit -m \"Trabajo en feature-a\"",
    "git branch feature-b",
    "git checkout feature-b",
    "git add feature-b.txt",
    "git commit -m \"Trabajo en feature-b\"",
    "git checkout main",
    "git merge feature-a",
    "git merge feature-b"
  ],
  "maxCommands": 11
}
```

- [ ] **Step 2: Create `src/levels/challenges-02.json`** — "Cadena de hotfixes": the more common real-world shape of the same pattern — return to main and merge before branching again, 3 times.

```json
{
  "id": "challenges-02",
  "title": "Cadena de hotfixes",
  "description": "Tres incidentes seguidos: para cada uno, creá una rama de hotfix desde main, arreglalo con un commit, volvé a main y mergealo antes de arrancar el próximo.",
  "category": "challenges",
  "initialState": {
    "files": { "service.py": "committed", "hotfix-1.txt": "untracked", "hotfix-2.txt": "untracked", "hotfix-3.txt": "untracked" },
    "commits": { "c1": { "id": "c1", "message": "Primer commit", "parent": null } },
    "branches": { "main": "c1" },
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Debe existir la rama 'hotfix-3'", "check": { "type": "branchExists", "name": "hotfix-3" } },
    { "description": "Main absorbe los tres hotfixes, uno atrás del otro", "check": { "type": "branchHead", "name": "main", "commitId": "c4" } },
    { "description": "Terminá parado en main", "check": { "type": "currentBranch", "name": "main" } }
  ],
  "hints": [
    "git branch hotfix-1",
    "git checkout hotfix-1",
    "git add hotfix-1.txt",
    "git commit -m \"Fix 1\"",
    "git checkout main",
    "git merge hotfix-1",
    "git branch hotfix-2",
    "git checkout hotfix-2",
    "git add hotfix-2.txt",
    "git commit -m \"Fix 2\"",
    "git checkout main",
    "git merge hotfix-2",
    "git branch hotfix-3",
    "git checkout hotfix-3",
    "git add hotfix-3.txt",
    "git commit -m \"Fix 3\"",
    "git checkout main",
    "git merge hotfix-3"
  ],
  "maxCommands": 18
}
```

- [ ] **Step 3: Create `src/levels/challenges-03.json`** — "Ida y vuelta": no branches to create, no merges — pure `checkout` precision between 3 pre-existing branches.

```json
{
  "id": "challenges-03",
  "title": "Ida y vuelta",
  "description": "Ya existen tres ramas (main, staging, hotfix) apuntando al mismo commit. Sin crear ninguna rama nueva, anda y volvé entre 'staging' y 'hotfix' para commitear un archivo en cada una, y terminá parado en 'staging'.",
  "category": "challenges",
  "initialState": {
    "files": { "main.txt": "committed", "staging.txt": "untracked", "hotfix.txt": "untracked" },
    "commits": { "c1": { "id": "c1", "message": "Primer commit", "parent": null } },
    "branches": { "main": "c1", "staging": "c1", "hotfix": "c1" },
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "'staging' tiene su propio commit", "check": { "type": "branchHead", "name": "staging", "commitId": "c2" } },
    { "description": "'hotfix' tiene su propio commit", "check": { "type": "branchHead", "name": "hotfix", "commitId": "c3" } },
    { "description": "Terminá parado en 'staging'", "check": { "type": "currentBranch", "name": "staging" } }
  ],
  "hints": [
    "git checkout staging",
    "git add staging.txt",
    "git commit -m \"Cambio en staging\"",
    "git checkout hotfix",
    "git add hotfix.txt",
    "git commit -m \"Cambio en hotfix\"",
    "git checkout staging"
  ],
  "maxCommands": 7
}
```

- [ ] **Step 4: Create `src/levels/challenges-04.json`** — "Lanzamiento completo": capstone combining all 6 verbs.

```json
{
  "id": "challenges-04",
  "title": "Lanzamiento completo",
  "description": "Nivel final: sumá el módulo de 'auth' en su propia rama, mergealo a main, después sumá 'billing' en otra rama y mergealo también. Cerrá revisando todo el historial con git log.",
  "category": "challenges",
  "initialState": {
    "files": { "core.py": "committed", "auth.txt": "untracked", "billing.txt": "untracked" },
    "commits": { "c1": { "id": "c1", "message": "Primer commit", "parent": null } },
    "branches": { "main": "c1" },
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Main integra auth y billing en cadena", "check": { "type": "branchHead", "name": "main", "commitId": "c3" } },
    { "description": "Revisá el historial final con git log", "check": { "type": "commandRan", "verb": "log" } }
  ],
  "hints": [
    "git branch auth",
    "git checkout auth",
    "git add auth.txt",
    "git commit -m \"Modulo de auth\"",
    "git checkout main",
    "git merge auth",
    "git branch billing",
    "git checkout billing",
    "git add billing.txt",
    "git commit -m \"Modulo de billing\"",
    "git checkout main",
    "git merge billing",
    "git log"
  ],
  "maxCommands": 13
}
```

- [ ] **Step 5: Register the 4 new levels — replace `src/levels/index.ts`**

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
    registerLevel(raw)
  }
}
```

- [ ] **Step 6: Update the integration test — replace `src/levels/index.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { GitState, ParsedCommand } from '../lib/engine/repo'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['git add README.md', 'git commit -m "Primer commit"'],
  'basics-02': ['git branch feature', 'git checkout feature'],
  'basics-03': ['git merge feature'],
  'basics-04': ['git add CHANGELOG.md', 'git commit -m "Agrego changelog"', 'git log'],
  'challenges-01': [
    'git branch feature-a',
    'git checkout feature-a',
    'git add feature-a.txt',
    'git commit -m "Trabajo en feature-a"',
    'git branch feature-b',
    'git checkout feature-b',
    'git add feature-b.txt',
    'git commit -m "Trabajo en feature-b"',
    'git checkout main',
    'git merge feature-a',
    'git merge feature-b',
  ],
  'challenges-02': [
    'git branch hotfix-1',
    'git checkout hotfix-1',
    'git add hotfix-1.txt',
    'git commit -m "Fix 1"',
    'git checkout main',
    'git merge hotfix-1',
    'git branch hotfix-2',
    'git checkout hotfix-2',
    'git add hotfix-2.txt',
    'git commit -m "Fix 2"',
    'git checkout main',
    'git merge hotfix-2',
    'git branch hotfix-3',
    'git checkout hotfix-3',
    'git add hotfix-3.txt',
    'git commit -m "Fix 3"',
    'git checkout main',
    'git merge hotfix-3',
  ],
  'challenges-03': [
    'git checkout staging',
    'git add staging.txt',
    'git commit -m "Cambio en staging"',
    'git checkout hotfix',
    'git add hotfix.txt',
    'git commit -m "Cambio en hotfix"',
    'git checkout staging',
  ],
  'challenges-04': [
    'git branch auth',
    'git checkout auth',
    'git add auth.txt',
    'git commit -m "Modulo de auth"',
    'git checkout main',
    'git merge auth',
    'git branch billing',
    'git checkout billing',
    'git add billing.txt',
    'git commit -m "Modulo de billing"',
    'git checkout main',
    'git merge billing',
    'git log',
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

  it('every challenge level declares maxCommands matching its scripted solution length', () => {
    for (const level of getAllLevels()) {
      if (level.category !== 'challenges') continue
      expect(level.maxCommands).toBe(SOLUTIONS[level.id].length)
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: GitState = level.initialState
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

- [ ] **Step 7: Run the full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
pnpm check
```

Expected: PASS — 114 tests total (8 levels × their per-level solution test, plus the 3 registry-level assertions, plus everything from earlier tasks), `0 ERRORS 0 WARNINGS`.

- [ ] **Step 8: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/levels
git commit -m "feat: add 4 challenges levels (branch chains, hotfix relay, checkout navigation, capstone)"
```

---

## Task 7: Wire progression into the game store

**Files:**
- Modify: `src/lib/stores/game.ts`
- Modify: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `calculateScore` from `../game/scoring` (Task 4); `updateLevelProgress`, `incrementStat`, `refreshAchievements`, `saveToStorage` from `./player` (Task 3); `getAllLevels` from `../game/levelManager` (Task 5).
- Produces: `GameState.commandCount`/`hintsUsed`/`hintsRevealed`, `revealHint()`, `completeLevel()`, per-verb stat increments in `executeCommand` — consumed by Task 8 (`LevelSelect.svelte` unlock/stars) and Task 9 (`Game.svelte` hint UI + completion banner).

- [ ] **Step 1: Extend the failing tests — replace `src/lib/stores/game.test.ts`**

```ts
// @vitest-environment jsdom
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
import { gitState } from './git'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      files: { 'README.md': 'untracked' },
      commits: {},
      branches: {},
      currentBranch: 'main',
    },
    objectives: [{ description: 'succeed', check: { type: 'fileStatus', path: 'README.md', status: 'staged' } }],
    hints: ['git add README.md'],
    maxCommands: 1,
  }
}

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 },
    hasSeenOnboarding: false,
  })
}

describe('startLevel', () => {
  beforeEach(resetPlayerSave)

  it('resets git state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('git add README.md')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        files: { 'CHANGELOG.md': 'committed' },
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1' },
        currentBranch: 'main',
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(gitState).files['CHANGELOG.md']).toBe('committed')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('git add README.md')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('git checkout nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('git log')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('log')
  })

  it('increments commandCount on every attempted command, success or failure', () => {
    executeCommand('git checkout nope')
    executeCommand('git log')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('handles the clear builtin without touching git state or commandCount', () => {
    const before = get(gitState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(gitState)).toEqual(before)
    expect(get(gameState).commandCount).toBe(0)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })

  it('increments the matching player stat on a successful commit/branch/checkout/merge', () => {
    startLevel({
      ...testLevel(),
      initialState: {
        files: { 'a.txt': 'untracked' },
        commits: {},
        branches: {},
        currentBranch: 'main',
      },
    })

    executeCommand('git add a.txt')
    executeCommand('git commit -m "x"')
    executeCommand('git branch feature')
    executeCommand('git checkout feature')
    executeCommand('git merge feature')

    const stats = get(playerSave).stats
    expect(stats.commitsCreated).toBe(1)
    expect(stats.branchesCreated).toBe(1)
    expect(stats.checkoutsRun).toBe(1)
    expect(stats.mergesRun).toBe(1)
  })

  it('does not increment a stat when the matching command errors', () => {
    executeCommand('git checkout does-not-exist')

    expect(get(playerSave).stats.checkoutsRun).toBe(0)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('returns the next hint and tracks it as used', () => {
    const hint = revealHint()

    expect(hint).toBe('git add README.md')
    expect(get(gameState).hintsRevealed).toBe(1)
    expect(get(gameState).hintsUsed).toBe(1)
  })

  it('returns null once every hint has been revealed', () => {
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
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('returns null when the level is not complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('persists progress and returns the score once the level is complete', () => {
    executeCommand('git add README.md')

    const result = completeLevel()

    expect(result).not.toBeNull()
    expect(result?.stars).toBe(3)
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('refreshes achievements after completing a level', () => {
    startLevel({
      ...testLevel(),
      initialState: {
        files: { 'a.txt': 'untracked' },
        commits: {},
        branches: {},
        currentBranch: 'main',
      },
      objectives: [{ description: 'commit it', check: { type: 'fileStatus', path: 'a.txt', status: 'committed' } }],
    })

    executeCommand('git add a.txt')
    executeCommand('git commit -m "x"')
    completeLevel()

    expect(get(playerSave).achievements).toContain('first-commit')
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

- [ ] **Step 2: Run tests to verify the new ones fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `revealHint`/`completeLevel` are not exported yet from `./game`, `commandCount`/`hintsUsed` don't exist on `GameState` yet.

- [ ] **Step 3: Replace `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/repo'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives, getAllLevels } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { gitState, resetGitState } from './git'
import { updateLevelProgress, incrementStat, refreshAchievements, saveToStorage } from './player'

export type GameScreen = 'select' | 'game' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  commandCount: number
  hintsUsed: number
  hintsRevealed: number
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  commandCount: 0,
  hintsUsed: 0,
  hintsRevealed: 0,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetGitState(level.initialState)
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
    return { state: get(gitState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(gitState)
  const result = applyCommand(state, cmd)
  gitState.set(result.state)

  if (!result.error) {
    if (cmd.verb === 'commit') incrementStat('commitsCreated')
    if (cmd.verb === 'branch') incrementStat('branchesCreated')
    if (cmd.verb === 'merge') incrementStat('mergesRun')
    if (cmd.verb === 'checkout') incrementStat('checkoutsRun')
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
  if (!$g.currentLevel || !get(isLevelComplete)) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  refreshAchievements(getAllLevels().length)
  saveToStorage()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — 123 tests total.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/stores/game.ts src/lib/stores/game.test.ts
git commit -m "feat: wire commandCount, hint reveal, stat increments, and level completion into game store"
```

---

## Task 8: Unlock logic + achievements strip in `LevelSelect.svelte`

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- Consumes: `playerSave` from `../lib/stores/player` (Task 3); `getAllAchievements` from `../lib/gamification/achievements` (Task 2).
- Produces: the visible level list with category-based unlock (no dedicated test file — leaf UI screen, same convention as the MVP's `LevelSelect.svelte`/`Game.svelte`; verified via `pnpm check`/`pnpm build` in Step 2 below).

- [ ] **Step 1: Replace `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { getAllAchievements } from '../lib/gamification/achievements'
  import type { Level } from '../lib/game/objectives'

  const levels = getAllLevels()
  const basicsLevels = levels.filter((l) => l.category === 'basics')
  const allAchievements = getAllAchievements()

  const allBasicsComplete = $derived(
    basicsLevels.length > 0 &&
      basicsLevels.every((l) => $playerSave.levels[l.id]?.completed === true),
  )

  function isLocked(level: Level): boolean {
    return level.category === 'challenges' && !allBasicsComplete
  }

  function stars(level: Level): number {
    return $playerSave.levels[level.id]?.stars ?? 0
  }

  const unlockedAchievements = $derived(
    allAchievements.filter((a) => $playerSave.achievements.includes(a.id)),
  )
</script>

<div class="select-screen">
  <h1>oh-my-git</h1>
  <p>Elegí un nivel para empezar</p>

  <div class="achievements-strip">
    <span class="achievements-count">🏆 {unlockedAchievements.length}/{allAchievements.length} logros</span>
    {#if unlockedAchievements.length > 0}
      <ul class="achievements-list">
        {#each unlockedAchievements as achievement (achievement.id)}
          <li title={achievement.description}>{achievement.title}</li>
        {/each}
      </ul>
    {/if}
  </div>

  <ul class="levels">
    {#each levels as level (level.id)}
      <li>
        <button
          class:locked={isLocked(level)}
          disabled={isLocked(level)}
          onclick={() => startLevel(level)}
        >
          <span class="title">
            {#if isLocked(level)}🔒{/if}
            {level.title}
            {#if stars(level) > 0}
              <span class="stars">{'⭐'.repeat(stars(level))}</span>
            {/if}
          </span>
          <span class="desc">
            {isLocked(level) ? 'Completá todos los niveles básicos para desbloquear' : level.description}
          </span>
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

  p { color: var(--text-muted); margin-bottom: 0; }

  .achievements-strip {
    width: 100%;
    max-width: 480px;
    margin-bottom: 24px;
    padding: 8px 12px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .achievements-count {
    font-size: 13px;
    color: var(--text-muted);
  }

  .achievements-list {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
    padding: 0;
  }

  .achievements-list li {
    font-size: 12px;
    padding: 2px 8px;
    background: var(--bg-overlay);
    border-radius: 999px;
    color: var(--yellow);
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

  button:hover { border-color: var(--blue); }

  button.locked {
    opacity: 0.5;
    cursor: not-allowed;
  }

  button.locked:hover { border-color: var(--border); }

  .title { font-weight: bold; }

  .stars { margin-left: 6px; }

  .desc { font-size: 13px; color: var(--text-muted); }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/screens/LevelSelect.svelte
git commit -m "feat: lock challenges levels until all basics are complete, show achievements strip"
```

---

## Task 9: Progressive hint reveal + completion banner in `Game.svelte`

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `revealHint`, `completeLevel` from `../lib/stores/game` (Task 7).
- Produces: the in-level UI — replaces the MVP's "reveal all hints in a `<details>`" widget with one-at-a-time reveal (needed for `hintsUsed` to be a real, non-always-zero signal for scoring), and shows stars/score once `completeLevel()` resolves.

- [ ] **Step 1: Replace `src/screens/Game.svelte`**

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

  const hasMoreHints = $derived(
    $gameState.currentLevel !== null && $gameState.hintsRevealed < $gameState.currentLevel.hints.length,
  )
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
      {#if revealedHints.length > 0}
        <ul>
          {#each revealedHints as hint}
            <li><code>{hint}</code></li>
          {/each}
        </ul>
      {/if}
      {#if hasMoreHints}
        <button class="hint-btn" onclick={onRevealHint}>💡 Pedir pista</button>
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

  .hints ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 8px;
  }

  .hints code {
    font-size: 13px;
    color: var(--yellow);
  }

  .hint-btn {
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 12px;
    color: var(--text);
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover { border-color: var(--blue); }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/screens/Game.svelte
git commit -m "feat: progressive hint reveal and star/score banner on level completion"
```

---

## Task 10: Onboarding overlay

**Files:**
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `setScreen` from `../lib/stores/game` (existing, now with `'onboarding'` added to `GameScreen` by Task 7); `setHasSeenOnboarding`, `loadFromStorage`, `playerSave` from `../lib/stores/player` (Task 3).
- Produces: the one-time onboarding flow, wired into the root page.

- [ ] **Step 1: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es Git?',
      body: 'Git es un sistema de control de versiones: guarda una foto ("commit") del estado de tus archivos en cada punto importante, para que puedas volver atrás o comparar cambios cuando haga falta.',
      icon: '🗂️',
    },
    {
      title: 'Ramas y merges',
      body: 'Una rama (branch) es una línea de trabajo independiente — podés probar cosas ahí sin tocar la rama principal. Cuando termina, la traés de vuelta con un merge.',
      icon: '🌿',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Cada nivel tiene objetivos que se cumplen escribiendo comandos git en la terminal de abajo. Escribí el comando, presioná Enter, y mirá qué pasa en el repositorio.',
      icon: '⌨️',
      tips: [
        'Escribí git log para ver el historial de commits',
        'Usá el botón de pistas (💡) si te trabás',
        'Los niveles "challenges" se desbloquean al completar todos los básicos',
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

- [ ] **Step 2: Replace `src/routes/+page.svelte`**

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

- [ ] **Step 3: Run the full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
pnpm check
```

Expected: PASS — 123 tests, `0 ERRORS 0 WARNINGS`.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/screens/Onboarding.svelte src/routes/+page.svelte
git commit -m "feat: add one-time onboarding overlay"
```

---

## Task 11: Final verification and README update

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: all 123 tests pass — parser/simulator (MVP), levelManager, levelValidation, achievements, player, scoring, level content (8 levels), game store.

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-git/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Update `README.md`**

```markdown
# oh-my-git

Sexto juego del ecosistema oh-my-devops — aprendé Git / control de versiones jugando, con un CLI simulado que usa los verbos reales de `git`.

## MVP actual

- Motor de comandos: `git add`, `commit`, `branch`, `checkout`, `merge`, `log`.
- Ejecución 100% síncrona y determinística — IDs de commit secuenciales (`c1`, `c2`, ...), nunca hashes aleatorios.
- Solo terminal (xterm.js) — sin dashboard visual, sin editor de archivos, sin remotos ni Pull Requests todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-git-mvp-design.md` para el diseño completo del MVP.

## Wave 1 — Progresión y enganche

- 8 niveles: 4 `basics` + 4 `challenges` (encadenamiento de ramas/merges, navegación por `checkout`, capstone final). Los `challenges` quedan bloqueados con 🔒 hasta completar los 4 `basics`.
- Logros: primer commit, primera rama, primer merge, todos los niveles completos, 3 estrellas en todos.
- Puntaje de 1 a 3 estrellas por nivel según pistas usadas y comandos vs. el óptimo del nivel.
- Progreso guardado en `localStorage` (sin Tauri — este juego, como los otros 9 no-`kube`, corre siempre en el navegador).
- Onboarding de 3 pantallas, mostrado una sola vez.
- Guard de validación en runtime para el contenido de niveles (`levelValidation.ts`) — reemplaza el cast `as unknown as Level` sin chequeo señalado en la revisión de la Fase 6 del roadmap del hub.

Ver `docs/superpowers/specs/2026-07-16-oh-my-git-wave1-progression-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

\`\`\`bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
\`\`\`
```

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add README.md
git commit -m "docs: update README for oh-my-git Wave 1"
```

- [ ] **Step 6: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git log --oneline
git status
```

Expected: clean working tree, with Wave 1's commits (design doc, plan doc, Tasks 1-11) on top of the MVP's history.

---

## Out of scope (confirmed in spec, not implemented here)

- Visual dashboard (Wave 2), live configuration editor (Wave 3), new domain depth — new verbs, real merge conflicts, remotes (Wave 4).
- `bestTime`/`timeLimit`/time-based scoring — the engine still has no timers.
- Non-fast-forward merges — still unsupported; the new levels are designed to never need it.
- A step-by-step tutorial hooked into level objectives (like `oh-my-kube`'s `TutorialOverlay.svelte`) — this wave's onboarding is a fixed-screen overlay, shown once.
- A dedicated achievements screen with unlock dates/detail — Wave 1 only adds a compact strip in the level selector.
- Sandbox mode, light/dark theme toggle, player settings screen.
- Updating `gameUrl`/`gameStatus`/Wave 1 status for the `git` node in the `oh-my-devops` hub — deferred until the full 10-game Wave 1 round closes.
