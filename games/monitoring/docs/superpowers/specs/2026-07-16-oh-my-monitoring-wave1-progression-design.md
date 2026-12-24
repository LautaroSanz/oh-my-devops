---
tags: [spec, oh-my-monitoring, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-monitoring — Wave 1: Progresión y enganche

> [!info] Contexto
> Primera de 4 olas transversales ("hacer de cada juego un producto robusto") que se aplican, una por vez, a los 10 juegos del ecosistema oh-my-devops. Orden de las olas: (1) progresión/enganche, (2) dashboard visual, (3) editor de configuración en vivo, (4) profundidad de dominio. Este spec cubre **solo la ola 1** para `oh-my-monitoring` — no toca las otras 3 ola. La referencia concreta de esta ola es la implementación ya existente en `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/`, `src/screens/Onboarding.svelte`), adaptada al motor real de `oh-my-monitoring` (5 verbos `mon`, sin Tauri).

## Resumen

`oh-my-monitoring` hoy (MVP, ver `2026-07-16-oh-my-monitoring-mvp-design.md`) tiene 4 niveles "basics", cero logros, cero guardado, cero tutorial, y los niveles siempre están todos seleccionables. Esta ola agrega: logros (`achievements.ts`), guardado de progreso en `localStorage` (`player.ts`, sin Tauri), puntaje de 1 a 3 estrellas (`scoring.ts`), 4 niveles nuevos "challenges" de triage multi-alerta, una regla de desbloqueo (`challenges` bloqueado hasta completar los 4 `basics`), y un overlay de onboarding de 3 pantallas mostrado una sola vez. De paso, corrige el hallazgo transversal de la última revisión de código: el cast `as unknown as Level` en `src/levels/index.ts` se reemplaza por un type-guard escrito a mano (`validateLevel`) que valida en runtime los campos y valores de enum de cada nivel al registrarlo, y falla ruidosamente (throw + `console.error` con el id del nivel y el campo) ante un nivel mal formado.

## Decisiones tomadas

1. **Alcance exacto de la ola**: progresión y enganche únicamente — logros, guardado, puntaje, niveles challenge, desbloqueo, onboarding, y el fix de validación runtime. No se toca dashboard visual, editor en vivo, ni profundidad de dominio (esas son las olas 2-4, más adelante).
2. **`PlayerStats` y logros exactamente como los propuso el brief de dominio**, ajustados a los 5 verbos reales del motor (`metrics`, `logs`, `alert create`, `alert list`, `ack`):
   - `PlayerStats`: `alertsCreated`, `alertsAcked`, `metricsChecked`.
   - Se agrega un quinto logro, **`metric-watcher`**, para darle uso real a `metricsChecked` — mismo criterio que `oh-my-kube`, donde cada stat de `PlayerStats` tiene al menos un logro que la consume (`namespace-navigator` ↔ `totalNamespacesUsed`, `scale-master` ↔ `maxReplicasScaled`, etc.). Sin este quinto logro, `metricsChecked` sería una stat trackeada pero nunca leída — dead data.
   - 5 logros en total (vs. 10 en `oh-my-kube`): `first-alert`, `first-ack`, `metric-watcher`, `all-levels`, `perfectionist`. Escala apropiadamente a un motor de 5 verbos en vez del CLI mucho más grande de `kubectl`.
