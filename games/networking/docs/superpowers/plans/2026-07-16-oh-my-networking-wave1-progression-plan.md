# oh-my-networking Wave 1 (Progresión y enganche) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 1-11 modify a shared, growing set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Add progression and engagement to `oh-my-networking` without touching the other 3 axes of the "robust product" expansion (visual dashboard = Wave 2, live config editor = Wave 3, domain depth = Wave 4): achievements, save/load, star scoring, 4 new harder "challenges" levels, a challenges-locked-until-basics-complete unlock rule, a one-time onboarding overlay, and a runtime type-guard that replaces the blind `as unknown as Level` cast flagged in the Fase 6 code review.

**Architecture:** Same pure/immutable engine (`src/lib/engine/*.ts`, untouched by this plan) plus the same store/screen layering as the MVP. This wave is modeled directly on the working reference implementation in `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/screens/Onboarding.svelte`), adapted to `oh-my-networking`'s actual verbs (`dig`/`ping`/`fw allow`/`fw deny`/`fw list`) and state (`NetState.hosts`/`NetState.firewall`) — no Tauri (this repo, like the other 8 non-kube games, saves straight to `localStorage`), no per-level tutorial system (only a single onboarding overlay), no time-based scoring component (the spec's scoring rule is explicitly hints + command count vs. `maxCommands`, nothing about a clock).

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest (+ `jsdom` environment, added in Task 3), `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static`, `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-networking-wave1-progression-design.md`

**Reference implementation (read, do not copy verbatim — verbs/state differ):** `/home/lautaro/Documentos/GitHub/oh-my-kube` — `src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/`, `src/screens/Onboarding.svelte`.

## Global Constraints

- No Tauri. `player.ts` saves/loads directly to/from `localStorage` — no "try Tauri, fall back to localStorage" dance.
- `PlayerStats` is exactly `{ digsRun, pingsRun, fwRulesChanged }` — do not add other stat categories.
- Achievements only read from `PlayerStats` and from `LevelProgress`/`totalLevels` — no new categories beyond what the spec lists.
- `Level.maxCommands?: number` is the only new field on `Level`. No `timeLimit`, no `difficulty`, no `category` field — the challenges/basics distinction is derived from the `id` prefix (`basics-`/`challenges-`), not a new field.
- The 5-verb command grammar (`dig`, `ping`, `fwAllow`, `fwDeny`, `fwList`) does not change. No new verbs, no deletable firewall rules.
- Every JSON level — old and new — is registered through `validateLevel()`, never through a blind cast. A malformed level throws `LevelValidationError` naming the level id and the offending field.
- `challenges-*` levels are locked in `LevelSelect` until every `basics-*` level has `completed: true`. `basics-*` levels are never locked.
- The onboarding overlay is shown once, gated by `playerSave.hasSeenOnboarding`, persisted to `localStorage` the moment it's dismissed.
- No dashboard, no live config editor, no extra domain verbs — those are Waves 2-4.
- Execution stays fully synchronous and deterministic — no timers, no `Math.random`.
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Extend shared types (`LevelProgress`, `Level.maxCommands`)

**Files:**
- Modify: `src/lib/game/objectives.ts`

**Interfaces:**
- Produces: `LevelProgress` (new — this repo never had progress tracking before this wave) and `Level.maxCommands?: number`, both consumed by every later task in this plan.

Unlike `oh-my-kube`, this repo's `objectives.ts` never defined a `LevelProgress` type (there was no save system in the MVP). This is a pure type change with no new runtime behavior, so there is no RED/GREEN test cycle here — `pnpm check` is the verification step.

- [ ] **Step 1: Edit `src/lib/game/objectives.ts`**

```ts
import type { NetState, NetVerb, FirewallAction } from '../engine/network'

export type ObjectiveCheck =
  | { type: 'firewallRule'; port: number; action: FirewallAction }
  | { type: 'firewallExact'; rules: Record<string, FirewallAction> }
  | { type: 'commandRan'; verb: NetVerb; host?: string; port?: number }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: NetState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestTime?: number
  bestCommands?: number
  hintsUsed: number
}
```

- [ ] **Step 2: Type-check and run the existing suite (no regressions expected)**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
pnpm test
```

Expected: `0 ERRORS 0 WARNINGS`; all existing tests still pass (this is an additive, optional-field change).

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/game/objectives.ts
git commit -m "feat: add LevelProgress type and Level.maxCommands for Wave 1 progression"
```

---

## Task 2: Achievements engine

**Files:**
- Create: `src/lib/gamification/achievements.ts`
- Test: `src/lib/gamification/achievements.test.ts`

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1).
- Produces: `PlayerStats`, `Achievement`, `checkAchievements(progress, stats, totalLevels?)`, `getAllAchievements()` — consumed by Task 3 (`player.ts`'s `PlayerStats` re-export) and Task 10 (`LevelSelect.svelte`'s achievements badge).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/gamification/achievements.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { digsRun: 0, pingsRun: 0, fwRulesChanged: 0, ...overrides }
}

function progressOf(count: number, opts: Partial<LevelProgress> = {}): Record<string, LevelProgress> {
  const progress: Record<string, LevelProgress> = {}
  for (let i = 0; i < count; i++) {
    progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0, ...opts }
  }
  return progress
}

