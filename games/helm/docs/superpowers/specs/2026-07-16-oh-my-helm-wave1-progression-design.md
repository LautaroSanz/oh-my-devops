---
tags: [spec, oh-my-helm, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-helm — Wave 1: Progresión y enganche

> [!info] Contexto
> Primera de 4 oleadas transversales ("hacer de cada juego un producto robusto") que se aplican una por vez a los 10 nodos del ecosistema: (1) progresión/enganche, (2) dashboard visual, (3) editor de configuración en vivo, (4) profundidad de dominio. Este spec cubre **solo la oleada 1** para `oh-my-helm`. La implementación de referencia concreta es `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/*`, `src/screens/Onboarding.svelte`), que ya tiene estas piezas construidas porque nació como el primer juego, más maduro, del ecosistema — no es un "Wave 1" ya documentado en otro repo, es simplemente el juego que ya incluía esta profundidad desde su MVP original.

## Resumen

`oh-my-helm` hoy (post-MVP, ver `2026-07-16-oh-my-helm-mvp-design.md`) tiene 4 niveles "basics", ningún logro, ningún guardado de progreso, ningún tutorial, y los niveles no tienen concepto de bloqueo/desbloqueo. Esta oleada agrega, sin tocar el motor de comandos Helm (`install/upgrade/rollback/uninstall/list/history`, sin cambios) ni agregar mecánicas nuevas de dominio:

1. **Logros** (`src/lib/gamification/achievements.ts`): 4 stats de uso de verbos (`installsRun`/`upgradesRun`/`rollbacksRun`/`uninstallsRun`) + 6 logros (los 4 verbos "primera vez", más "completar todo" y "3 estrellas en todo").
2. **Guardado de progreso** (`src/lib/stores/player.ts`): store `playerSave` persistido en `localStorage` (sin Tauri — estos juegos no lo usan), con progreso por nivel, estadísticas, logros vistos y flag de onboarding.
3. **Puntaje en estrellas** (`src/lib/game/scoring.ts`): 1-3 estrellas según pistas usadas y comandos ejecutados vs. `maxCommands` del nivel — sin componente de tiempo real (ver Decisión 4).
4. **4 niveles "challenges"** nuevos, más difíciles que los "basics": rollback profundo (a una revisión de 2+ pasos atrás), baja-y-alta (desinstalar y reinstalar el mismo release), doble frente (dos releases gestionados a la vez) y un simulacro de ciclo de vida completo.
5. **Desbloqueo por categoría**: los 4 niveles "challenges" están bloqueados (con candado 🔒 en `LevelSelect.svelte`) hasta completar los 4 "basics". No hay grafo de desbloqueo nivel-a-nivel (ver Decisión 3).
6. **Onboarding**: overlay de 3 pantallas mostrado una sola vez (`hasSeenOnboarding`), explicando qué es Helm, qué es un release/revisión, y cómo jugar.
7. **Guard de validación runtime para el contenido de niveles** (`src/lib/game/levelValidation.ts`): reemplaza el cast ciego `as unknown as Level` (hallazgo transversal documentado en el `Roadmap.md` del hub, heredado del template original de `oh-my-helm` en los 6 juegos de la Fase 6) por una función hecha a mano que valida campos requeridos y valores de enum, y **falla fuerte** (throw con el id del nivel y el campo inválido) en vez de miscastear en silencio.

## Decisiones tomadas

1. **Alcance estrictamente de oleada 1.** No se toca el motor (`engine/`), no se agrega dashboard visual de estado de releases, no se agrega editor de `values` en vivo, no se agregan verbos ni tipos de `ObjectiveCheck` nuevos. Los 4 niveles "challenges" se construyen combinando el vocabulario de objetivos ya existente (`releaseStatus`, `releaseRevision`, `commandRan`) en escenarios más largos/compuestos, nunca con nueva expresividad de motor.

2. **`PlayerStats`/logros tal como los definió el usuario, con un único cierre de simetría añadido.** El encargo lista 4 stats (`installsRun`, `upgradesRun`, `rollbacksRun`, `uninstallsRun`) y 5 ideas de logro ("first install", "first upgrade", "first rollback", "completar todo", "3 estrellas en todo"). Eso deja `uninstallsRun` sin logro emparejado — una asimetría respecto al propio patrón de `oh-my-kube`, donde **cada** stat tiene su logro `first-x`. Se agrega un sexto logro, `first-uninstall`, simétrico a los otros tres verbos, para no dejar una estadística rastreada sin ninguna recompensa visible. No se agregan más logros que estos 6 — no se "rediseña" la categoría, solo se cierra el hueco que dejaba huérfano un stat ya decidido.

3. **Desbloqueo por categoría, no por grafo `unlocks: string[]` como en `oh-my-kube`.** `oh-my-kube` desbloquea nivel a nivel vía un array `unlocks` por nivel. La consigna concreta para esta oleada es más simple: "challenges bloqueados hasta completar todos los basics". Copiar el grafo de `unlocks` de `oh-my-kube` sería sobre-ingeniería para un ecosistema de solo 2 categorías (YAGNI — ver `common/coding-style.md`). En su lugar, `Level` gana un campo `category: 'basics' | 'challenges'` y `getUnlockedLevels()` aplica una regla de dos niveles: todo `basics` siempre desbloqueado; todo `challenges` desbloqueado solo si **todos** los `basics` tienen `progress.completed === true`. Si en una oleada futura aparece una tercera categoría, se puede migrar a un grafo — no antes.

4. **Sin componente de tiempo en el puntaje (a diferencia de `oh-my-kube`).** `oh-my-kube` computa `timeSeconds` con `Date.now() - startTime` y lo usa como multiplicador de score. Los 9 juegos no-kube son "fully synchronous/deterministic (no timers, no `Math.random`)" — restricción arquitectónica vigente documentada en el plan del MVP original y reafirmada en el encargo de esta oleada. Agregar un cronómetro de pared real introduciría el primer uso de reloj real en `oh-my-helm`. Por eso `calculateScore(level, hintsUsed, commandCount)` no recibe ni usa tiempo: las 3 estrellas dependen solo de `hintsUsed === 0` y `commandCount <= level.maxCommands`, ambos ya deterministas y derivados del store existente. Tampoco se copia el bonus de `difficulty` de `oh-my-kube` — `Level` en `oh-my-helm` no tiene (ni necesita) un campo `difficulty` para esta oleada.

5. **`LevelProgress` sin `bestTime`.** Consecuencia directa de la Decisión 4: si no hay tiempo en el cálculo de score, no hay `bestTime` que registrar. `LevelProgress` queda en `{ completed, stars, bestCommands?, hintsUsed }`.

6. **`PlayerSave` sin bloque `settings` (tema/locale/`learningMode`/vista de cluster).** Esas son palancas de configuración en vivo — territorio de la oleada 3 (editor de configuración), no de esta. `PlayerSave` para `oh-my-helm` queda en `{ levels, achievements, totalScore, stats, hasSeenOnboarding }`. El campo `achievements: string[]` se mantiene por paridad de forma con `oh-my-kube` aunque, igual que en `oh-my-kube`, **no se escribe nunca** — los logros ganados se recalculan en cada render desde `levels`+`stats` vía `checkAchievements()` (derivado, no estado redundante — ver `web/patterns.md`: "Derive values instead of storing redundant computed state"). Se documenta explícitamente para que no parezca un descuido si alguien audita el store más adelante.

7. **Guardado directo a `localStorage`, sin la danza Tauri-then-fallback de `oh-my-kube`.** Ninguno de los 9 juegos no-kube usa Tauri. `saveToFile()`/`loadFromFile()` son funciones **síncronas** (no `async`) que leen/escriben `localStorage` directamente bajo la clave `oh-my-helm-save`. Se mantiene `mergeWithDefaults()` para tolerar saves de una versión anterior a esta oleada (campos faltantes se completan con los defaults), mismo patrón defensivo que el test de migración legado de `oh-my-kube`.

8. **`category` es un campo requerido del `Level`, no opcional.** Alternativa descartada: hacerlo opcional para no tener que tocar los fixtures de tests existentes que construyen `Level` a mano. Se descarta porque un campo opcional del que depende la regla de desbloqueo invita a un bug silencioso (nivel sin `category` nunca se desbloquea o se desbloquea siempre, según el fallback elegido). Se prefiere requerido + actualizar los ~3 fixtures de test existentes que faltan (`levelManager.test.ts`, `stores/game.test.ts`) — costo bajo, seguridad de tipos alta.

9. **El guard de validación runtime vive en el borde de carga de JSON (`src/levels/index.ts`), no dentro de `registerLevel()`.** `registerLevel(level: Level)` sigue tipado a `Level` y se usa así en los tests unitarios de `levelManager.test.ts`, donde los niveles ya son objetos TypeScript válidos construidos a mano — validarlos ahí sería validar dos veces datos que el compilador ya garantiza. El hallazgo real (`as unknown as Level` sin chequeo) vive exclusivamente en el punto donde JSON sin tipar entra al sistema: `registerAllLevels()` en `src/levels/index.ts`. Ahí es donde se llama `assertValidLevel(raw)` antes de `registerLevel(raw)`, cumpliendo literalmente "valida... cuando los niveles se registran" sin duplicar validación en datos ya seguros.