3. **`LevelProgress` sin `bestTime`** (a diferencia de `oh-my-kube`, que sí lo tiene). El motor de `oh-my-monitoring` es 100% síncrono/determinístico y el MVP nunca instrumentó un cronómetro de sesión; `scoring.ts` en esta ola tampoco introduce una dimensión de tiempo (ver punto 4). Agregar `bestTime` sin nada que lo alimente sería campo muerto — se omite hasta que una ola futura lo justifique. `LevelProgress` queda: `completed`, `stars`, `bestCommands?`, `hintsUsed`.
4. **`scoring.ts` simplificado a lo que pidió el brief**: estrellas 1-3 según `hintsUsed` y `commandCount` vs. `level.maxCommands` únicamente — sin bonus de tiempo ni de dificultad (`oh-my-kube` sí los tiene, pero no se pidieron acá y el `Level` de `oh-my-monitoring` no tiene campos `difficulty`/`timeLimit`). Fórmula: 1 estrella base; 2 si `hintsUsed === 0`; 3 si además `level.maxCommands` está definido y `commandCount <= maxCommands`. Puntaje = `stars * 100` (mismo multiplicador que usa `updateLevelProgress` de `oh-my-kube` para `totalScore`).
5. **`Level` gana dos campos nuevos**: `category: 'basics' | 'challenges'` (necesario para la regla de desbloqueo y para que los tests distingan niveles) y `maxCommands?: number` (necesario para que `scoring.ts` tenga con qué comparar). Los 4 `basics-0X.json` existentes se migran agregando `"category": "basics"` — no se les agrega `maxCommands` (son niveles de 1 comando, no aportan al puntaje). Los 4 `challenges-0X.json` nuevos llevan `"category": "challenges"` y `maxCommands` con un pequeño margen sobre la solución mínima.
6. **Guardado directo a `localStorage`, sin Tauri** — a diferencia de `oh-my-kube`, ninguno de los 9 juegos restantes tiene Tauri, así que no hay danza try-Tauri-then-localStorage. `saveProgress()`/`loadProgress()` son funciones síncronas que usan `localStorage` directamente. `PlayerSave` se mantiene mínimo para esta ola: `levels`, `achievements`, `totalScore`, `stats`, `hasSeenOnboarding` — sin `settings`/`locale`/`seenConcepts`/`seenTutorials` de `oh-my-kube`, porque esos existen ahí para un sistema de tutorial por nivel y un selector de tema/idioma que esta ola no construye para `oh-my-monitoring` (el juego ya es mono-tema Catppuccin Mocha y mono-idioma español; un tutorial por nivel es alcance de otra ola/juego, no lo pidió el brief).
7. **Cada mutador de `playerSave` llama a `saveProgress()` internamente**, incluyendo `updateLevelProgress`. Es una pequeña mejora deliberada sobre `oh-my-kube`, donde `updateLevelProgress` NO guarda por sí sola y es `game.ts` quien debe acordarse de llamar `saveToFile()` aparte — inconsistente con el resto de los setters de `player.ts`, que sí guardan solos. Acá, guardar es responsabilidad exclusiva de `player.ts`; `game.ts` nunca llama a `saveProgress()` directamente.
8. **Regla de desbloqueo**: los 4 niveles `challenges` están bloqueados (ícono 🔒, botón deshabilitado) hasta que los 4 niveles `basics` tengan `completed: true` en `playerSave.levels`. Se calcula en `LevelSelect.svelte` con un `$derived` sobre `playerSave` — no hay un campo `unlocks` por nivel (a diferencia de `oh-my-kube`, que sí tiene un grafo de desbloqueo nivel-a-nivel); acá alcanza con la partición categórica basics/challenges.
9. **Onboarding**: overlay de 3 pantallas (`src/screens/Onboarding.svelte`), mostrado una única vez controlado por `playerSave.hasSeenOnboarding`, con contenido específico del dominio (qué es una métrica, qué es una alerta y su ciclo `firing`→`ack`, y la gramática del CLI `mon`) — no el tutorial por-nivel más pesado de `oh-my-kube` (`TutorialOverlay`/`seenTutorials`), que no se pidió acá.
10. **Fix transversal de validación runtime**: `src/lib/game/levelValidation.ts` expone `validateLevel(data: unknown): Level`, un type-guard escrito a mano (sin dependencias nuevas) que valida cada campo requerido y cada valor de enum (`category`, `AlertStatus`, `MonVerb`, tipo de `ObjectiveCheck`) recorriendo la forma completa de `initialState`/`objectives`. Ante cualquier campo inválido, hace `console.error` y lanza un `Error` mencionando el id del nivel (o `"(unknown id)"` si ni eso es válido) y el campo exacto que falló — nunca cae silenciosamente al cast viejo. `src/levels/index.ts` pasa cada JSON importado por `validateLevel` en vez de `as unknown as Level`.
11. **4 niveles `challenges` nuevos**: escenarios de triage multi-alerta — varias alertas ya disparadas (algunas reales, algunas señuelo: ya resueltas, mal calibradas, o falsos positivos históricos) donde el jugador debe revisar métricas/logs antes de reconocer únicamente las alertas correctas. El nivel capstone (`challenges-04`) combina las 5 verbos del juego en un solo escenario.
12. **No se actualiza el `Roadmap.md` del hub `oh-my-devops`** en este spec/plan — esta ola aplica de forma transversal a los 10 juegos y se trackea aparte, fuera del alcance de este documento.