describe('checkAchievements', () => {
  it('returns no achievements for a fresh player', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })

  it('unlocks "primera-resolucion" after the first dig', () => {
    expect(checkAchievements({}, stats({ digsRun: 1 }), 8)).toContain('primera-resolucion')
  })

  it('unlocks "senal-recibida" after the first successful ping', () => {
    expect(checkAchievements({}, stats({ pingsRun: 1 }), 8)).toContain('senal-recibida')
  })

  it('unlocks "guardian-del-firewall" after the first firewall rule change', () => {
    expect(checkAchievements({}, stats({ fwRulesChanged: 1 }), 8)).toContain('guardian-del-firewall')
  })

  it('does not unlock "explorador-dns" before 10 digs', () => {
    expect(checkAchievements({}, stats({ digsRun: 9 }), 8)).not.toContain('explorador-dns')
  })

  it('unlocks "explorador-dns" at 10 digs', () => {
    expect(checkAchievements({}, stats({ digsRun: 10 }), 8)).toContain('explorador-dns')
  })

  it('unlocks "operador-de-red" at 10 successful pings', () => {
    expect(checkAchievements({}, stats({ pingsRun: 10 }), 8)).toContain('operador-de-red')
  })

  it('unlocks "arquitecto-de-red" at 15 firewall rule changes', () => {
    expect(checkAchievements({}, stats({ fwRulesChanged: 15 }), 8)).toContain('arquitecto-de-red')
  })

  it('unlocks "red-completa" only when every level is completed', () => {
    const almost = progressOf(7)
    expect(checkAchievements(almost, stats(), 8)).not.toContain('red-completa')

    const all = progressOf(8)
    expect(checkAchievements(all, stats(), 8)).toContain('red-completa')
  })

  it('unlocks "perfeccionista" only when every level has 3 stars', () => {
    const mixed = progressOf(8)
    mixed['level-0'].stars = 2
    expect(checkAchievements(mixed, stats(), 8)).not.toContain('perfeccionista')

    const all = progressOf(8)
    expect(checkAchievements(all, stats(), 8)).toContain('perfeccionista')
  })

  it('getAllAchievements returns every achievement definition', () => {
    expect(getAllAchievements().length).toBeGreaterThanOrEqual(8)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `./achievements` module does not exist yet.

- [ ] **Step 3: Create `src/lib/gamification/achievements.ts`**

```ts
import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  digsRun: number
  pingsRun: number
  fwRulesChanged: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'primera-resolucion',
    title: 'Primera resolución',
    description: 'Resolvé tu primer host con dig',
    check: (_, stats) => stats.digsRun >= 1,
  },
  {
    id: 'senal-recibida',
    title: 'Señal recibida',
    description: 'Lográ tu primer ping exitoso',
    check: (_, stats) => stats.pingsRun >= 1,
  },
  {
    id: 'guardian-del-firewall',
    title: 'Guardián del firewall',
    description: 'Cambiá tu primera regla de firewall',
    check: (_, stats) => stats.fwRulesChanged >= 1,
  },
  {
    id: 'explorador-dns',
    title: 'Explorador DNS',
    description: 'Resolvé 10 hosts con dig',
    check: (_, stats) => stats.digsRun >= 10,
  },
  {
    id: 'operador-de-red',
    title: 'Operador de red',
    description: 'Lográ 10 pings exitosos',
    check: (_, stats) => stats.pingsRun >= 10,
  },
  {
    id: 'arquitecto-de-red',
    title: 'Arquitecto de red',
    description: 'Cambiá 15 reglas de firewall',
    check: (_, stats) => stats.fwRulesChanged >= 15,
  },
  {
    id: 'red-completa',
    title: 'Red completa',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfeccionista',
    title: 'Perfeccionista',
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all 11 `checkAchievements`/`getAllAchievements` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/gamification
git commit -m "feat: add achievements engine (digsRun/pingsRun/fwRulesChanged based)"
```

---

## Task 3: Player save store (localStorage, no Tauri)

**Files:**
- Create: `src/lib/stores/player.ts`
- Test: `src/lib/stores/player.test.ts`
- Modify: `package.json` (add `jsdom` devDependency), `vitest.config.ts` (set `environment: 'jsdom'`)

**Interfaces:**
- Consumes: `LevelProgress` from `../game/objectives` (Task 1); `PlayerStats` from `../gamification/achievements` (Task 2).
- Produces: `playerSave` store, `PlayerSave` type, `updateLevelProgress`, `incrementDigsRun`, `incrementPingsRun`, `incrementFwRulesChanged`, `setHasSeenOnboarding`, `saveToLocalStorage`, `loadFromLocalStorage` — consumed by Task 8 (`game.ts`), Task 10 (`LevelSelect.svelte`), Task 11 (`Onboarding.svelte`, `+page.svelte`).

`player.ts` uses the browser's global `localStorage`, which does not exist in Vitest's default `node` test environment (verified: Node 22 does not expose `localStorage` as a global). `oh-my-kube` hit the same issue and fixed it with `jsdom` — this task applies the identical fix here.

- [ ] **Step 1: Add `jsdom` to `package.json` devDependencies**

```json
{
  "name": "oh-my-networking",
  "version": "0.1.0",
  "description": "Aprendé Networking / redes jugando — sexto juego del ecosistema oh-my-devops",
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

- [ ] **Step 2: Set the jsdom test environment in `vitest.config.ts`**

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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm install
```

- [ ] **Step 4: Run the existing suite to confirm the jsdom switch is a no-op for current tests**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — same tests as before, now running under `jsdom` instead of `node`.

- [ ] **Step 5: Write the failing tests for the player store**

Create `src/lib/stores/player.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementDigsRun,
  incrementPingsRun,
  incrementFwRulesChanged,
  setHasSeenOnboarding,
  saveToLocalStorage,
  loadFromLocalStorage,
} from './player'

const STORAGE_KEY = 'oh-my-networking-save'

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store', () => {
  beforeEach(() => {
    resetPlayerSave()
    localStorage.clear()
  })

  describe('updateLevelProgress', () => {
    it('stores a new level result', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
      expect(get(playerSave).levels['basics-01']).toEqual({
        completed: true,
        stars: 2,
        bestCommands: 3,
        hintsUsed: 1,
      })
    })

    it('keeps the best stars across repeated completions', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
      updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })

      const saved = get(playerSave).levels['basics-01']
      expect(saved.stars).toBe(3)
      expect(saved.bestCommands).toBe(2)
      expect(saved.hintsUsed).toBe(0)
    })

    it('never downgrades stars on a worse replay', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
      updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 8, hintsUsed: 3 })

      expect(get(playerSave).levels['basics-01'].stars).toBe(3)
    })

    it('recomputes totalScore as 100 points per star across all levels', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
      updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 1 })

      expect(get(playerSave).totalScore).toBe(500)
    })
  })

  describe('stat increments', () => {
    it('increments digsRun', () => {
      incrementDigsRun()
      incrementDigsRun()
      expect(get(playerSave).stats.digsRun).toBe(2)
    })

    it('increments pingsRun', () => {
      incrementPingsRun()
      expect(get(playerSave).stats.pingsRun).toBe(1)
    })

    it('increments fwRulesChanged', () => {
      incrementFwRulesChanged()
      incrementFwRulesChanged()
      incrementFwRulesChanged()
      expect(get(playerSave).stats.fwRulesChanged).toBe(3)
    })
  })

  describe('onboarding flag', () => {
    it('defaults to false', () => {
      expect(get(playerSave).hasSeenOnboarding).toBe(false)
    })

    it('can be flipped to true and persists it to localStorage', () => {
      setHasSeenOnboarding(true)
      expect(get(playerSave).hasSeenOnboarding).toBe(true)

      const raw = localStorage.getItem(STORAGE_KEY)
      expect(raw).not.toBeNull()
      expect(JSON.parse(raw as string).hasSeenOnboarding).toBe(true)
    })
  })

  describe('save/load round-trip', () => {
    it('persists and restores the full save', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
      incrementDigsRun()
      setHasSeenOnboarding(true)
      saveToLocalStorage()

      resetPlayerSave()
      expect(get(playerSave).levels).toEqual({})

      loadFromLocalStorage()

      expect(get(playerSave).levels['basics-01'].stars).toBe(3)
      expect(get(playerSave).stats.digsRun).toBe(1)
      expect(get(playerSave).hasSeenOnboarding).toBe(true)
    })

    it('falls back to defaults when localStorage is empty', () => {
      localStorage.clear()
      loadFromLocalStorage()
      expect(get(playerSave)).toEqual({
        levels: {},
        achievements: [],
        totalScore: 0,
        stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
        hasSeenOnboarding: false,
      })
    })

    it('falls back to defaults when localStorage has corrupted JSON', () => {
      localStorage.setItem(STORAGE_KEY, '{not valid json')
      loadFromLocalStorage()
      expect(get(playerSave).levels).toEqual({})
    })
  })
})
```

- [ ] **Step 6: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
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

const STORAGE_KEY = 'oh-my-networking-save'

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
  hasSeenOnboarding: false,
}

export const playerSave = writable<PlayerSave>(defaultSave)

function mergeMinOptional(next: number | undefined, prev: number | undefined): number | undefined {
  if (next === undefined) return prev
  if (prev === undefined) return next
  return Math.min(next, prev)
}

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update(($p) => {
    const existing = $p.levels[levelId]
    const merged: LevelProgress = existing
      ? {
          completed: progress.completed || existing.completed,
          stars: Math.max(progress.stars, existing.stars),
          bestTime: mergeMinOptional(progress.bestTime, existing.bestTime),
          bestCommands: mergeMinOptional(progress.bestCommands, existing.bestCommands),
          hintsUsed: Math.min(progress.hintsUsed, existing.hintsUsed),
        }
      : progress

    const updatedLevels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(updatedLevels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function incrementDigsRun(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, digsRun: $p.stats.digsRun + 1 },
  }))
}

export function incrementPingsRun(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, pingsRun: $p.stats.pingsRun + 1 },
  }))
}

