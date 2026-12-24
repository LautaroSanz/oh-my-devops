# Beginner Onboarding & Learning Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make oh-my-kube approachable for players with zero container/Kubernetes background, and make it feel like a learning tool rather than a scored competition — without touching the existing scoring/achievement engine.

**Architecture:** Three additive, independent pieces layered on top of the existing Svelte stores: (1) a `learningMode` display flag in `PlayerSettings` that gates competitive UI, (2) a static concept glossary + per-level trigger table that shows a one-time explainer modal, (3) a first-run onboarding screen. All persistence goes through the existing `playerSave` store and `saveToFile()`/`loadFromFile()` — no new storage mechanism.

**Tech Stack:** Svelte 5 (runes), TypeScript, Vitest.

## Global Constraints

- **Immutability:** all store updates return new objects via spread — never mutate `PlayerSave` in place (matches `updateLevelProgress`'s existing pattern in `player.ts`).
- **No new dependencies:** everything is built with what's already installed.
- **No automated tests for `.svelte` files:** the project has zero component tests today (`Terminal`, `ClusterView`, `LevelInfo`, `Menu`, `Game`, `Sandbox`, `Achievements` are all untested — only `src/lib/engine/**`, `src/lib/game/**`, `src/lib/gamification/**` have Vitest coverage). Follow this convention: new/modified `.svelte` files are verified manually via `pnpm tauri dev`, not with automated tests.
- **No changes to scoring/achievements logic:** `scoring.ts`, `achievements.ts`, `levelManager.ts`, and all 30 level JSON files are untouched by this plan.
- **Package manager:** pnpm.
- **CSS tokens:** use the existing variables from `src/app.css` (`--bg`, `--bg-surface`, `--bg-overlay`, `--text`, `--text-muted`, `--border`, `--green`, `--red`, `--yellow`, `--blue`, `--orange`, `--purple`) — do not hardcode hex colors in new components.

---

### Task 1: Player Store — Learning Mode, Onboarding Flag, Seen Concepts

**Files:**
- Modify: `src/lib/stores/player.ts`
- Test: `src/lib/stores/player.test.ts` (new file)

**Interfaces:**
- Consumes: nothing new — extends the existing `PlayerSave`/`PlayerSettings` interfaces and `playerSave` writable store already in this file.
- Produces: `PlayerSettings.learningMode: boolean`, `PlayerSave.hasSeenOnboarding: boolean`, `PlayerSave.seenConcepts: string[]`, and three exported functions: `setLearningMode(enabled: boolean): void`, `setHasSeenOnboarding(seen: boolean): void`, `markConceptsSeen(ids: string[]): void`. All three call `saveToFile()` at the end (fire-and-forget, matching `updateLevelProgress`'s existing call style — no `await`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/stores/player.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { playerSave, setLearningMode, setHasSeenOnboarding, markConceptsSeen } from './player'

describe('player store defaults', () => {
  it('learningMode defaults to true', () => {
    expect(get(playerSave).settings.learningMode).toBe(true)
  })

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('seenConcepts defaults to an empty array', () => {
    expect(get(playerSave).seenConcepts).toEqual([])
  })
})

describe('setLearningMode', () => {
  it('updates settings.learningMode without touching other settings', () => {
    const before = get(playerSave).settings
    setLearningMode(false)
    const after = get(playerSave).settings
    expect(after.learningMode).toBe(false)
    expect(after.theme).toBe(before.theme)
    expect(after.fontSize).toBe(before.fontSize)
  })
})

describe('setHasSeenOnboarding', () => {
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

describe('markConceptsSeen', () => {
  beforeEach(() => {
    playerSave.update((p) => ({ ...p, seenConcepts: [] }))
  })

  it('appends new concept ids', () => {
    markConceptsSeen(['pod', 'namespace'])
    expect(get(playerSave).seenConcepts).toEqual(['pod', 'namespace'])
  })

  it('does not duplicate ids already seen', () => {
    markConceptsSeen(['pod'])
    markConceptsSeen(['pod', 'deployment'])
    expect(get(playerSave).seenConcepts).toEqual(['pod', 'deployment'])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test player
```

Expected: FAIL — `setLearningMode`, `setHasSeenOnboarding`, `markConceptsSeen` are not exported, and `learningMode`/`hasSeenOnboarding`/`seenConcepts` don't exist on the default save shape.

- [ ] **Step 3: Implement the store additions**

In `src/lib/stores/player.ts`, update the `PlayerSettings` interface:

```typescript
export interface PlayerSettings {
  theme: 'dark' | 'light'
  fontSize: number
  locale: 'en' | 'es'
  learningMode: boolean
}
```

Update the `PlayerSave` interface:

```typescript
export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  settings: PlayerSettings
  hasSeenOnboarding: boolean
  seenConcepts: string[]
}
```

Update `defaultSave`:

```typescript
const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: {
    totalPodsCreated: 0,
    totalNamespacesUsed: 0,
    maxReplicasScaled: 0,
    totalApplyUsed: 0,
    totalSandboxResources: 0,
  },
  settings: { theme: 'dark', fontSize: 14, locale: 'en', learningMode: true },
  hasSeenOnboarding: false,
  seenConcepts: [],
}
```

Add the three new functions, right after `incrementApplyUsed`:

```typescript
export function setLearningMode(enabled: boolean): void {
  playerSave.update(($p) => ({
    ...$p,
    settings: { ...$p.settings, learningMode: enabled },
  }))
  saveToFile()
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToFile()
}

export function markConceptsSeen(ids: string[]): void {
  playerSave.update(($p) => ({
    ...$p,
    seenConcepts: [...new Set([...$p.seenConcepts, ...ids])],
  }))
  saveToFile()
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test player
```

Expected: PASS

- [ ] **Step 5: Run the full suite and typecheck**

```bash
pnpm test
pnpm check
```

Expected: PASS, no type errors. (Note: `loadFromFile()`'s `JSON.parse` path means a save file written by a version of the app before this task will be missing `hasSeenOnboarding`/`seenConcepts`/`settings.learningMode` — they'll be `undefined` at runtime for existing saves. This is acceptable: the game has no released saves yet, and `undefined` for `hasSeenOnboarding` is falsy, so an old save just re-triggers onboarding once, which is harmless.)

- [ ] **Step 6: Commit**

```bash
git add src/lib/stores/player.ts src/lib/stores/player.test.ts
git commit -m "feat: add learning mode, onboarding flag, and seen-concepts tracking to player store"
```

---

### Task 2: Concept Glossary Content

**Files:**
- Create: `src/lib/content/concepts.ts`
- Test: `src/lib/content/concepts.test.ts`

**Interfaces:**
- Consumes: level ids from the existing level registry (`basics-01`, `basics-03`, `workloads-01`, `workloads-04`, `config-01`, `config-02`, `config-04` — all real, already-registered ids from `src/levels/index.ts`).
- Produces: `ConceptId` type, `ConceptEntry` interface, `CONCEPTS: Record<ConceptId, ConceptEntry>`, `FIRST_LEVEL_FOR_CONCEPT: Record<ConceptId, string>`. Task 3 imports all four from this file.

- [ ] **Step 1: Write the failing test**

Create `src/lib/content/concepts.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { CONCEPTS, FIRST_LEVEL_FOR_CONCEPT } from './concepts'
import { registerAllLevels } from '../../levels'
import { loadLevel } from '../game/levelManager'

registerAllLevels()

describe('concept glossary', () => {
  const conceptIds = Object.keys(CONCEPTS)

  it('has a FIRST_LEVEL_FOR_CONCEPT entry for every concept', () => {
    for (const id of conceptIds) {
      expect(FIRST_LEVEL_FOR_CONCEPT[id as keyof typeof FIRST_LEVEL_FOR_CONCEPT]).toBeDefined()
    }
  })

  it('every FIRST_LEVEL_FOR_CONCEPT value is a real registered level', () => {
    for (const levelId of Object.values(FIRST_LEVEL_FOR_CONCEPT)) {
      expect(loadLevel(levelId)).toBeDefined()
    }
  })

  it('every concept has a non-empty title and explanation', () => {
    for (const id of conceptIds) {
      const entry = CONCEPTS[id as keyof typeof CONCEPTS]
      expect(entry.title.length).toBeGreaterThan(0)
      expect(entry.explanation.length).toBeGreaterThan(0)
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
pnpm test concepts
```

Expected: FAIL — `src/lib/content/concepts.ts` does not exist.

- [ ] **Step 3: Implement the glossary**

Create `src/lib/content/concepts.ts`:

```typescript
export type ConceptId =
  | 'container'
  | 'namespace'
  | 'pod'
  | 'deployment'
  | 'service'
  | 'configmap'
  | 'secret'
  | 'ingress'

export interface ConceptEntry {
  id: ConceptId
  title: string
  explanation: string
}

export const CONCEPTS: Record<ConceptId, ConceptEntry> = {
  container: {
    id: 'container',
    title: 'Contenedor',
    explanation:
      'Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.',
  },
  namespace: {
    id: 'namespace',
    title: 'Namespace',
    explanation:
      'Un Namespace es una forma de dividir un cluster de Kubernetes en "carpetas" separadas. Sirve para organizar recursos de distintos equipos o proyectos sin que se pisen entre sí, aunque estén corriendo en el mismo cluster.',
  },
  pod: {
    id: 'pod',
    title: 'Pod',
    explanation:
      'Un Pod es la unidad más chica que corre en Kubernetes: es un contenedor (o un grupo chico de contenedores) que comparten red y almacenamiento. Cuando le pedís a Kubernetes que corra tu app, en el fondo siempre está creando uno o más Pods.',
  },
  deployment: {
    id: 'deployment',
    title: 'Deployment',
    explanation:
      'Un Deployment le dice a Kubernetes "quiero N copias de este Pod corriendo todo el tiempo". Si una copia se cae, el Deployment crea otra automáticamente. Es la forma normal de correr una app que necesita estar siempre disponible.',
  },
  service: {
    id: 'service',
    title: 'Service',
    explanation:
      'Los Pods van y vienen (se reinician, cambian de dirección interna), así que necesitan una puerta de entrada estable. Un Service es esa puerta: un nombre y dirección fijos que siempre apuntan a las copias de tu app que estén corriendo en ese momento.',
  },
  configmap: {
    id: 'configmap',
    title: 'ConfigMap',
    explanation:
      'Un ConfigMap guarda configuración (valores, textos, archivos) por fuera del código de tu app, para poder cambiarla sin tener que reconstruir la aplicación. Por ejemplo, guardar en qué modo (producción o pruebas) tiene que arrancar.',
  },
  secret: {
    id: 'secret',
    title: 'Secret',
    explanation:
      'Un Secret es como un ConfigMap, pero pensado para datos sensibles: contraseñas, tokens, claves de acceso. Kubernetes los maneja con más cuidado (por ejemplo, nunca los muestra en texto plano al listarlos).',
  },
  ingress: {
    id: 'ingress',
    title: 'Ingress',
    explanation:
      'Un Ingress define cómo entra el tráfico de internet a tus Services — qué dominio y qué ruta (por ejemplo "miapp.com/api") va a cuál Service adentro del cluster. Es la puerta de entrada desde afuera hacia todo lo demás.',
  },
}

// Maps each concept to the first level in the curriculum that introduces it.
export const FIRST_LEVEL_FOR_CONCEPT: Record<ConceptId, string> = {
  container: 'basics-01',
  namespace: 'basics-01',
  pod: 'basics-03',
  deployment: 'workloads-01',
  service: 'workloads-04',
  configmap: 'config-01',
  secret: 'config-02',
  ingress: 'config-04',
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
pnpm test concepts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/content/concepts.ts src/lib/content/concepts.test.ts
git commit -m "feat: add beginner-friendly concept glossary with curriculum trigger points"
```

---

### Task 3: Concept Modal — In-Context Explainers

**Files:**
- Create: `src/components/ConceptModal.svelte`
- Modify: `src/screens/Game.svelte`

**Interfaces:**
- Consumes: `ConceptEntry`, `CONCEPTS`, `FIRST_LEVEL_FOR_CONCEPT` from Task 2 (`src/lib/content/concepts.ts`); `playerSave`, `markConceptsSeen` from Task 1 (`src/lib/stores/player.ts`); `gameState` from `src/lib/stores/game.ts` (existing, unchanged).
- Produces: `<ConceptModal concepts={ConceptEntry[]} onDismiss={(ids: string[]) => void} />` component, rendered by `Game.svelte`.

No automated tests for this task (Svelte components — see Global Constraints). Verify manually in Step 3.

- [ ] **Step 1: Create the ConceptModal component**

Create `src/components/ConceptModal.svelte`:

```svelte
<script lang="ts">
  import type { ConceptEntry } from '../lib/content/concepts'

  interface Props {
    concepts: ConceptEntry[]
    onDismiss: (ids: string[]) => void
  }

  let { concepts, onDismiss }: Props = $props()
  let index = $state(0)

  function next() {
    if (index < concepts.length - 1) {
      index += 1
    } else {
      onDismiss(concepts.map((c) => c.id))
    }
  }
</script>

<div class="overlay">
  <div class="modal">
    <div class="concept-title">{concepts[index].title}</div>
    <p class="concept-text">{concepts[index].explanation}</p>
    <button class="dismiss-btn" onclick={next}>
      {index < concepts.length - 1 ? 'Siguiente →' : 'Entendido'}
    </button>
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
    z-index: 100;
  }

  .modal {
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 24px;
    max-width: 420px;
    text-align: center;
  }

  .concept-title {
    font-size: 20px;
    font-weight: 700;
    color: var(--blue);
    margin-bottom: 12px;
  }

  .concept-text {
    color: var(--text);
    line-height: 1.6;
    margin: 0 0 20px;
  }

  .dismiss-btn {
    padding: 10px 24px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-overlay);
    color: var(--text);
    cursor: pointer;
    font-size: 14px;
  }

  .dismiss-btn:hover {
    background: var(--border);
  }
</style>
```

- [ ] **Step 2: Wire it into Game.svelte**

Replace the full contents of `src/screens/Game.svelte`:

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import ClusterView from '../components/ClusterView.svelte'
  import LevelInfo from '../components/LevelInfo.svelte'
  import ConceptModal from '../components/ConceptModal.svelte'
  import { gameState, setScreen } from '../lib/stores/game'
  import { playerSave, markConceptsSeen } from '../lib/stores/player'
  import { CONCEPTS, FIRST_LEVEL_FOR_CONCEPT, type ConceptEntry } from '../lib/content/concepts'

  let pendingConcepts: ConceptEntry[] = $state([])
  let lastCheckedLevelId: string | null = null

  $effect(() => {
    const level = $gameState.currentLevel
    if (!level || level.id === lastCheckedLevelId) return
    lastCheckedLevelId = level.id

    const seen = $playerSave.seenConcepts
    pendingConcepts = Object.values(CONCEPTS).filter(
      (c) => FIRST_LEVEL_FOR_CONCEPT[c.id] === level.id && !seen.includes(c.id),
    )
  })

  function onDismissConcepts(ids: string[]) {
    markConceptsSeen(ids)
    pendingConcepts = []
  }
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('menu')}>← Back</button>
    <span class="title">oh-my-kube</span>
  </header>

  <div class="main-area">
    <div class="panel cluster-panel">
      <ClusterView />
    </div>
    <div class="panel level-panel">
      {#if $gameState.screen === 'game'}
        <LevelInfo />
      {/if}
    </div>
  </div>

  <div class="terminal-area">
    <Terminal />
  </div>
</div>

{#if pendingConcepts.length > 0}
  <ConceptModal concepts={pendingConcepts} onDismiss={onDismissConcepts} />
{/if}

<style>
  .game-layout {
    display: grid;
    grid-template-rows: 40px 1fr 250px;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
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
    display: grid;
    grid-template-columns: 1fr 1fr;
    overflow: hidden;
  }

  .panel {
    border: 1px solid var(--border);
    overflow-y: auto;
  }

  .cluster-panel { border-right: none; }

  .terminal-area {
    border-top: 1px solid var(--border);
  }
</style>
```

Note the `lastCheckedLevelId` guard: it's a plain (non-`$state`) variable compared by identity, not tracked reactively itself — the same pattern used to fix the hint-reveal bug in `LevelInfo.svelte`. Without it, the `$effect` would re-run and re-filter `pendingConcepts` on every `$gameState` mutation (e.g. every command the player types), not just when the level actually changes.

- [ ] **Step 3: Verify manually**

```bash
pnpm tauri dev
```

Start a fresh save (or delete the save file if one exists from testing) and play `basics-01`. Expected: a modal appears for "Contenedor" and "Namespace" before the level is interactive; clicking "Siguiente →" then "Entendido" dismisses it and the level becomes playable. Proceed to `basics-03`: a "Pod" modal appears. Re-play `basics-01` (e.g. via the menu): no modal appears the second time (concepts already in `seenConcepts`). Type a few kubectl commands in a level with no pending concepts: confirm no modal flickers in.

- [ ] **Step 4: Commit**

```bash
git add src/components/ConceptModal.svelte src/screens/Game.svelte
git commit -m "feat: show one-time concept explainer modals at each curriculum introduction point"
```

---

### Task 4: First-Run Onboarding Screen

**Files:**
- Create: `src/screens/Onboarding.svelte`
- Modify: `src/lib/stores/game.ts:11` (the `GameScreen` type)
- Modify: `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `setScreen` from `src/lib/stores/game.ts` (existing); `setHasSeenOnboarding`, `loadFromFile`, `playerSave` from Task 1 (`src/lib/stores/player.ts`).
- Produces: `<Onboarding />` component; `GameScreen` gains `'onboarding'` as a valid value.

No automated tests for this task (Svelte component — see Global Constraints). Verify manually in Step 4.

- [ ] **Step 1: Add 'onboarding' to the GameScreen type**

In `src/lib/stores/game.ts`, change line 11:

```typescript
export type GameScreen = 'menu' | 'game' | 'sandbox' | 'achievements' | 'settings' | 'onboarding'
```

- [ ] **Step 2: Create the Onboarding screen**

Create `src/screens/Onboarding.svelte`:

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es un contenedor?',
      body: 'Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.',
    },
    {
      title: '¿Qué es Kubernetes?',
      body: 'Kubernetes es un sistema que corre muchos contenedores en muchas máquinas y los mantiene sanos: si uno se cae, lo reinicia; si una máquina muere, lo mueve a otra. No corre contenedores directamente, sino que los administra a través de objetos como Pods y Deployments — este juego te los va a ir presentando de a uno. En la terminal de abajo vas a escribir comandos que empiezan con "kubectl", apretar Enter, y ver el resultado.',
    },
  ]

  let index = $state(0)

  function next() {
    if (index < SCREENS.length - 1) {
      index += 1
    } else {
      setHasSeenOnboarding(true)
      setScreen('menu')
    }
  }
</script>

<div class="onboarding">
  <div class="card">
    <h2>{SCREENS[index].title}</h2>
    <p>{SCREENS[index].body}</p>
    <button onclick={next}>
      {index < SCREENS.length - 1 ? 'Siguiente →' : 'Empezar →'}
    </button>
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
    max-width: 480px;
    padding: 32px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    text-align: center;
  }

  h2 {
    color: var(--blue);
    margin: 0 0 16px;
  }

  p {
    color: var(--text);
    line-height: 1.6;
    margin: 0 0 24px;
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

- [ ] **Step 3: Route it and trigger it on first run**

Replace the full contents of `src/routes/+page.svelte`:

```svelte
<script lang="ts">
  import { gameState, setScreen } from '../lib/stores/game'
  import { loadFromFile, playerSave } from '../lib/stores/player'
  import { get } from 'svelte/store'
  import Menu from '../screens/Menu.svelte'
  import Game from '../screens/Game.svelte'
  import Sandbox from '../screens/Sandbox.svelte'
  import Achievements from '../components/Achievements.svelte'
  import Onboarding from '../screens/Onboarding.svelte'
  import { onMount } from 'svelte'

  onMount(async () => {
    await loadFromFile()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })
</script>

{#if $gameState.screen === 'menu'}
  <Menu />
{:else if $gameState.screen === 'game'}
  <Game />
{:else if $gameState.screen === 'sandbox'}
  <Sandbox />
{:else if $gameState.screen === 'achievements'}
  <Achievements />
{:else if $gameState.screen === 'onboarding'}
  <Onboarding />
{:else}
  <Menu />
{/if}
```

- [ ] **Step 4: Run typecheck and verify manually**

```bash
pnpm check
pnpm tauri dev
```

Delete any existing save file (`~/.local/share/com.dataoilers.oh-my-kube/oh-my-kube-save.json` on Linux, or clear `localStorage` via devtools if the fs plugin fell back) and relaunch. Expected: the onboarding screen appears first, with "¿Qué es un contenedor?"; clicking "Siguiente →" shows "¿Qué es Kubernetes?"; clicking "Empezar →" lands on the menu. Relaunch again: onboarding is skipped, menu shows directly.

- [ ] **Step 5: Commit**

```bash
git add src/lib/stores/game.ts src/screens/Onboarding.svelte src/routes/+page.svelte
git commit -m "feat: add first-run onboarding screen explaining containers and Kubernetes"
```

---

### Task 5: Settings Screen, Learning Mode UI

**Files:**
- Create: `src/screens/Settings.svelte`
- Modify: `src/routes/+page.svelte`
- Modify: `src/screens/Menu.svelte`
- Modify: `src/components/LevelInfo.svelte`

**Interfaces:**
- Consumes: `playerSave`, `setLearningMode` from Task 1; `setScreen` from `src/lib/stores/game.ts` (existing).
- Produces: `<Settings />` screen, reachable from the menu and routed in `+page.svelte`; learning-mode-aware rendering in `Menu.svelte` and `LevelInfo.svelte`.

No automated tests for this task (Svelte components — see Global Constraints). Verify manually in Step 5.

- [ ] **Step 1: Create the Settings screen**

Create `src/screens/Settings.svelte`:

```svelte
<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { playerSave, setLearningMode } from '../lib/stores/player'

  function onToggleLearningMode(e: Event) {
    setLearningMode((e.target as HTMLInputElement).checked)
  }
</script>

<div class="settings">
  <h1>Settings</h1>

  <label class="row">
    <input
      type="checkbox"
      checked={$playerSave.settings.learningMode}
      onchange={onToggleLearningMode}
    />
    <span>Modo Aprendizaje (oculta tiempo, cantidad de comandos y puntaje)</span>
  </label>

  <button class="onboarding-btn" onclick={() => setScreen('onboarding')}>
    ¿Cómo funciona esto?
  </button>

  <button class="back-btn" onclick={() => setScreen('menu')}>
    ← Volver
  </button>
</div>

<style>
  .settings {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    padding: 48px 24px;
    height: 100vh;
  }

  h1 {
    font-size: 32px;
    color: var(--text);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--text);
    font-size: 14px;
    max-width: 400px;
  }

  .onboarding-btn,
  .back-btn {
    padding: 10px 20px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-surface);
    color: var(--text);
    font-size: 14px;
    cursor: pointer;
  }

  .onboarding-btn:hover,
  .back-btn:hover {
    background: var(--bg-overlay);
  }
</style>
```

- [ ] **Step 2: Route it in +page.svelte**

In `src/routes/+page.svelte`, add the import and a new branch:

```typescript
import Settings from '../screens/Settings.svelte'
```

```svelte
{:else if $gameState.screen === 'settings'}
  <Settings />
{:else if $gameState.screen === 'onboarding'}
```

(Insert the new `settings` branch immediately before the existing `onboarding` branch added in Task 4 — order among `{:else if}` branches doesn't matter functionally, but keep screens grouped in the same order as the `GameScreen` type for readability.)

- [ ] **Step 3: Add a Settings button to the menu, make stars learning-mode-aware**

In `src/screens/Menu.svelte`, add the Settings button next to the existing Sandbox/Achievements buttons:

```svelte
<div class="actions">
  <button class="sandbox-btn" onclick={() => setScreen('sandbox')}>
    🔧 Sandbox
  </button>
  <button class="achievements-btn" onclick={() => setScreen('achievements')}>
    🏆 Achievements
  </button>
  <button class="settings-btn" onclick={() => setScreen('settings')}>
    ⚙ Settings
  </button>
</div>
```

Add a matching style rule (reuses the existing `.actions button` styles already applied by class selector, no new CSS needed since `.settings-btn` just needs to exist as a class for potential future targeting — but since the existing `.actions button` selector already covers all buttons inside `.actions` by element, no additional style block is required).

Replace the stars span to be learning-mode-aware:

```svelte
{#if $playerSave.settings.learningMode}
  {#if progress?.completed}<span class="done-check">✓</span>{/if}
{:else}
  <span class="stars">
    {'★'.repeat(progress?.stars ?? 0)}{'☆'.repeat(3 - (progress?.stars ?? 0))}
  </span>
{/if}
```

Add the `.done-check` style next to the existing `.stars` rule:

```css
  .done-check { color: var(--green); font-size: 14px; }
```

- [ ] **Step 4: Make LevelInfo's stats row and completion banner learning-mode-aware**

In `src/components/LevelInfo.svelte`, wrap the `.stats` block (the timer + command counter row):

```svelte
    {#if !$playerSave.settings.learningMode}
      <div class="stats">
        <span class="stat">⏱ {formatTime(elapsed)}</span>
        <span class="stat">
          Cmds: {$gameState.commandCount}{$gameState.currentLevel.maxCommands ? '/' + $gameState.currentLevel.maxCommands : ''}
        </span>
      </div>
    {/if}
```

Add the import for `playerSave` at the top of the script block:

```typescript
  import { playerSave } from '../lib/stores/player'
```

Change the `{#if result}` block so learning mode shows a plain completion message instead of stars/score, while still calling `completeLevel()` unchanged (scoring still computes and saves — only the display branches):

```svelte
    {#if result}
      {#if $playerSave.settings.learningMode}
        <div class="complete-banner">✓ Nivel completo</div>
      {:else}
        <div class="result">
          <div class="stars-big">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</div>
          <div class="score">Score: {result.score}</div>
        </div>
      {/if}
      <div class="result-actions">
        <button onclick={nextLevel}>Next Level →</button>
        <button onclick={() => setScreen('menu')}>Menu</button>
      </div>
    {/if}
```

(Moved `.result-actions` outside the `{:else}` so "Next Level" / "Menu" are available in both modes — only the stars/score display is conditional. The existing `{#if $isLevelComplete}` complete-banner block right above stays as-is; it's a separate, always-shown "objectives all met" indicator that fires before `result` is set. With learning mode on, players will briefly see that banner and then the `result` block's own "✓ Nivel completo" — acceptable, not a regression, and out of scope to further deduplicate here.)

- [ ] **Step 5: Run typecheck and verify manually**

```bash
pnpm check
pnpm tauri dev
```

From the menu, click "⚙ Settings": confirm the checkbox reflects the current (default: checked) learning mode state. Uncheck it, go back to the menu, start any level, and complete it: confirm the timer/command counter now show, and completion shows stars + numeric score. Return to Settings, re-check the box, replay a level: confirm the timer/counter are hidden again and completion shows only "✓ Nivel completo". Click "¿Cómo funciona esto?": confirm the onboarding screen re-opens and "Empezar →" returns to the menu without breaking `hasSeenOnboarding` (relaunch the app afterward — should still skip straight to the menu, not re-show onboarding automatically).

- [ ] **Step 6: Commit**

```bash
git add src/screens/Settings.svelte src/routes/+page.svelte src/screens/Menu.svelte src/components/LevelInfo.svelte
git commit -m "feat: add Settings screen with learning mode toggle, hide competitive UI when enabled"
```

---

**Plan complete and saved.** This covers all three pieces from the design spec: Learning Mode, first-run onboarding, and in-context concept modals — fully additive, no changes to the engine, scoring, achievements, or any of the 30 level files.

**Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints
