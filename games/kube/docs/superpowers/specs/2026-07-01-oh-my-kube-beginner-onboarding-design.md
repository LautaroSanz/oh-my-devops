# oh-my-kube: Beginner Onboarding & Learning Mode

## Context

oh-my-kube (30 levels, Basics→Workloads→Config→Debugging→Challenges) just shipped. Live play-testing surfaced that the game currently assumes the player already knows what a container/Pod/Namespace/Deployment *is* — it only teaches kubectl syntax — and frames progress competitively (3-star scoring, timers, command counters). The goal of this feature: make the game approachable for someone with zero container/Kubernetes background, and make it feel like a learning tool rather than a scored competition, without discarding the scoring/achievement system already built (Tasks 7, 15-19) — that system stays intact underneath, just not surfaced by default.

## Scope

Three additive pieces, all data-driven, none touching the 30 existing level JSON files:

1. **Learning Mode** — a settings toggle that hides competitive UI (timer, command counter, numeric score, star ratings) without changing how scoring/achievements are computed or stored.
2. **First-run onboarding** — 1-2 intro screens (what's a container, what's Kubernetes, how the terminal works) shown once, re-viewable later.
3. **In-context concept modals** — a short plain-language explainer the first time a level introduces a *real* Kubernetes concept (Pod, Namespace, Deployment, Service, ConfigMap, Secret, Ingress), driven by a static lookup table, not the levels' existing freeform `concepts` tags.

## 1. Learning Mode

**Data model** (`src/lib/stores/player.ts`):

```typescript
export interface PlayerSettings {
  theme: 'dark' | 'light'
  fontSize: number
  locale: 'en' | 'es'
  learningMode: boolean   // new, default true
}
```

`defaultSave.settings.learningMode = true`.

**New store function:**

```typescript
export function setLearningMode(enabled: boolean): void {
  playerSave.update(($p) => ({
    ...$p,
    settings: { ...$p.settings, learningMode: enabled },
  }))
  saveToFile()
}
```

**UI changes, gated on `$playerSave.settings.learningMode`:**

- `LevelInfo.svelte`: when `learningMode` is true, hide the `.stats` row (timer + command counter) entirely, and on completion show only `"✓ Nivel completo"` (reusing the existing `.complete-banner`) instead of the star/score `.result` block. Achievements and scoring still compute and save normally in the background (`completeLevel()` in `game.ts` is unchanged) — only the display is conditional.
- `Menu.svelte`: when `learningMode` is true, each level card shows a checkmark (✓) for completed levels instead of the star string; locked/unlocked logic is unchanged.
- No change to `scoring.ts`, `achievements.ts`, `levelManager.ts`, or any Task 16-19 code — this is purely a display-layer toggle.