export function incrementFwRulesChanged(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, fwRulesChanged: $p.stats.fwRulesChanged + 1 },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToLocalStorage()
}

export function saveToLocalStorage(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function loadFromLocalStorage(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return

  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted localStorage data, use defaults
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all 12 player store tests green, plus every earlier test still passing.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add package.json pnpm-lock.yaml vitest.config.ts src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add player save store (localStorage only, no Tauri)"
```

---

## Task 4: Scoring engine

**Files:**
- Create: `src/lib/game/scoring.ts`
- Test: `src/lib/game/scoring.test.ts`

**Interfaces:**
- Consumes: `Level` from `./objectives` (Task 1, `maxCommands` field).
- Produces: `calculateScore(level, hintsUsed, commandCount)` — consumed by Task 8 (`game.ts`'s `completeLevel`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/scoring.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function levelWith(maxCommands?: number): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: { hosts: {}, firewall: {} },
    objectives: [],
    hints: [],
    maxCommands,
  }
}

describe('calculateScore', () => {
  it('gives 1 star when hints were used', () => {
    const result = calculateScore(levelWith(3), 1, 2)
    expect(result.stars).toBe(1)
  })

  it('gives 2 stars when no hints were used but over the command budget', () => {
    const result = calculateScore(levelWith(2), 0, 5)
    expect(result.stars).toBe(2)
  })

  it('gives 2 stars when no hints were used and the level has no maxCommands', () => {
    const result = calculateScore(levelWith(undefined), 0, 100)
    expect(result.stars).toBe(2)
  })

  it('gives 3 stars when no hints were used and within the command budget', () => {
    const result = calculateScore(levelWith(3), 0, 3)
    expect(result.stars).toBe(3)
  })

  it('never gives 3 stars if hints were used, even within budget', () => {
    const result = calculateScore(levelWith(3), 2, 1)
    expect(result.stars).toBe(1)
  })

  it('score increases as stars increase', () => {
    const oneStar = calculateScore(levelWith(3), 1, 10).score
    const twoStar = calculateScore(levelWith(undefined), 0, 10).score
    const threeStar = calculateScore(levelWith(3), 0, 2).score
    expect(twoStar).toBeGreaterThan(oneStar)
    expect(threeStar).toBeGreaterThan(twoStar)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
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

  const noHintsUsed = hintsUsed === 0
  if (noHintsUsed) {
    stars = 2
    multiplier *= NO_HINTS_MULTIPLIER
  }

  const withinCommandBudget = level.maxCommands !== undefined && commandCount <= level.maxCommands
  if (withinCommandBudget) {
    if (noHintsUsed) stars = 3
    multiplier *= UNDER_MAX_COMMANDS_MULTIPLIER
  }

  const score = Math.round(BASE_SCORE * multiplier)
  return { score, stars }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all 6 `calculateScore` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/game/scoring.ts src/lib/game/scoring.test.ts
git commit -m "feat: add scoring engine (stars from hintsUsed + maxCommands)"
```

---

## Task 5: Runtime level-validation guard (fixes the `as unknown as Level` finding)

**Files:**
- Create: `src/lib/game/levelValidation.ts`
- Test: `src/lib/game/levelValidation.test.ts`
- Modify: `src/levels/index.ts` (replace the blind cast), `src/levels/basics-01.json`, `src/levels/basics-02.json`, `src/levels/basics-03.json`, `src/levels/basics-04.json` (add `maxCommands`)

**Interfaces:**
- Consumes: `Level`, `Objective`, `ObjectiveCheck` from `./objectives` (Task 1); `NetState`, `HostState`, `FirewallAction`, `NetVerb` from `../engine/network`.
- Produces: `validateLevel(data: unknown): Level`, `LevelValidationError` — consumed by `src/levels/index.ts` in this task and extended again in Task 6.

This is the fix for the Fase 6 code-review finding: *"el contenido de niveles JSON se castea a `Level` vía `as unknown as Level` sin validación de esquema en runtime"*. After this task, every level (including the 4 new `challenges-*` ones added in Task 6) is validated at registration time and a malformed level throws loudly, naming the level id and the exact field.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/levelValidation.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { validateLevel } from './levelValidation'

function validRawLevel(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: 'basics-01',
    title: 'Primera resolución DNS',
    description: 'desc',
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' },
    },
    objectives: [{ description: 'obj', check: { type: 'commandRan', verb: 'dig', host: 'web' } }],
    hints: ['hint'],
    maxCommands: 1,
    ...overrides,
  }
}