## Arquitectura

### `src/lib/gamification/achievements.ts` (nuevo)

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
```

5 logros (`first-alert`, `first-ack`, `metric-watcher`, `all-levels`, `perfectionist`), títulos y descripciones en español. `checkAchievements(progress, stats, totalLevels = 8): string[]` y `getAllAchievements(): Achievement[]`, misma firma que `oh-my-kube`.

### `src/lib/game/objectives.ts` (extendido)

Se agrega `LevelCategory`, `category`/`maxCommands` en `Level`, y `LevelProgress`:

```ts
export type LevelCategory = 'basics' | 'challenges'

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

### `src/lib/game/levelValidation.ts` (nuevo — fix transversal)

`validateLevel(data: unknown): Level` recorre `id`/`title`/`description`/`category`/`initialState` (`metrics`: `Record<string, number>`, `alerts`: `Record<string, AlertRule>` con `status` validado contra `AlertStatus`, `logs`: array de `{service, message}`)/`objectives` (cada `check` validado contra el discriminated union `ObjectiveCheck`, incluyendo el `verb` contra `MonVerb` cuando `type === 'commandRan'`)/`hints`/`maxCommands` opcional. Cualquier violación llama `fail(levelId, field, reason)`, que hace `console.error` y lanza. `src/levels/index.ts` pasa cada JSON crudo (tipado `unknown`, no el literal inferido por `resolveJsonModule`) por `validateLevel` antes de `registerLevel`.

### `src/lib/game/scoring.ts` (nuevo)

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number }
```

1 estrella base; 2 si `hintsUsed === 0`; 3 si además `commandCount <= level.maxCommands` (cuando `maxCommands` está definido — si no, el techo son 2 estrellas, igual que en `oh-my-kube` cuando un nivel no define `maxCommands`). `score = stars * 100`.

### `src/lib/stores/player.ts` (nuevo)

```ts
export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

export const playerSave = writable<PlayerSave>(defaultSave)

