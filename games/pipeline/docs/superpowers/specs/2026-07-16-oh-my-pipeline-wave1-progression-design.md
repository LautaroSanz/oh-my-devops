---
tags: [spec, oh-my-pipeline, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-pipeline]]"
---

# oh-my-pipeline — Wave 1: Progresión y enganche

> [!info] Contexto
> Primera de 4 waves transversales que se aplican, una por vez, a los 10 juegos del ecosistema `oh-my-devops` (progresión/enganche → dashboard visual → editor de configuración en vivo → profundidad de dominio). Esta spec cubre **solo** la wave 1 para `oh-my-pipeline`. La implementación de referencia ya construida y funcionando es `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/*`, `src/screens/Onboarding.svelte`) — esta spec adapta ese mismo patrón al motor real de `oh-my-pipeline`, sin rediseñar categorías de logros/stats ya decididas de antemano.

## Resumen

`oh-my-pipeline` (MVP ya implementado y commiteado, ver `docs/superpowers/specs/2026-07-16-oh-my-pipeline-mvp-design.md`) tiene hoy 4 niveles `basics`, cero persistencia, cero logros y cero onboarding — cada nivel es siempre seleccionable y nada sobrevive a un refresh. Esta wave agrega la capa de progresión/enganche completa manteniendo el motor síncrono/determinístico intacto: 4 stats de jugador (`pipelinesTriggered`, `approvalsGranted`, `retriesUsed`, `cancelsUsed`), 5 logros, scoring con estrellas (1-3), guardado en `localStorage` (sin Tauri — estos 9 juegos no lo usan), 4 niveles nuevos `challenges` más difíciles, una regla de desbloqueo simple (`challenges` bloqueados hasta completar los 4 `basics`) y un onboarding de una sola vez. De paso, se resuelve el hallazgo transversal de la última ronda de revisión: el cast `as unknown as Level` en `src/levels/index.ts` se reemplaza por una guarda de validación en runtime escrita a mano.

## Decisiones tomadas