describe('validateLevel', () => {
  it('accepts a well-formed level and returns it typed', () => {
    const level = validateLevel(validRawLevel())
    expect(level.id).toBe('basics-01')
    expect(level.initialState.hosts.web.ip).toBe('10.0.0.5')
  })

  it('accepts a level with no maxCommands', () => {
    const raw = validRawLevel() as Record<string, unknown>
    delete raw.maxCommands
    const level = validateLevel(raw)
    expect(level.maxCommands).toBeUndefined()
  })

  it('throws mentioning the field when id is missing', () => {
    const raw = validRawLevel({ id: undefined })
    expect(() => validateLevel(raw)).toThrow(/"id"/)
  })

  it('throws mentioning the level id and field when title is missing', () => {
    const raw = validRawLevel({ title: '' })
    expect(() => validateLevel(raw)).toThrow(/basics-01/)
    expect(() => validateLevel(raw)).toThrow(/"title"/)
  })

  it('throws when a host is missing a required field', () => {
    const raw = validRawLevel({
      initialState: { hosts: { web: { name: 'web', ip: '10.0.0.5' } }, firewall: {} },
    })
    expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
  })

  it('throws when a firewall entry has an invalid action', () => {
    const raw = validRawLevel({
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        firewall: { '80': 'maybe' },
      },
    })
    expect(() => validateLevel(raw)).toThrow(/firewall\.80/)
  })

  it('throws when objectives is empty', () => {
    const raw = validRawLevel({ objectives: [] })
    expect(() => validateLevel(raw)).toThrow(/objectives/)
  })

  it('throws when an objective check has an unknown type', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'bogus' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/check\.type/)
  })

  it('throws when a commandRan check has an unknown verb', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'traceroute' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/check\.verb/)
  })

  it('throws when firewallRule action is invalid', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'firewallRule', port: 80, action: 'maybe' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/check\.action/)
  })

  it('throws when hints is not an array of strings', () => {
    const raw = validRawLevel({ hints: ['ok', 42] })
    expect(() => validateLevel(raw)).toThrow(/hints/)
  })

  it('throws when the root value is not an object', () => {
    expect(() => validateLevel(null)).toThrow()
    expect(() => validateLevel('nope')).toThrow()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `./levelValidation` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/levelValidation.ts`**

```ts
import type { Level, Objective, ObjectiveCheck } from './objectives'
import type { NetState, HostState, FirewallAction, NetVerb } from '../engine/network'

const VALID_FIREWALL_ACTIONS: ReadonlySet<string> = new Set(['allow', 'deny'])
const VALID_NET_VERBS: ReadonlySet<string> = new Set(['dig', 'ping', 'fwAllow', 'fwDeny', 'fwList'])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set(['firewallRule', 'firewallExact', 'commandRan'])

export class LevelValidationError extends Error {
  constructor(levelId: string, field: string, reason: string) {
    super(`Invalid level "${levelId}": field "${field}" ${reason}`)
    this.name = 'LevelValidationError'
  }
}

function fail(levelId: string, field: string, reason: string): never {
  throw new LevelValidationError(levelId, field, reason)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFirewallAction(value: unknown): value is FirewallAction {
  return typeof value === 'string' && VALID_FIREWALL_ACTIONS.has(value)
}

function validateHostState(levelId: string, name: string, value: unknown): HostState {
  if (!isRecord(value)) fail(levelId, `initialState.hosts.${name}`, 'must be an object')
  if (typeof value.name !== 'string') fail(levelId, `initialState.hosts.${name}.name`, 'must be a string')
  if (typeof value.ip !== 'string') fail(levelId, `initialState.hosts.${name}.ip`, 'must be a string')
  if (typeof value.port !== 'number') fail(levelId, `initialState.hosts.${name}.port`, 'must be a number')
  if (typeof value.protocol !== 'string') fail(levelId, `initialState.hosts.${name}.protocol`, 'must be a string')
  return { name: value.name, ip: value.ip, port: value.port, protocol: value.protocol }
}

function validateFirewall(
  levelId: string,
  field: string,
  value: unknown,
): Record<string, FirewallAction> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  const result: Record<string, FirewallAction> = {}
  for (const [port, action] of Object.entries(value)) {
    if (!isFirewallAction(action)) {
      fail(levelId, `${field}.${port}`, `must be "allow" or "deny", got "${String(action)}"`)
    }
    result[port] = action
  }
  return result
}

function validateInitialState(levelId: string, value: unknown): NetState {
  if (!isRecord(value)) fail(levelId, 'initialState', 'must be an object')
  if (!isRecord(value.hosts)) fail(levelId, 'initialState.hosts', 'must be an object')

  const hosts: Record<string, HostState> = {}
  for (const [name, hostValue] of Object.entries(value.hosts)) {
    hosts[name] = validateHostState(levelId, name, hostValue)
  }

  const firewall = validateFirewall(levelId, 'initialState.firewall', value.firewall)
  return { hosts, firewall }
}

function validateObjectiveCheck(levelId: string, index: number, value: unknown): ObjectiveCheck {
  const field = `objectives[${index}].check`
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  const type = value.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be one of ${[...VALID_CHECK_TYPES].join('/')}, got "${String(type)}"`)
  }

  if (type === 'firewallRule') {
    if (typeof value.port !== 'number') fail(levelId, `${field}.port`, 'must be a number')
    if (!isFirewallAction(value.action)) fail(levelId, `${field}.action`, 'must be "allow" or "deny"')
    return { type: 'firewallRule', port: value.port, action: value.action }
  }

  if (type === 'firewallExact') {
    const rules = validateFirewall(levelId, `${field}.rules`, value.rules)
    return { type: 'firewallExact', rules }
  }

  // type === 'commandRan'
  if (typeof value.verb !== 'string' || !VALID_NET_VERBS.has(value.verb)) {
    fail(levelId, `${field}.verb`, `must be one of ${[...VALID_NET_VERBS].join('/')}, got "${String(value.verb)}"`)
  }
  if (value.host !== undefined && typeof value.host !== 'string') {
    fail(levelId, `${field}.host`, 'must be a string when present')
  }
  if (value.port !== undefined && typeof value.port !== 'number') {
    fail(levelId, `${field}.port`, 'must be a number when present')
  }
  return {
    type: 'commandRan',
    verb: value.verb as NetVerb,
    host: value.host as string | undefined,
    port: value.port as number | undefined,
  }
}

function validateObjective(levelId: string, index: number, value: unknown): Objective {
  const field = `objectives[${index}]`
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  if (typeof value.description !== 'string') fail(levelId, `${field}.description`, 'must be a string')

  const check = validateObjectiveCheck(levelId, index, value.check)
  return { description: value.description, check }
}

export function validateLevel(data: unknown): Level {
  if (!isRecord(data)) throw new LevelValidationError('unknown', '(root)', 'must be an object')

  const levelId = typeof data.id === 'string' && data.id.length > 0 ? data.id : 'unknown'

  if (typeof data.id !== 'string' || data.id.length === 0) {
    fail(levelId, 'id', 'must be a non-empty string')
  }
  if (typeof data.title !== 'string' || data.title.length === 0) {
    fail(levelId, 'title', 'must be a non-empty string')
  }
  if (typeof data.description !== 'string') {
    fail(levelId, 'description', 'must be a string')
  }

  const initialState = validateInitialState(levelId, data.initialState)

  if (!Array.isArray(data.objectives) || data.objectives.length === 0) {
    fail(levelId, 'objectives', 'must be a non-empty array')
  }
  const objectives = data.objectives.map((obj, i) => validateObjective(levelId, i, obj))

  if (!Array.isArray(data.hints) || !data.hints.every((h) => typeof h === 'string')) {
    fail(levelId, 'hints', 'must be an array of strings')
  }

  if (data.maxCommands !== undefined && typeof data.maxCommands !== 'number') {
    fail(levelId, 'maxCommands', 'must be a number when present')
  }

  return {
    id: data.id,
    title: data.title,
    description: data.description,
    initialState,
    objectives,
    hints: data.hints as string[],
    maxCommands: data.maxCommands as number | undefined,
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all 12 `validateLevel` tests green.

- [ ] **Step 5: Add `maxCommands` to the 4 existing basics levels**

These values match each level's already-verified minimal solution in `src/levels/index.test.ts`.

Edit `src/levels/basics-01.json` — append `"maxCommands": 1` after `hints`:

```json
{
  "id": "basics-01",
  "title": "Primera resolución DNS",
  "description": "Necesitás llegar al servidor 'web', pero todavía no sabés su dirección IP. Resolvelo por nombre.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": {}
  },
  "objectives": [
    { "description": "Resolvé el host 'web' con dig", "check": { "type": "commandRan", "verb": "dig", "host": "web" } }
  ],
  "hints": ["Probá net dig web"],
  "maxCommands": 1
}
```

Edit `src/levels/basics-02.json` — append `"maxCommands": 3`:

```json
{
  "id": "basics-02",
  "title": "Bloqueado por el firewall",
  "description": "El servidor 'web' existe y tiene IP, pero el firewall deniega todo por default. Abrí su puerto de servicio y confirmá que responde.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": {}
  },
  "objectives": [
    { "description": "Lográ un ping exitoso a 'web'", "check": { "type": "commandRan", "verb": "ping", "host": "web" } }
  ],
  "hints": ["Probá net ping web (te va a bloquear el firewall)", "Abrí el puerto con net fw allow 80", "Reintentá net ping web"],
  "maxCommands": 3
}
```

Edit `src/levels/basics-03.json` — append `"maxCommands": 1`:

```json
{
  "id": "basics-03",
  "title": "Cerrar una puerta vieja",
  "description": "Quedó abierta una regla del viejo panel de administración (puerto 8080) que ya nadie usa. Es un riesgo de seguridad: cerrala.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": { "80": "allow", "8080": "allow" }
  },
  "objectives": [
    { "description": "Denegá el puerto 8080", "check": { "type": "firewallRule", "port": 8080, "action": "deny" } }
  ],
  "hints": ["Mirá las reglas actuales con net fw list", "Cerrá el puerto viejo con net fw deny 8080"],
  "maxCommands": 1
}
```

Edit `src/levels/basics-04.json` — append `"maxCommands": 2`:

```json
{
  "id": "basics-04",
  "title": "Principio de mínimo privilegio",
  "description": "Hay dos servidores: 'web' (debe quedar accesible) y 'db' (nunca debería estar expuesta directamente). El firewall actual tiene la configuración invertida: arreglalo para que 'net fw list' refleje exactamente lo que corresponde.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" },
      "db": { "name": "db", "ip": "10.0.0.10", "port": 5432, "protocol": "TCP" }
    },
    "firewall": { "5432": "allow" }
  },
  "objectives": [
    { "description": "'net fw list' debe mostrar exactamente: 80 allow, 5432 deny", "check": { "type": "firewallExact", "rules": { "80": "allow", "5432": "deny" } } }
  ],
  "hints": ["Revisá net fw list", "Abrí el puerto de 'web': net fw allow 80", "Cerrá el puerto de 'db': net fw deny 5432"],
  "maxCommands": 2
}
```

- [ ] **Step 6: Replace the blind cast in `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import { validateLevel } from '../lib/game/levelValidation'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const RAW_LEVELS: unknown[] = [basics01, basics02, basics03, basics04]