10. **Los 4 niveles "challenges" se diseñan solo con el vocabulario de `ObjectiveCheck` ya existente — con una limitación de fidelidad documentada, no oculta.** `releaseRevision` verifica el **número** de revisión resultante, no el chart/valores de la revisión — no existe un check `releaseChart` (agregarlo sería profundidad de dominio, fuera de alcance de esta oleada). Consecuencia práctica en `challenges-01` ("rollback profundo"): con 3 revisiones previas en el historial, el checker solo puede confirmar que el release terminó en la revisión N esperada, no cuál revisión histórica puntual se usó como target del rollback — un jugador que haga `helm rollback api 2` en vez de `helm rollback api 1` también pasaría el objetivo automatizado, aunque el hint y la descripción piden explícitamente la revisión 1. Se documenta como limitación aceptada del vocabulario actual, no como bug.

11. **Se agrega una superficie mínima para ver los logros, más allá de lo listado literalmente en el encargo.** `achievements.ts` sin ningún lugar donde el jugador vea qué ganó no cumple el objetivo de "enganche" de esta oleada. Se agrega un panel `<details>` colapsable dentro de `LevelSelect.svelte` (mismo patrón visual que el `<details>` de pistas que ya existe en `Game.svelte`) — **no** una pantalla nueva, **no** un dashboard de logros con su propio enrutamiento. Se mantiene deliberadamente chico para no invadir el territorio de la oleada 2 (dashboard visual).

## Arquitectura

### `src/lib/game/objectives.ts` (extendido)

```ts
export type LevelCategory = 'basics' | 'challenges'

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

`ObjectiveCheck`/`Objective` no cambian.

### `src/lib/game/levelValidation.ts` (nuevo)

Guard hecho a mano, sin dependencias nuevas. Firma central:

```ts
export function assertValidLevel(data: unknown): asserts data is Level
```

Valida (y lanza `LevelValidationError` con el id del nivel + el campo inválido si falla): `id`/`title` no vacíos, `description` string, `category` ∈ `{basics, challenges}`, `initialState.releases`/`initialState.availableCharts` objetos, `objectives` array no vacío con `description` string y `check.type` ∈ `{releaseStatus, releaseRevision, commandRan}` (y sub-campos válidos según el tipo: `status` ∈ `{deployed, uninstalled}`, `revision` numérico, `verb` ∈ los 6 verbos), `hints` array de strings, `maxCommands` numérico positivo si está presente.

Se invoca en `src/levels/index.ts`, reemplazando el cast:

```ts
export function registerAllLevels(): void {
  for (const raw of RAW_LEVELS) {
    assertValidLevel(raw)
    registerLevel(raw)
  }
}
```

### `src/lib/gamification/achievements.ts` (nuevo)

```ts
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
```

6 logros: `first-install`, `first-upgrade`, `first-rollback`, `first-uninstall` (Decisión 2), `helm-master` (completar todos los niveles), `perfectionist` (3 estrellas en todos). `checkAchievements(progress, stats, totalLevels = 8)` y `getAllAchievements()`, mismo shape que `oh-my-kube`.

### `src/lib/game/scoring.ts` (nuevo)

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { stars: number }
```