export function updateLevelProgress(levelId: string, progress: LevelProgress): void
export function incrementAlertsCreated(): void
export function incrementAlertsAcked(): void
export function incrementMetricsChecked(): void
export function setHasSeenOnboarding(seen: boolean): void
export function saveProgress(): void   // localStorage.setItem, síncrono
export function loadProgress(): void   // localStorage.getItem + merge con defaults, síncrono
```

Cada mutador recalcula `achievements` vía `checkAchievements` (usando `getAllLevels().length` como `totalLevels`, hoy 8) y llama `saveProgress()` — sin excepciones, a diferencia del split de responsabilidad que tiene `oh-my-kube` entre `player.ts` y `game.ts`.

### Niveles `challenges` (4 nuevos, categoría `'challenges'`)

Todos son escenarios de triage: varias alertas ya en `initialState.alerts`, algunas señuelo (`ok`/`acked` ya resueltas o mal calibradas) que el jugador debe aprender a no tocar, mezcladas con las que sí requieren diagnóstico + `ack`.

1. **`challenges-01` — "Guardia de la mañana"**: 3 alertas `firing` (`high_cpu`, `disk_pressure`, un `noisy_check` señuelo). Objetivo: confirmar 2 métricas con `mon metrics` antes de reconocer las 2 alertas reales; `noisy_check` queda sin tocar.
2. **`challenges-02` — "El servicio lento"**: una alerta de latencia `firing`, una ya `acked` (señuelo histórico), y logs de 2 servicios. Objetivo: `mon logs payments` para confirmar causa, `ack` de la alerta real, y crear una alerta nueva (`alert create`) sobre una métrica sin vigilar (`queue_depth`) que ya está alta.
3. **`challenges-03` — "Falsos positivos"**: una alerta `ok` señuelo y una `acked` señuelo, ninguna de las dos con objetivo asociado. Objetivo: crear una alerta nueva con un umbral que realmente la deje `firing`, y reconocerla — refuerza el error-guard de `ack` (no se puede reconocer algo que no está `firing`) en un contexto con ruido.
4. **`challenges-04` — "Guardia nocturna" (capstone)**: 4 métricas, 4 alertas (2 `firing` reales correlacionadas por causa raíz, 1 `ok` mal calibrada, 1 `acked` histórica), logs de 3 servicios. Objetivo: `mon logs checkout` para confirmar causa, y `ack` de las 2 alertas reales de checkout — combina los 5 verbos del juego en un solo escenario.

Cada nivel lleva `maxCommands` con un margen pequeño sobre su solución mínima (verificado en test de integración).

### Onboarding

`src/screens/Onboarding.svelte`, 3 pantallas (`$state` + índice), contenido en español: qué es una métrica, qué es una alerta y el ciclo `firing`→`ack`, y la gramática de `mon`. Se muestra una vez, gateado por `playerSave.hasSeenOnboarding`, arrancado desde `+page.svelte` en `onMount` (`loadProgress()` seguido de chequear el flag) — sin tutorial por-nivel.

### Regla de desbloqueo

`LevelSelect.svelte` particiona `getAllLevels()` por `category`. Un nivel `challenges` está bloqueado si no todos los `basics` tienen `playerSave.levels[id]?.completed === true`. Se muestra con ícono 🔒, texto explicativo, y el botón queda `disabled`.

### Testing

Vitest, mismo patrón que el resto del ecosistema: unit tests de `achievements.ts`, `levelValidation.ts`, `scoring.ts`, `player.ts` (incluyendo round-trip de `localStorage` — requiere agregar `environment: 'jsdom'` a `vitest.config.ts`, que hoy no lo tiene, más el devDependency `jsdom`). Tests de integración en `src/levels/index.test.ts` extendidos a los 8 niveles (antes 4), incluyendo un chequeo de que la solución scripteada de cada `challenges-0X` entra dentro de su `maxCommands`. `game.ts` gana tests para `revealHint`/`completeLevel`/incrementos de stats.

## Fuera de alcance

- Dashboard visual, editor de configuración en vivo, profundidad de dominio adicional — esas son las olas 2, 3 y 4; no se tocan acá.
- Tutorial por-nivel (`TutorialOverlay`/`seenTutorials` de `oh-my-kube`) — el onboarding de esta ola es un overlay único de bienvenida, no un sistema de tutoriales por nivel.
- Configuración de tema/idioma/`learningMode` (`PlayerSettings` de `oh-my-kube`) — `oh-my-monitoring` sigue mono-tema/mono-idioma.
- `bestTime` en `LevelProgress` y cualquier bonus de tiempo en `scoring.ts` — no hay instrumentación de cronómetro de sesión en este MVP y no se agrega en esta ola.
- Grafo de desbloqueo nivel-a-nivel (`unlocks: string[]` de `oh-my-kube`) — alcanza con la partición categórica basics/challenges para esta ola.
- Sandbox mode, logros ocultos/secretos, animaciones de "logro desbloqueado" (toast visual) — la ola 2 (dashboard visual) es el lugar más natural para pulir la presentación; acá el logro solo aparece listado en el panel de `LevelSelect`.
- Actualizar `docs/Roadmap.md` del hub `oh-my-devops` — se trackea aparte, transversal a los 10 juegos.
- Migrar `Terminal.svelte`/`monitoring.ts`/`simulator.ts`/`parser.ts` — el motor de comandos no cambia en esta ola, solo se le agrega alrededor la capa de progresión.

## Siguiente paso

Invocar `writing-plans` para el plan task-by-task de esta ola (`2026-07-16-oh-my-monitoring-wave1-progression-plan.md`): jsdom + setup de tests, extensión de `objectives.ts`, `achievements.ts`, `levelValidation.ts`, `scoring.ts`, `player.ts`, migración de categoría de los `basics` + 4 `challenges` nuevos + `index.ts`/`index.test.ts`, wiring de `game.ts` (hints/commandCount/stats/`completeLevel`), `LevelSelect.svelte` (desbloqueo + panel de logros), `Game.svelte` (revelado de pistas + resultado), `Onboarding.svelte` + ruteo, y verificación final (`pnpm test`/`check`/`build`) + actualización de `README.md`.