export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    registerLevel(validateLevel(raw))
  }
}
```

- [ ] **Step 7: Run the full suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
pnpm check
```

Expected: PASS on both — `src/levels/index.test.ts`'s existing 4-level solving tests still pass (they only assert on the objectives, unaffected by `maxCommands` or by going through `validateLevel` instead of a raw cast), plus all `levelValidation.test.ts` tests green, `0 ERRORS 0 WARNINGS`.

- [ ] **Step 8: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/game/levelValidation.ts src/lib/game/levelValidation.test.ts src/levels/index.ts src/levels/basics-01.json src/levels/basics-02.json src/levels/basics-03.json src/levels/basics-04.json
git commit -m "fix: replace blind 'as unknown as Level' cast with a runtime validation guard"
```

---

## Task 6: 4 new "challenges" levels

**Files:**
- Create: `src/levels/challenges-01.json`, `src/levels/challenges-02.json`, `src/levels/challenges-03.json`, `src/levels/challenges-04.json`
- Modify: `src/levels/index.ts` (register the 4 new levels), `src/levels/index.test.ts` (extend `SOLUTIONS`, bump the level count to 8)

**Interfaces:**
- Consumes: `validateLevel` from `../lib/game/levelValidation` (Task 5); `registerLevel`, `getAllLevels`, `checkAllObjectives` from `../lib/game/levelManager`; `parseCommand` from `../lib/engine/parser`; `applyCommand` from `../lib/engine/simulator`.
- Produces: `registerAllLevels()` now registers 8 levels — consumed by Task 7 (`progression.ts`'s tests reference the `basics-`/`challenges-` prefixes) and Task 10 (`LevelSelect.svelte`).

Each level's `maxCommands` equals its scripted minimal solution's length (verified by the integration test in Step 4 below), same convention as the 4 `basics-*` levels.

- [ ] **Step 1: Write the failing (extended) integration test**

Edit `src/levels/index.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { NetState, ParsedCommand } from '../lib/engine/network'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['net dig web'],
  'basics-02': ['net ping web', 'net fw allow 80', 'net ping web'],
  'basics-03': ['net fw deny 8080'],
  'basics-04': ['net fw allow 80', 'net fw deny 5432'],
  'challenges-01': ['net fw allow 80', 'net fw allow 443', 'net fw deny 5432', 'net ping web', 'net ping api'],
  'challenges-02': ['net fw allow 80', 'net fw deny 8080', 'net fw deny 21', 'net fw deny 23'],
  'challenges-03': [
    'net fw allow 80',
    'net fw allow 443',
    'net fw deny 6379',
    'net fw deny 5432',
    'net ping web',
    'net ping api',
  ],
  'challenges-04': [
    'net dig api',
    'net fw allow 80',
    'net fw allow 443',
    'net fw deny 5432',
    'net ping web',
    'net ping api',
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
      let state: NetState = level.initialState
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `getAllLevels().length` is still 4 (the 4 `challenges-*.json` files and their imports don't exist yet), and the per-`challenges-*` solving tests don't exist to run against real levels yet.

- [ ] **Step 3: Create `src/levels/challenges-01.json`**

```json
{
  "id": "challenges-01",
  "title": "Salida a producción",
  "description": "Estás llevando a producción un stack de 3 servicios: 'web' (HTTP), 'api' (HTTPS) y 'db' (la base de datos, que nunca debe quedar expuesta). Configurá el firewall para el estado final correcto y confirmá que los servicios públicos responden.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.1.5", "port": 80, "protocol": "HTTP" },
      "api": { "name": "api", "ip": "10.0.1.6", "port": 443, "protocol": "HTTPS" },
      "db": { "name": "db", "ip": "10.0.1.20", "port": 5432, "protocol": "TCP" }
    },
    "firewall": {}
  },
  "objectives": [
    { "description": "'net fw list' debe mostrar exactamente: 80 allow, 443 allow, 5432 deny", "check": { "type": "firewallExact", "rules": { "80": "allow", "443": "allow", "5432": "deny" } } },
    { "description": "Confirmá que 'web' responde", "check": { "type": "commandRan", "verb": "ping", "host": "web" } },
    { "description": "Confirmá que 'api' responde", "check": { "type": "commandRan", "verb": "ping", "host": "api" } }
  ],
  "hints": [
    "Son 3 hosts y 3 reglas — mirá net fw list para ubicarte",
    "Abrí 'web': net fw allow 80",
    "Abrí 'api': net fw allow 443",
    "Cerrá 'db' explícitamente, aunque el default ya sea deny: net fw deny 5432",
    "Confirmá con net ping web y net ping api"
  ],
  "maxCommands": 5
}
```

- [ ] **Step 4: Create `src/levels/challenges-02.json`**

```json
{
  "id": "challenges-02",
  "title": "Bomba de tiempo",
  "description": "Una auditoría de seguridad encontró el firewall de 'web' totalmente mal configurado: el puerto real del servicio está bloqueado, y quedaron abiertos un panel de administración viejo (8080), FTP (21) y Telnet (23). Corregilo.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.2.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": { "80": "deny", "8080": "allow", "21": "allow", "23": "allow" }
  },
  "objectives": [
    { "description": "'net fw list' debe mostrar exactamente: 80 allow, 8080 deny, 21 deny, 23 deny", "check": { "type": "firewallExact", "rules": { "80": "allow", "8080": "deny", "21": "deny", "23": "deny" } } }
  ],
  "hints": [
    "Mirá el desastre actual con net fw list",
    "El servicio real está bloqueado: net fw allow 80",
    "Cerrá el panel viejo: net fw deny 8080",
    "Cerrá FTP: net fw deny 21",
    "Cerrá Telnet: net fw deny 23"
  ],
  "maxCommands": 4
}
```

- [ ] **Step 5: Create `src/levels/challenges-03.json`**

```json
{
  "id": "challenges-03",
  "title": "Confianza cero",
  "description": "El firewall quedó invertido: los servicios públicos ('web' y 'api') están bloqueados, y los servicios internos ('cache' y 'db') están abiertos a cualquiera. Aplicá el principio de mínimo privilegio en los 4 puertos y confirmá el acceso a los servicios públicos.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.3.5", "port": 80, "protocol": "HTTP" },
      "api": { "name": "api", "ip": "10.0.3.6", "port": 443, "protocol": "HTTPS" },
      "cache": { "name": "cache", "ip": "10.0.3.10", "port": 6379, "protocol": "TCP" },
      "db": { "name": "db", "ip": "10.0.3.20", "port": 5432, "protocol": "TCP" }
    },
    "firewall": { "80": "deny", "443": "deny", "6379": "allow", "5432": "allow" }
  },
  "objectives": [
    { "description": "'net fw list' debe mostrar exactamente: 80 allow, 443 allow, 6379 deny, 5432 deny", "check": { "type": "firewallExact", "rules": { "80": "allow", "443": "allow", "6379": "deny", "5432": "deny" } } },
    { "description": "Confirmá que 'web' responde", "check": { "type": "commandRan", "verb": "ping", "host": "web" } },
    { "description": "Confirmá que 'api' responde", "check": { "type": "commandRan", "verb": "ping", "host": "api" } }
  ],
  "hints": [
    "Hay 4 puertos y están los 4 invertidos — arrancá con net fw list",
    "Los servicios públicos van 'allow': net fw allow 80 y net fw allow 443",
    "Los servicios internos van 'deny': net fw deny 6379 y net fw deny 5432",
    "Confirmá con net ping web y net ping api"
  ],
  "maxCommands": 6
}
```

- [ ] **Step 6: Create `src/levels/challenges-04.json`**

```json
{
  "id": "challenges-04",
  "title": "Onboarding del nuevo servicio",
  "description": "Se suma 'api' a la infraestructura pero todavía no tenés su IP a mano. Resolvela, abrí el acceso a 'web' y 'api', dejá 'db' explícitamente cerrada, y confirmá que ambos servicios públicos responden.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.4.5", "port": 80, "protocol": "HTTP" },
      "api": { "name": "api", "ip": "10.0.4.6", "port": 443, "protocol": "HTTPS" },
      "db": { "name": "db", "ip": "10.0.4.20", "port": 5432, "protocol": "TCP" }
    },
    "firewall": {}
  },
  "objectives": [
    { "description": "Resolvé 'api' con dig", "check": { "type": "commandRan", "verb": "dig", "host": "api" } },
    { "description": "'net fw list' debe mostrar exactamente: 80 allow, 443 allow, 5432 deny", "check": { "type": "firewallExact", "rules": { "80": "allow", "443": "allow", "5432": "deny" } } },
    { "description": "Confirmá que 'web' responde", "check": { "type": "commandRan", "verb": "ping", "host": "web" } },
    { "description": "Confirmá que 'api' responde", "check": { "type": "commandRan", "verb": "ping", "host": "api" } }
  ],
  "hints": [
    "Empezá resolviendo la IP nueva: net dig api",
    "Abrí los dos servicios públicos: net fw allow 80 y net fw allow 443",
    "Dejá 'db' explícitamente cerrada: net fw deny 5432",
    "Confirmá con net ping web y net ping api"
  ],
  "maxCommands": 6
}
```

- [ ] **Step 7: Register the 4 new levels in `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import { validateLevel } from '../lib/game/levelValidation'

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
    registerLevel(validateLevel(raw))
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — `registers exactly 8 levels`, one passing solving test per level id (8 total), plus every earlier test still green.

- [ ] **Step 9: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 10: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/levels
git commit -m "feat: add 4 challenges levels (multi-host, allow+deny combos)"
```

---

## Task 7: Unlock/progression helpers

**Files:**
- Create: `src/lib/game/progression.ts`
- Test: `src/lib/game/progression.test.ts`

**Interfaces:**
- Consumes: `Level`, `LevelProgress` from `./objectives` (Task 1).
- Produces: `isChallengeLevel`, `areAllBasicsComplete`, `isLevelLocked` — consumed by Task 10 (`LevelSelect.svelte`).

Kept as pure, explicitly-parameterized functions (no reach into the global level registry) so they're trivially unit-testable without registering real levels.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/progression.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { isChallengeLevel, areAllBasicsComplete, isLevelLocked } from './progression'
import type { Level, LevelProgress } from './objectives'

function level(id: string): Level {
  return {
    id,
    title: id,
    description: '',
    initialState: { hosts: {}, firewall: {} },
    objectives: [],
    hints: [],
  }
}

const ALL_LEVELS: Level[] = [
  level('basics-01'),
  level('basics-02'),
  level('basics-03'),
  level('basics-04'),
  level('challenges-01'),
  level('challenges-02'),
  level('challenges-03'),
  level('challenges-04'),
]

function progress(completedIds: string[]): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const id of completedIds) {
    result[id] = { completed: true, stars: 1, hintsUsed: 0 }
  }
  return result
}