1 estrella base; 2 si `hintsUsed === 0`; 3 si además `level.maxCommands !== undefined && commandCount <= level.maxCommands`. Sin tiempo, sin `score` numérico de bonus por dificultad (Decisión 4). El puntaje total del jugador (`totalScore`) se deriva en `player.ts` como `Σ stars * 100` por nivel, igual que en `oh-my-kube`.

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
export function recordCommandRun(verb: HelmVerb): void   // incrementa la stat del verbo (no-op en list/history)
export function setHasSeenOnboarding(seen: boolean): void
export function saveToFile(): void   // localStorage.setItem, síncrono
export function loadFromFile(): void  // localStorage.getItem + mergeWithDefaults, síncrono
```

`updateLevelProgress` fusiona con el progreso existente tomando el máximo de `stars`, el mínimo de `bestCommands`/`hintsUsed`, y `completed` por OR — mismo criterio de "quedate con el mejor intento" que `oh-my-kube`.

### `src/lib/game/levelManager.ts` (extendido)

Nueva función de desbloqueo (Decisión 3):

```ts
export function getUnlockedLevels(progress: Record<string, LevelProgress>): string[] {
  const allLevels = getAllLevels()
  const basics = allLevels.filter((l) => l.category === 'basics')
  const allBasicsComplete = basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
  return allLevels.filter((l) => l.category === 'basics' || allBasicsComplete).map((l) => l.id)
}
```

### `src/lib/stores/game.ts` (extendido)

`GameState` gana `commandCount`, `hintsUsed`, `hintsRevealed`, `completed`. `executeCommand` incrementa `commandCount` en cada intento parseado (éxito o error, igual que `oh-my-kube`) y llama `recordCommandRun(cmd.verb)` en comandos exitosos. Nuevas funciones `revealHint()` y `completeLevel(): { stars: number } | null` (llama `calculateScore`, `updateLevelProgress`, `saveToFile`). `GameScreen` gana el valor `'onboarding'`.

### Los 4 niveles "challenges"

| id | Tema | Verbos ejercitados | Objetivos |
|---|---|---|---|
| `challenges-01` | Rollback profundo — 3 revisiones previas, hay que volver a la revisión 1 (no a la 2) | `rollback` | `commandRan(rollback)` + `releaseRevision` en el número resultante esperado |
| `challenges-02` | Baja y alta — desinstalar un release y reinstalarlo de cero | `uninstall`, `install` | `commandRan(uninstall)` + `releaseStatus(deployed)` + `releaseRevision(1)` |
| `challenges-03` | Doble frente — dos releases simultáneos, cada uno necesita una acción distinta | `upgrade`, `uninstall` | `releaseRevision` en un release + `releaseStatus(uninstalled)` en el otro |
| `challenges-04` | Simulacro completo — instalar, actualizar, rollback y verificar con `history` en un solo nivel | `install`, `upgrade`, `rollback`, `history` | 4× `commandRan` + `releaseRevision` final |

Ninguno introduce un `ObjectiveCheck` nuevo ni un verbo nuevo (Decisión 1).

### Onboarding

`src/screens/Onboarding.svelte`: overlay de 3 pantallas (qué es Helm, qué es un release/revisión, cómo jugar con la grammar de 4 verbos), mismo patrón visual que `oh-my-kube` (tarjeta centrada, dots de progreso, botón "Siguiente →" / "¡Empezar! →"). Se muestra una sola vez controlado por `playerSave.hasSeenOnboarding`, chequeado en `onMount` de `+layout.svelte` tras `loadFromFile()`.

### UI: `LevelSelect.svelte` y `Game.svelte`

`LevelSelect.svelte`: candado 🔒 + `disabled` en las tarjetas de nivel `challenges` mientras `getUnlockedLevels()` no las incluya, más el panel `<details>` de logros (Decisión 11). `Game.svelte`: pistas reveladas una por una con botón (no timers automáticos, a diferencia de `oh-my-kube` — ver Decisión 4), banner de estrellas al completar el nivel vía `completeLevel()`, contador de comandos usados vs. `maxCommands`.

### Testing

Vitest en todos los módulos nuevos (`achievements.test.ts`, `scoring.test.ts`, `player.test.ts`, `levelValidation.test.ts`), extensión de los tests existentes que dependen de tipos que cambiaron (`levelManager.test.ts`, `stores/game.test.ts`, `levels/index.test.ts` con los 4 niveles nuevos y el conteo actualizado a 8). Sin test dedicado para `LevelSelect.svelte`/`Game.svelte`/`Onboarding.svelte` (pantallas hoja, mismo criterio que el MVP).

## Fuera de alcance

- Dashboard visual de estado de releases (oleada 2).
- Editor de `values` en vivo, gestión de `repo add`, renderizado de templates (oleada 4 / ya fuera de alcance del MVP).
- Cronómetro real / puntaje con componente de tiempo (Decisión 4).
- Ajustes de configuración en vivo (tema, locale, modo aprendizaje) — oleada 3.
- Grafo de desbloqueo nivel-a-nivel tipo `unlocks: string[]` (Decisión 3).
- Nuevos tipos de `ObjectiveCheck` o verbos del motor Helm.
- Actualizar `gameUrl`/`gameStatus` del nodo `helm` en el hub `oh-my-devops`, o el `Roadmap.md` del hub en general — se actualiza el `README.md` propio de `oh-my-helm` únicamente.

## Siguiente paso

Invocar `writing-plans` para generar el plan de implementación TDD tarea-por-tarea (`docs/superpowers/plans/2026-07-16-oh-my-helm-wave1-progression-plan.md`), cubriendo en orden: tipos + guard de validación → logros → scoring → store de jugador → desbloqueo → 4 niveles challenges → wiring en `stores/game.ts` → UI (`LevelSelect.svelte`, `Game.svelte`, `Onboarding.svelte`) → verificación final (`pnpm test`/`check`/`build`) + actualización de `README.md`.