**New Settings screen** (doesn't exist yet — `GameScreen` already includes `'settings'` in its union but no component or route ever handled it):

- `src/screens/Settings.svelte`: the Learning Mode toggle (`<input type="checkbox">` bound to `setLearningMode`), a "¿Cómo funciona esto?" button that re-opens onboarding (see §2), and a "Volver" button (`setScreen('menu')`). `PlayerSettings.theme`/`fontSize` already exist as unused fields from earlier work — wiring them to UI is a separate concern nobody has asked for; out of scope here.
- `src/routes/+page.svelte`: add `{:else if $gameState.screen === 'settings'} <Settings />` branch.
- `Menu.svelte`: add a "⚙ Settings" button next to the existing Sandbox/Achievements buttons.

## 2. First-Run Onboarding

**Data model:** `PlayerSave.hasSeenOnboarding: boolean`, default `false`, top-level (sibling to `levels`/`achievements`, not inside `settings` — it's a one-time flag, not a preference).

**Flow:**

- `GameScreen` union gains `'onboarding'`.
- `+page.svelte`'s `onMount` (after `loadFromFile()` resolves): if `!get(playerSave).hasSeenOnboarding`, `setScreen('onboarding')`; otherwise the existing default (`'menu'`) stands.
- New component `src/screens/Onboarding.svelte`: 2 static screens (index 0/1) with a "Siguiente →" / "Empezar →" button, `$state` for current index. Content (plain-language, no jargon):
  1. **"¿Qué es un contenedor?"** — a container packages an app with everything it needs to run, isolated from other apps on the same machine. One or two sentences + a simple analogy (a shipping container: same box shape, any cargo inside).
  2. **"¿Qué es Kubernetes?"** — a system that runs many containers across machines and keeps them healthy — restarts them if they crash, moves them if a machine dies. Kubernetes doesn't run containers directly; it manages them via objects like Pods and Deployments, which the game's levels introduce one at a time. Also: brief terminal mechanics — "vas a escribir comandos empezando con `kubectl`, presionar Enter, y ver el resultado abajo."
  On finishing screen 2: sets `hasSeenOnboarding = true` in the store, calls `saveToFile()`, and `setScreen('menu')`.
- Re-viewable via Settings' "¿Cómo funciona esto?" button, which calls `setScreen('onboarding')` directly (does not re-flip `hasSeenOnboarding`, since it's already true — the button just re-runs the same component; finishing it again is a harmless no-op on the flag).

## 3. In-Context Concept Modals

**Glossary content** — new file `src/lib/content/concepts.ts`:

```typescript
export type ConceptId = 'container' | 'pod' | 'namespace' | 'deployment' | 'service' | 'configmap' | 'secret' | 'ingress'

export interface ConceptEntry {
  id: ConceptId
  title: string
  explanation: string
}

export const CONCEPTS: Record<ConceptId, ConceptEntry> = {
  container: {
    id: 'container',
    title: 'Contenedor',
    explanation: 'Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.',
  },
  namespace: {
    id: 'namespace',
    title: 'Namespace',
    explanation: 'Un Namespace es una forma de dividir un cluster de Kubernetes en "carpetas" separadas. Sirve para organizar recursos de distintos equipos o proyectos sin que se pisen entre sí, aunque estén corriendo en el mismo cluster.',
  },
  pod: {
    id: 'pod',
    title: 'Pod',
    explanation: 'Un Pod es la unidad más chica que corre en Kubernetes: es un contenedor (o un grupo chico de contenedores) que comparten red y almacenamiento. Cuando le pedís a Kubernetes que corra tu app, en el fondo siempre está creando uno o más Pods.',
  },
  deployment: {
    id: 'deployment',
    title: 'Deployment',
    explanation: 'Un Deployment le dice a Kubernetes "quiero N copias de este Pod corriendo todo el tiempo". Si una copia se cae, el Deployment crea otra automáticamente. Es la forma normal de correr una app que necesita estar siempre disponible.',
  },
  service: {
    id: 'service',
    title: 'Service',
    explanation: 'Los Pods van y vienen (se reinician, cambian de dirección interna), así que necesitan una puerta de entrada estable. Un Service es esa puerta: un nombre y dirección fijos que siempre apuntan a las copias de tu app que estén corriendo en ese momento.',
  },
  configmap: {
    id: 'configmap',
    title: 'ConfigMap',
    explanation: 'Un ConfigMap guarda configuración (valores, textos, archivos) por fuera del código de tu app, para poder cambiarla sin tener que reconstruir la aplicación. Por ejemplo, guardar en qué modo (producción o pruebas) tiene que arrancar.',
  },
  secret: {
    id: 'secret',
    title: 'Secret',
    explanation: 'Un Secret es como un ConfigMap, pero pensado para datos sensibles: contraseñas, tokens, claves de acceso. Kubernetes los maneja con más cuidado (por ejemplo, nunca los muestra en texto plano al listarlos).',
  },
  ingress: {
    id: 'ingress',
    title: 'Ingress',
    explanation: 'Un Ingress define cómo entra el tráfico de internet a tus Services — qué dominio y qué ruta (por ejemplo "miapp.com/api") va a cuál Service adentro del cluster. Es la puerta de entrada desde afuera hacia todo lo demás.',
  },
}

// Maps each concept to the first level in the curriculum that introduces it.
// Levels not listed here don't trigger any new concept modal.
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

**Data model:** `PlayerSave.seenConcepts: string[]` (array of `ConceptId`), default `[]`.

**Flow, in `src/lib/stores/game.ts`:**

```typescript
export function startLevel(level: Level): void {
  resetCluster(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
    startTime: Date.now(),
  })
}
```

This function is unchanged. The concept-modal check happens one layer up, in `Game.svelte` (the screen component), not inside `startLevel` itself — `startLevel` stays a pure state-setter with no UI side effects, consistent with the rest of the store.

**`Game.svelte` gets a new responsibility:**

- On mount / whenever `$gameState.currentLevel` changes to a new level id, compute `pendingConcepts = Object.values(CONCEPTS).filter(c => FIRST_LEVEL_FOR_CONCEPT[c.id] === level.id && !$playerSave.seenConcepts.includes(c.id))`.
- If `pendingConcepts.length > 0`: render a `ConceptModal.svelte` (new component, small centered overlay, one concept at a time with "Entendido" advancing to the next or dismissing) *over* the game screen — the cluster/terminal underneath is present but the modal blocks interaction (matches the approved "modal antes de arrancar el nivel" behavior). On the last concept's dismissal, call a new store function `markConceptsSeen(ids: string[])` (appends to `PlayerSave.seenConcepts`, dedups, `saveToFile()`).
- If `pendingConcepts.length === 0`: no modal, level starts immediately as today.

## File Summary

| File | Change |
|---|---|
| `src/lib/stores/player.ts` | Add `learningMode` to `PlayerSettings`; add `hasSeenOnboarding`, `seenConcepts` to `PlayerSave`; add `setLearningMode`, `markConceptsSeen` |
| `src/lib/content/concepts.ts` | New — glossary + first-level lookup table |
| `src/components/ConceptModal.svelte` | New — single/sequential concept explainer overlay |
| `src/screens/Onboarding.svelte` | New — 2-screen first-run intro |
| `src/screens/Settings.svelte` | New — theme/font/learning-mode/onboarding-replay |
| `src/screens/Game.svelte` | Modified — trigger concept modal before showing the level |
| `src/screens/Menu.svelte` | Modified — Settings button; learning-mode-aware star display |
| `src/components/LevelInfo.svelte` | Modified — learning-mode-aware stats row and completion banner |
| `src/routes/+page.svelte` | Modified — route `'onboarding'` and `'settings'` screens; first-run redirect |
| `src/lib/stores/game.ts` | Unchanged (`GameScreen` union gains `'onboarding'` in its type definition only) |

No changes to `src/lib/engine/**`, `src/lib/game/**`, `src/lib/gamification/**`, or any of the 30 level JSON files — this feature is purely additive at the UI/persistence layer.

## Testing

- `player.ts`: unit tests for `setLearningMode`, `markConceptsSeen` (dedup behavior), and default-save shape.
- `concepts.ts`: a trivial data-shape test (every `ConceptId` has an entry in both `CONCEPTS` and `FIRST_LEVEL_FOR_CONCEPT`, and every value in `FIRST_LEVEL_FOR_CONCEPT` is a real registered level id — catches typos against the level registry).
- Svelte components (`Onboarding`, `Settings`, `ConceptModal`, and the modified `Game`/`Menu`/`LevelInfo`): no automated tests — the project has none for any `.svelte` file today (`Terminal`, `ClusterView`, `LevelInfo`, `Menu`, `Game`, `Sandbox`, `Achievements` are all untested; only engine/game/gamification logic has Vitest coverage). Verified manually via `pnpm tauri dev`, consistent with the existing project convention.

## Out of Scope (explicit)

- No changes to the scoring formula, achievement conditions, or the star-rating data model — Learning Mode is display-only.
- No per-level rewrite of the `concepts` field or level content — the new glossary is a separate, independent lookup.
- No tooltip/hover glossary (considered, not chosen) and no full multi-step "course" onboarding (considered, not chosen) — both explicitly deferred per the approved design.