1. **PlayerStats** (dadas, no se rediseñan): `pipelinesTriggered`, `approvalsGranted`, `retriesUsed`, `cancelsUsed` — contadores de por vida, incrementados en `executeCommand` cada vez que el verbo correspondiente corre sin error (mismo criterio que `incrementApplyUsed` en `oh-my-kube`).
2. **5 logros** (dados, no se agregan categorías nuevas): primer pipeline verde, primera aprobación, primer fallo-a-éxito (retry), todos los niveles completados, 3 estrellas en todos los niveles. `cancelsUsed` se trackea igual (por simetría con el resto de los stats y para uso futuro) pero **no** tiene logro dedicado en esta wave — el brief no lo pide y agregar uno sería inventar una categoría no decidida.
3. **"Primer pipeline verde" se resuelve contra `progress`, no contra el stat `pipelinesTriggered`.** Un `trigger` puede terminar en `failed` o `waiting-approval` sin ser un error (ver `handleTrigger` en `simulator.ts` — no marca `error` en esos casos), así que `pipelinesTriggered >= 1` NO implica que el pipeline haya llegado a verde. El logro compara contra una lista fija de niveles cuyo objetivo final es `pipelineSucceeded` (mismo patrón que el logro `debugger` de `oh-my-kube`, que filtra por prefijo de id en vez de por stat).
4. **Scoring simplificado respecto a `oh-my-kube`:** estrellas 1-3 según `hintsUsed` + `commandCount` vs `level.maxCommands`, **sin** bonus por tiempo ni por dificultad — `oh-my-pipeline` no tiene `timeLimit` ni `difficulty` en su `Level`, y no hay pedido de agregarlos en esta wave (eso sería profundidad de dominio, wave 4).
5. **El motor hace que `cancel` sea terminal.** `handleCancel` marca *todo* stage no-terminal como `cancelled` de una sola vez, y `advance()` corta la ejecución apenas encuentra un stage `cancelled` (`if (s.status === 'cancelled') break`), y `handleTrigger` considera "ya terminado" a un pipeline donde todo stage es `success` o `cancelled`. Un pipeline cancelado **no se puede volver a disparar con éxito** — no es un bug a arreglar (rediseñar el motor es 100% out-of-scope de una wave de progresión), es una restricción real del dominio a diseñar alrededor. El nivel temático "cancelar y reintentar" del brief se adapta entonces a **"disparar → toparse con un gate riesgoso → cancelar en vez de continuar"** (`challenges-03`), en lugar de un cancelar-y-reanudar literal que el simulador no soporta.
6. **`isLevelUnlocked`/`areAllBasicsComplete` reciben la lista de niveles como parámetro** (no leen `getAllLevels()` internamente) — las mantiene puras y testeables sin pisar el registro global compartido entre tests (el mismo `LEVEL_REGISTRY` module-level ya usado por `checkAllObjectives`/`registerLevel` no se resetea entre tests, así que cualquier función que dependa implícitamente de "todo lo registrado hasta ahora" es frágil de testear en aislamiento).
7. **`Level` gana dos campos:** `category: 'basics' | 'challenges'` (requerido — impulsa la regla de desbloqueo) y `maxCommands?: number` (opcional — impulsa el scoring). Los 4 JSON de `basics-*` existentes se retro-completan con ambos campos; no cambia ningún otro campo ni el shape de `initialState`/`objectives`.
8. **Sin Tauri:** `saveProgress()`/`loadProgress()` van directo a `localStorage`, sin el intento-Tauri-catch-fallback de `oh-my-kube/src/lib/stores/player.ts`. Nombres de función distintos a propósito (`saveProgress`/`loadProgress` en vez de `saveToFile`/`loadFromFile`) para no prometer un archivo que no existe en estos 9 juegos.
9. **La guarda de validación de niveles es una función escrita a mano** (`collectLevelErrors`/`assertValidLevel` en un archivo nuevo `src/lib/game/levelValidation.ts`), sin dependencia nueva (nada de Zod/Ajv/etc. — no está en el stack de ninguno de los 10 juegos y agregarla sería una dependencia nueva no pedida). Se conecta en el único punto de entrada real: `registerLevel`, que pasa a aceptar `unknown` en vez de `Level` y tira una excepción con el id del nivel (si se puede inferir) y el listado de campos inválidos apenas se registra un nivel malformado — nunca un cast silencioso.
10. **4 niveles `challenges` nuevos**, ordenados de más simple a capstone:
    - `challenges-01` — *Fallos en cadena*: `test` y `deploy` fallan la primera vez cada uno (`willFailOnce`), en cascada — hay que investigar y reintentar dos veces.
    - `challenges-02` — *Doble aprobación*: dos stages con `requiresApproval` en la misma corrida — `approve` resuelve un gate por vez.
    - `challenges-03` — *Frenar a tiempo*: variante de "cancelar" que exige disparar primero (a diferencia de `basics-04`, que ya arranca a mitad de camino); los logs de `deploy` advierten que no conviene aprobar, la jugada correcta es `cancel`.
    - `challenges-04` — *El release completo*: capstone que encadena fallo → retry → aprobación → fallo → retry, combinando los tres mecanismos anteriores en un solo pipeline de 4 stages.
11. **Sin nueva pantalla dedicada de logros.** Se muestran en un `<details>` colapsable dentro de `LevelSelect.svelte` (mismo patrón que el bloque de pistas de `Game.svelte`), no en una screen/ruta nueva — evita expandir el enrutamiento (`GameScreen` solo suma `'onboarding'`) y mantiene el alcance dentro de "progresión/enganche" sin pisar la wave 2 (dashboard visual).

## Arquitectura

### `src/lib/game/objectives.ts` — extensión de tipos