describe('isChallengeLevel', () => {
  it('is true for challenges-* levels', () => {
    expect(isChallengeLevel(level('challenges-01'))).toBe(true)
  })

  it('is false for basics-* levels', () => {
    expect(isChallengeLevel(level('basics-01'))).toBe(false)
  })
})

describe('areAllBasicsComplete', () => {
  it('is false when no basics level is registered', () => {
    expect(areAllBasicsComplete([], {})).toBe(false)
  })

  it('is false when some basics levels are missing progress', () => {
    const partial = progress(['basics-01', 'basics-02', 'basics-03'])
    expect(areAllBasicsComplete(ALL_LEVELS, partial)).toBe(false)
  })

  it('is true when every basics level is completed, regardless of challenges progress', () => {
    const complete = progress(['basics-01', 'basics-02', 'basics-03', 'basics-04'])
    expect(areAllBasicsComplete(ALL_LEVELS, complete)).toBe(true)
  })
})

describe('isLevelLocked', () => {
  it('locks a challenges level when basics are incomplete', () => {
    expect(isLevelLocked(level('challenges-01'), ALL_LEVELS, {})).toBe(true)
  })

  it('unlocks a challenges level once all basics are complete', () => {
    const complete = progress(['basics-01', 'basics-02', 'basics-03', 'basics-04'])
    expect(isLevelLocked(level('challenges-01'), ALL_LEVELS, complete)).toBe(false)
  })

  it('never locks a basics level', () => {
    expect(isLevelLocked(level('basics-01'), ALL_LEVELS, {})).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `./progression` module does not exist yet.

- [ ] **Step 3: Create `src/lib/game/progression.ts`**

```ts
import type { Level, LevelProgress } from './objectives'

const CHALLENGES_PREFIX = 'challenges-'
const BASICS_PREFIX = 'basics-'

export function isChallengeLevel(level: Level): boolean {
  return level.id.startsWith(CHALLENGES_PREFIX)
}

export function areAllBasicsComplete(
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  return isChallengeLevel(level) && !areAllBasicsComplete(allLevels, progress)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all 8 `progression.ts` tests green.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/game/progression.ts src/lib/game/progression.test.ts
git commit -m "feat: add basics-before-challenges unlock rule"
```

---

## Task 8: Wire stats, hints, and scoring into the game store

**Files:**
- Modify: `src/lib/stores/game.ts`, `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `calculateScore` from `../game/scoring` (Task 4); `updateLevelProgress`, `saveToLocalStorage`, `incrementDigsRun`, `incrementPingsRun`, `incrementFwRulesChanged` from `./player` (Task 3).
- Produces: extended `GameState` (`commandCount`, `hintsUsed`, `hintsRevealed`, `completed`), `revealHint()`, `completeLevel()` — consumed by Task 9 (`Game.svelte`).

- [ ] **Step 1: Extend the failing tests**

Edit `src/lib/stores/game.test.ts`:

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
import { netState } from './network'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' },
    },
    objectives: [{ description: 'succeed', check: { type: 'commandRan', verb: 'ping', host: 'web' } }],
    hints: [],
    ...overrides,
  }
}

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
    hasSeenOnboarding: false,
  })
}

describe('startLevel', () => {
  it('resets net state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('net ping web')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        hosts: { db: { name: 'db', ip: '10.0.0.10', port: 5432, protocol: 'TCP' } },
        firewall: { '5432': 'deny' },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(netState).hosts['db'].ip).toBe('10.0.0.10')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('net ping web')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('net ping ghost')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('net fw list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('fwList')
  })

  it('handles the clear builtin without touching net state', () => {
    const before = get(netState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(netState)).toEqual(before)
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

describe('stat tracking through executeCommand', () => {
  beforeEach(() => {
    resetPlayerSave()
    localStorage.clear()
    startLevel(testLevel())
  })

  it('increments pingsRun only on a successful ping', () => {
    executeCommand('net ping ghost')
    expect(get(playerSave).stats.pingsRun).toBe(0)

    executeCommand('net ping web')
    expect(get(playerSave).stats.pingsRun).toBe(1)
  })

  it('increments digsRun on a successful dig', () => {
    executeCommand('net dig web')
    expect(get(playerSave).stats.digsRun).toBe(1)
  })

  it('increments fwRulesChanged on fw allow and fw deny', () => {
    executeCommand('net fw allow 443')
    executeCommand('net fw deny 443')
    expect(get(playerSave).stats.fwRulesChanged).toBe(2)
  })

  it('does not increment fwRulesChanged when the port is missing', () => {
    executeCommand('net fw allow')
    expect(get(playerSave).stats.fwRulesChanged).toBe(0)
  })
})

describe('revealHint', () => {
  it('reveals hints one at a time and tracks hintsUsed', () => {
    startLevel(testLevel({ hints: ['first', 'second'] }))

    expect(revealHint()).toBe('first')
    expect(get(gameState).hintsUsed).toBe(1)

    expect(revealHint()).toBe('second')
    expect(get(gameState).hintsUsed).toBe(2)

    expect(revealHint()).toBeNull()
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null when there is no current level', () => {
    gameState.set({
      screen: 'select',
      currentLevel: null,
      ranCommands: [],
      objectiveResults: [],
      commandCount: 0,
      hintsUsed: 0,
      hintsRevealed: 0,
      completed: false,
    })
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    resetPlayerSave()
    localStorage.clear()
  })

  it('returns null when the level is not complete', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    expect(completeLevel()).toBeNull()
  })

  it('awards 3 stars for an optimal, hint-free solve and persists progress', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('net ping web')

    const result = completeLevel()

    expect(result).toEqual({ score: expect.any(Number), stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('awards fewer stars when a hint was used', () => {
    startLevel(testLevel({ maxCommands: 1, hints: ['use net ping web'] }))
    revealHint()
    executeCommand('net ping web')

    const result = completeLevel()

    expect(result?.stars).toBe(1)
  })

  it('persists the save to localStorage', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('net ping web')
    completeLevel()

    const raw = localStorage.getItem('oh-my-networking-save')
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).levels['test-level'].completed).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify the new ones fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: FAIL — `revealHint`/`completeLevel` are not exported yet, `gameState` has no `commandCount`/`hintsUsed`/`hintsRevealed`/`completed` fields yet, and `playerSave.stats` never changes on command execution yet.

- [ ] **Step 3: Rewrite `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/network'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { netState, resetNetState } from './network'
import {
  updateLevelProgress,
  saveToLocalStorage,
  incrementDigsRun,
  incrementPingsRun,
  incrementFwRulesChanged,
} from './player'

export type GameScreen = 'select' | 'game'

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
  resetNetState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

function trackStat(verb: ParsedCommand['verb']): void {
  if (verb === 'dig') incrementDigsRun()
  else if (verb === 'ping') incrementPingsRun()
  else if (verb === 'fwAllow' || verb === 'fwDeny') incrementFwRulesChanged()
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(netState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(netState)
  const result = applyCommand(state, cmd)
  netState.set(result.state)

  if (!result.error) trackStat(cmd.verb)

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const commandCount = g.commandCount + 1
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return {
      ...g,
      ranCommands,
      commandCount,
      objectiveResults,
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

  saveToLocalStorage()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: PASS — all 17 `game.ts` tests green (5 pre-existing + 4 stat-tracking + 2 `revealHint` + 3 `completeLevel`), plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/lib/stores/game.ts src/lib/stores/game.test.ts
git commit -m "feat: wire stat tracking, hint reveal, and level completion into the game store"
```

---

## Task 9: Game screen UI — incremental hints and completion banner

**Files:**
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `gameState`, `isLevelComplete`, `revealHint`, `completeLevel`, `setScreen` from `../lib/stores/game` (Task 8).

No dedicated test file (leaf UI screen, same convention as sibling projects). The static "show all hints" `<details>` block is replaced with a one-hint-at-a-time reveal button so `hintsUsed` (Task 8) reflects real play instead of always being `0`.

- [ ] **Step 1: Replace `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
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

  const allHintsRevealed = $derived(
    $gameState.currentLevel !== null && $gameState.hintsRevealed >= $gameState.currentLevel.hints.length,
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

  .result {
    text-align: center;
    padding: 12px;
    margin-top: 16px;
    background: var(--bg-surface);
    border-radius: 6px;
    border: 1px solid var(--border);
  }

  .stars-big {
    font-size: 28px;
    color: var(--yellow);
    letter-spacing: 4px;
  }

  .score {
    font-size: 15px;
    margin-top: 6px;
    color: var(--text);
    font-family: monospace;
  }

  .hints {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 16px;
  }

  .hint {
    color: var(--yellow);
    font-size: 12px;
    padding: 6px 8px;
    background: var(--bg);
    border-left: 2px solid var(--yellow);
    border-radius: 0 4px 4px 0;
    line-height: 1.4;
  }

  .hint-btn {
    background: none;
    border: 1px solid var(--border);
    color: var(--text);
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
    text-align: left;
    align-self: flex-start;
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
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
pnpm check
```

Expected: PASS on both — no `.test.ts` file targets this screen, so the test count is unchanged from Task 8; `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/screens/Game.svelte
git commit -m "feat: incremental hint reveal and stars/score banner in the game screen"
```

---

## Task 10: Level select UI — lock icon/state, stars, achievements badge

**Files:**
- Modify: `src/screens/LevelSelect.svelte`

**Interfaces:**
- Consumes: `getAllLevels` from `../lib/game/levelManager`; `startLevel` from `../lib/stores/game`; `playerSave` from `../lib/stores/player` (Task 3); `isLevelLocked` from `../lib/game/progression` (Task 7); `getAllAchievements`, `checkAchievements` from `../lib/gamification/achievements` (Task 2).

No dedicated test file (leaf UI screen; the unlock logic itself is already covered by `progression.test.ts` in Task 7). A `challenges-*` level shows a lock icon and is disabled until every `basics-*` level is completed; completed levels show their earned stars; the header shows an achievements counter badge.

- [ ] **Step 1: Replace `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { isLevelLocked } from '../lib/game/progression'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'

  const levels = getAllLevels()
  const totalAchievements = getAllAchievements().length

  const earnedAchievements = $derived(
    checkAchievements($playerSave.levels, $playerSave.stats, levels.length).length,
  )
</script>

<div class="select-screen">
  <div class="header-row">
    <h1>oh-my-networking</h1>
    <span class="achievements-badge">🏆 {earnedAchievements}/{totalAchievements}</span>
  </div>
  <p>Elegí un nivel para empezar</p>
  <ul>
    {#each levels as level (level.id)}
      {@const locked = isLevelLocked(level, levels, $playerSave.levels)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button onclick={() => startLevel(level)} disabled={locked}>
          <span class="title">
            {level.title}
            {#if locked}<span class="lock">🔒</span>{/if}
          </span>
          <span class="desc">
            {locked ? 'Completá todos los niveles de basics para desbloquear' : level.description}
          </span>
          {#if progress?.completed}
            <span class="stars">{'★'.repeat(progress.stars)}{'☆'.repeat(3 - progress.stars)}</span>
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

  .header-row {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  h1 { font-size: 28px; }

  .achievements-badge {
    font-size: 14px;
    color: var(--text-muted);
    font-family: monospace;
  }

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

  button:hover { border-color: var(--blue); }

  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  button:disabled:hover { border-color: var(--border); }

  .title { font-weight: bold; display: flex; align-items: center; gap: 6px; }

  .lock { font-size: 13px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { color: var(--yellow); font-size: 13px; letter-spacing: 2px; }
</style>
```

- [ ] **Step 2: Run the full test suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
pnpm check
```

Expected: PASS on both — unchanged test count from Task 9, `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/screens/LevelSelect.svelte
git commit -m "feat: lock challenges levels until basics are complete, show stars and achievements badge"
```

---

## Task 11: Onboarding overlay

**Files:**
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `setHasSeenOnboarding` from `../lib/stores/player` (Task 3, inside `Onboarding.svelte`); `playerSave`, `loadFromLocalStorage` from `../lib/stores/player` (inside `+page.svelte`).
- Produces: the onboarding overlay, shown once and gated by `playerSave.hasSeenOnboarding` — Task 12 only verifies the finished app.

No dedicated test file (leaf UI screen, same convention as sibling projects; the flag it reads/writes is already covered by `player.test.ts` in Task 3).

- [ ] **Step 1: Create `src/screens/Onboarding.svelte`**

```svelte
<script lang="ts">
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es una dirección IP?',
      body: 'Cada host de una red tiene una dirección IP: un identificador numérico único que permite ubicarlo, como un número de casa. Los nombres (como "web" o "api") son más fáciles de recordar, pero la red necesita la IP para saber a dónde mandar el tráfico — por eso existe la resolución de nombres.',
      icon: '🌐',
    },
    {
      title: '¿Qué es un firewall?',
      body: 'Un firewall decide qué tráfico puede pasar y cuál no, puerto por puerto. En este juego el firewall es "default-deny": si un puerto no tiene una regla explícita, se lo trata como bloqueado. Vos vas a administrar esas reglas con allow y deny — nunca se borran, solo se agregan o se sobreescriben.',
      icon: '🛡️',
      tips: [
        'allow abre un puerto explícitamente',
        'deny lo cierra explícitamente',
        'Sin regla explícita, el default es deny',
      ],
    },
    {
      title: '¿Cómo se juega?',
      body: 'Cada nivel tiene objetivos que cumplís escribiendo comandos en la terminal de abajo. Todos empiezan con "net". Escribí el comando, presioná Enter, y mirá la respuesta.',
      icon: '⌨️',
      tips: [
        'net dig <host> resuelve un nombre a su IP',
        'net ping <host> prueba si el servicio responde',
        'net fw allow/deny <puerto> y net fw list administran el firewall',
      ],
    },
  ]

  let index = $state(0)

  function next() {
    if (index < SCREENS.length - 1) {
      index += 1
    } else {
      setHasSeenOnboarding(true)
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

- [ ] **Step 2: Wire it up in `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { onMount } from 'svelte'
  import { gameState } from '../lib/stores/game'
  import { playerSave, loadFromLocalStorage } from '../lib/stores/player'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
  import Onboarding from '../screens/Onboarding.svelte'

  let ready = $state(false)

  onMount(() => {
    loadFromLocalStorage()
    ready = true
  })
</script>

{#if !ready}
  <!-- avoid an onboarding flash before localStorage finishes loading -->
{:else if !$playerSave.hasSeenOnboarding}
  <Onboarding />
{:else if $gameState.screen === 'game'}
  <Game />
{:else}
  <LevelSelect />
{/if}
```

- [ ] **Step 3: Run the full test suite and type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
pnpm check
```

Expected: PASS on both — unchanged test count from Task 10, `0 ERRORS 0 WARNINGS`.

- [ ] **Step 4: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add src/screens/Onboarding.svelte src/routes/+page.svelte
git commit -m "feat: add one-time onboarding overlay (IP/DNS/firewall basics)"
```

---

## Task 12: Final verification and README update

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm test
```

Expected: all tests pass — parser/simulator (MVP), levelManager (MVP), achievements (Task 2), player store (Task 3), scoring (Task 4), levelValidation (Task 5), level content (Task 6, 8 levels), progression (Task 7), game store (Task 8).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-networking/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-networking" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Update `README.md`**

Add a "Wave 1: progresión y enganche" section after the existing "MVP actual" section:

```markdown
## Wave 1: progresión y enganche

- Guardado de progreso en `localStorage` (sin Tauri): niveles completados, estrellas, puntaje total y stats del jugador (`digsRun`, `pingsRun`, `fwRulesChanged`).
- 8 logros basados en esos stats y en el progreso de niveles (primer dig, primer ping exitoso, primera regla de firewall, completar todo, 3 estrellas en todo, y 3 umbrales intermedios).
- Puntaje de 1 a 3 estrellas por nivel según pistas usadas y comandos vs. el presupuesto (`maxCommands`) de cada nivel.
- 4 niveles nuevos "challenges" (multi-host, combinan `allow` y `deny` para llegar a un ruleset final exacto), desbloqueados recién al completar los 4 niveles "basics".
- Onboarding de bienvenida (IP/DNS, firewall, cómo jugar), mostrado una sola vez.
- Corrección transversal: el contenido de niveles JSON ahora se valida en runtime (`levelValidation.ts`) en vez de castearse a ciegas — un nivel malformado falla ruidosamente, nombrando el id y el campo inválido.

Ver `docs/superpowers/specs/2026-07-16-oh-my-networking-wave1-progression-design.md` para el diseño completo y qué queda fuera de esta wave (dashboard visual y editor de configuración en vivo son las próximas 2 waves).
```

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git add README.md
git commit -m "docs: document Wave 1 progression and engagement features in the README"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-networking
git log --oneline
git status
```

Expected: 13 new commits since the Wave 1 spec commit (Tasks 1-12, one commit each, Task 3 and Task 5 each produce a single commit despite multiple steps), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- Visual dashboard of network/firewall state — Wave 2.
- Live config editor — Wave 3.
- Additional domain depth (`traceroute`, recursive DNS, `Load Balancer` as a verb) — Wave 4, and already out of scope per the MVP spec regardless.
- Tauri, or any persistence mechanism other than `localStorage`.
- Per-level guided tutorial (`TutorialOverlay`/`LEVEL_TUTORIALS`-style, as in `oh-my-kube`) — this wave only adds the single onboarding overlay.
- A dedicated achievements gallery screen — covered by the counter badge in `LevelSelect` instead (see spec, Decisiones tomadas #6).
- Time-based scoring component — the spec's scoring rule is explicitly hints + command count vs. `maxCommands`, no clock.
- Deletable firewall rules, per-level `unlocks` chains, or any change to the 5-verb command grammar.
- Updating `docs/Roadmap.md`/`roadmap.ts` in the `oh-my-devops` hub — the responsibility of the orchestrator running all 4 waves across the 10 games, not this per-repo plan.