```ts
export type LevelCategory = 'basics' | 'challenges'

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

`ObjectiveCheck`/`Objective` no cambian. `LevelProgress` no tiene `bestTime` (a diferencia de `oh-my-kube`) porque no hay bonus de tiempo en el scoring de esta wave.

### `src/lib/game/levelValidation.ts` — guarda de runtime (nuevo)

Reemplaza el cast `as unknown as Level`. Expone:
- `collectLevelErrors(data: unknown): string[]` — recorre `id`/`title`/`description`/`category`/`hints`/`maxCommands`/`initialState.stages[]`/`objectives[]` y devuelve una lista de errores legibles (vacía si todo es válido).
- `isValidLevel(data): data is Level` — type guard basado en `collectLevelErrors(data).length === 0`.
- `assertValidLevel(data, sourceLabel): Level` — si hay errores, arma un mensaje con el id del nivel (si se puede inferir) + el `sourceLabel` (ej. `"basics-02.json"`) + cada campo inválido, lo manda a `console.error` y lanza (`throw`). Si no hay errores, devuelve `data` ya angostado a `Level`.

### `src/lib/game/levelManager.ts` — extensión

- `registerLevel(level: unknown, sourceLabel = 'level'): void` — antes aceptaba `Level` directamente; ahora valida con `assertValidLevel` antes de guardar. Cualquier llamada con un nivel malformado revienta ahí, con el id y los campos culpables en el mensaje.
- `areAllBasicsComplete(levels: Level[], progress: Record<string, LevelProgress>): boolean` — `true` solo si existe al menos un nivel `category === 'basics'` en `levels` y todos están `completed`.
- `isLevelUnlocked(level: Level, levels: Level[], progress: Record<string, LevelProgress>): boolean` — `true` para cualquier nivel que no sea `'challenges'`; para `'challenges'`, delega en `areAllBasicsComplete`.

### `src/lib/gamification/achievements.ts` (nuevo)

```ts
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
```

5 logros registrados en un array `ACHIEVEMENTS`, expuestos vía `checkAchievements(progress, stats, totalLevels = 8): string[]` y `getAllAchievements(): Achievement[]` (mismo shape que `oh-my-kube`):

| id | Título (ES) | Chequeo |
|---|---|---|
| `first-green-pipeline` | Primer pipeline verde | algún nivel de una lista fija de ids "que terminan en success" está `completed` |
| `first-approval` | Primera aprobación | `stats.approvalsGranted >= 1` |
| `first-retry-to-success` | De fallo a éxito | `stats.retriesUsed >= 1` |
| `pipeline-master` | Maestro del pipeline | todos los niveles registrados están `completed` |
| `perfectionist` | Todo en verde | todos los niveles registrados tienen `stars === 3` |

### `src/lib/game/scoring.ts` (nuevo)

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number }
```

1 estrella base; 2 si `hintsUsed === 0`; 3 si además `commandCount <= level.maxCommands`. El puntaje aplica un multiplicador (`×1.5` sin pistas, `×1.3` adicional si entra en `maxCommands`) sobre una base fija de 100 — sin bonus de dificultad ni de tiempo (`oh-my-pipeline` no tiene esos campos en `Level`).

### `src/lib/stores/player.ts` (nuevo)

```ts
export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}
```

`playerSave` (writable), `updateLevelProgress(levelId, progress)` (merge inmutable, mismo criterio que `oh-my-kube` pero sin `bestTime`), un incrementador por stat (`incrementPipelinesTriggered`, `incrementApprovalsGranted`, `incrementRetriesUsed`, `incrementCancelsUsed`), `setHasSeenOnboarding(seen)`, y **`saveProgress()`/`loadProgress()` síncronos, directo a `localStorage`** bajo la key `oh-my-pipeline-save` — sin intento de Tauri ni `async`/`await`, porque ninguno de estos 9 juegos usa Tauri.

### `src/lib/stores/game.ts` — extensión

`GameState` suma `commandCount`, `hintsUsed`, `hintsRevealed`; `GameScreen` suma `'onboarding'`. `executeCommand` incrementa el stat correspondiente al verbo (`trigger`/`approve`/`retry`/`cancel`) cuando el comando corre sin error, vía una tabla `verb → incrementador`. Nuevas funciones `revealHint()` (revela la próxima pista y suma a `hintsUsed`/`hintsRevealed`) y `completeLevel()` (calcula el score con `calculateScore`, llama `updateLevelProgress` + `saveProgress`, devuelve `{ score, stars }` — solo si `$gameState.completed` es `true`).

### Niveles nuevos y retrofit

Los 4 `basics-*.json` existentes ganan `"category": "basics"` y un `"maxCommands"` ajustado a la longitud de su solución de referencia (2/4/3/2 respectivamente). Los 4 `challenges-*.json` nuevos (ver Decisión 10) usan `"category": "challenges"`. Las 8 soluciones se verifican contra el simulador real (no solo se infieren a mano) antes de darlas por buenas — ver el detalle completo de estados por comando en el plan de implementación.

`src/levels/index.ts` deja de castear: pasa el JSON crudo de cada nivel más un `sourceLabel` (nombre de archivo) directo a `registerLevel`, que valida antes de guardar.

### `src/screens/LevelSelect.svelte` — extensión

Por nivel: punto de color por categoría, estrellas si `progress?.completed`, ícono 🔒 + `disabled` si `!isLevelUnlocked(...)`. Debajo del listado, un `<details>` con el resumen de logros (`🏆 X/5`) y la lista completa (ganado vs. bloqueado), igual que el bloque de pistas ya existente en `Game.svelte` — sin pantalla ni ruta nueva.

### `src/screens/Onboarding.svelte` (nuevo)

3 pantallas en español (¿qué es CI/CD? / ¿qué es un pipeline? / cómo se juega — con tips de los 6 verbos), mismo shape que `oh-my-kube/src/screens/Onboarding.svelte`. Se muestra una sola vez: `+layout.svelte` llama `loadProgress()` en `onMount` y, si `!hasSeenOnboarding`, hace `setScreen('onboarding')`. Al terminar, `Onboarding.svelte` llama `setHasSeenOnboarding(true)` y vuelve a `'select'`.

### `src/screens/Game.svelte` — extensión

El bloque único `<details>` de pistas se reemplaza por revelado incremental (`revealHint()` + botón "💡 Pista (N/total)"), y un `$effect` dispara `completeLevel()` una sola vez cuando `$isLevelComplete` pasa a `true`, mostrando estrellas + puntaje en vez del simple "¡Nivel completo!" de texto plano.

### Testing

Todo lo nuevo lleva TDD: `levelValidation.test.ts` (casos válidos + cada campo malformado por separado), `levelManager.test.ts` extendido (throw en `registerLevel` con nivel malformado, `isLevelUnlocked`/`areAllBasicsComplete` con fixtures locales, sin depender del registro global), `achievements.test.ts`, `scoring.test.ts`, `player.test.ts`, `game.test.ts` extendido (stats, hints, `completeLevel`), y `levels/index.test.ts` extendido a 8 niveles con sus 8 soluciones verificadas contra el simulador real. Sin tests dedicados para los componentes `.svelte` (mismo criterio ya establecido en el MVP: UI hoja, se verifica con `svelte-check`).

## Fuera de alcance

- **Dashboard visual mejorado** (wave 2): esta wave no toca `StagePanel.svelte` más allá de que ya existe; no se agregan gráficos, animaciones ni métricas en vivo.
- **Editor de configuración en vivo / autoría de pipelines en YAML** (wave 3): sigue fuera, como ya estaba en el MVP.
- **Profundidad de dominio nueva** (wave 4): no se agregan verbos, tipos de stage, ni conceptos de CI/CD nuevos más allá de los 4 niveles `challenges` ya decididos.
- **Tauri, guardado en archivo real, settings screen, sandbox mode.**
- **Bonus de tiempo/dificultad en el scoring** — no hay `timeLimit` ni `difficulty` en `Level`, y agregarlos no está pedido.
- **Logro dedicado para `cancelsUsed`** — se trackea el stat por simetría pero no hay logro en esta wave (ver Decisión 2).
- **Reanudar un pipeline cancelado** — el motor no lo soporta y no se rediseña (ver Decisión 5).
- **Notificaciones/toasts de "logro desbloqueado"** — los logros se muestran en la lista de `LevelSelect`, no hay popup en el momento en que se cumplen.

## Siguiente paso

Invocar `writing-plans` (o convertir directamente, como acá) esta spec en `docs/superpowers/plans/2026-07-16-oh-my-pipeline-wave1-progression-plan.md`, con tareas TDD completas (test → correr → falla → implementar → correr → pasa → commit) para cada pieza: tipos, guarda de validación, `levelManager` (registro + desbloqueo), `achievements.ts`, `scoring.ts`, `player.ts`, extensión de `game.ts`, retrofit de los 4 niveles `basics` + 4 niveles `challenges` nuevos, y el cableado de UI (`LevelSelect.svelte`, `Onboarding.svelte`, `Game.svelte`), cerrando con `pnpm test`/`pnpm check`/`pnpm build` y una actualización del `README.md`.
