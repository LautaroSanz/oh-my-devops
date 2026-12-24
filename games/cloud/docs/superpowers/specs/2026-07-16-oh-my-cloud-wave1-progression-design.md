---
tags: [spec, oh-my-cloud, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-cloud — Wave 1: Progresión y enganche

> [!info] Contexto
> `oh-my-devops` está corriendo una expansión de 4 waves sobre los 10 juegos del ecosistema para convertir cada uno en un "producto robusto": Wave 1 (progresión/enganche), Wave 2 (dashboard visual), Wave 3 (editor de configuración en vivo), Wave 4 (profundidad de dominio) — una wave a la vez, en todos los juegos, en ese orden. Este documento cubre **solo Wave 1** para `oh-my-cloud` (repo `oh-my-cloud`, sexto nodo del hub, ver `docs/superpowers/specs/2026-07-16-oh-my-cloud-mvp-design.md` para el MVP ya construido y mergeado). La referencia concreta de qué implementar es `oh-my-kube`, que ya tiene esta wave (y las 3 siguientes) construida — este spec adapta esa arquitectura al motor real de `oh-my-cloud`, sin inventar categorías nuevas de logro/stat ni tocar los otros 3 ejes.

## Resumen

Wave 1 agrega a `oh-my-cloud`: un sistema de logros (`achievements.ts`, 6 logros sobre 4 stats de por-vida), progreso de partida persistido en `localStorage` (sin Tauri — este juego, a diferencia de `oh-my-kube`, no lo usa), puntaje con estrellas 1-3 por nivel (`scoring.ts`), 4 niveles nuevos de categoría `challenges` que recombinan los 6 verbos existentes del motor `cloud` sin agregar ninguno nuevo, una regla de desbloqueo simple (categoría `challenges` bloqueada hasta completar los 4 `basics`), un onboarding de 3 pantallas mostrado una sola vez, y una guarda de validación en runtime para el contenido de niveles JSON (hallazgo transversal pendiente desde el MVP, documentado en `docs/Roadmap.md` del hub: `as unknown as Level` sin ninguna validación).

Ningún cambio toca el motor de comandos (`parser.ts`/`simulator.ts`/`cloud.ts`) ni agrega verbos o tipos de `ObjectiveCheck` nuevos — eso es Wave 4 (profundidad de dominio). Tampoco hay dashboard visual nuevo ni editor de configuración en vivo — eso es Wave 2 y Wave 3 respectivamente.

## Decisiones tomadas

1. **Stats y logros ya vienen decididos** (brief de la tarea) — se implementan tal cual, sin rediseñar categorías: `PlayerStats` = `instancesCreated`, `instancesStopped`, `iamGrantsIssued`, `autoscaleConfigured`. Con una sola desviación mínima y justificada: el brief lista 4 stats pero solo 5 ideas de logro (falta un logro para `instancesStopped` — los otros 3 stats sí tienen su "primera vez"). Se agrega un 6º logro (`cost-saver`) para no dejar un stat "huérfano" sin ningún logro que lo consuma, siguiendo el mismo patrón 1 stat → 1 logro-de-primera-vez que usa `oh-my-kube` (`first-pod`/`namespace-navigator`/`scale-master`/`sandbox-explorer`/`yaml-warrior`, cada uno atado a exactamente un stat). No se agrega ninguna categoría de logro fuera de las ya decididas (progreso-por-nivel + primera-vez-por-stat).
2. **Sin Tauri, sin fallback** — los 9 juegos no-`kube` no tienen Tauri. `player.ts` guarda y carga directo contra `localStorage`, de forma completamente síncrona (sin `async`/`await`, sin la danza try/catch-a-Tauri-y-si-falla-localStorage que tiene `oh-my-kube`).
3. **Sin timers, en ningún lado** — la arquitectura de los 9 juegos exige ejecución síncrona y determinística (sin `setInterval`/`setTimeout`, sin `Math.random`). Esto significa que Wave 1 en `oh-my-cloud` **no** replica el cronómetro en vivo de `oh-my-kube` (`startTime: Date.now()` + `setInterval` de 1s en `LevelInfo.svelte`) ni su auto-hint por `setTimeout`. Consecuencia directa: no hay `bestTime` en `LevelProgress`, y `calculateScore` no tiene bonus por tiempo — las estrellas dependen solo de `hintsUsed` y de `commandCount` contra `level.maxCommands`, tal como pide el brief de la tarea. La revelación de pistas es 100% manual (botón "Pedir pista"), sin auto-revelado por inactividad.
4. **Regla de desbloqueo simple, no un grafo por nivel** — a diferencia de `oh-my-kube` (que tiene un campo `unlocks: string[]` por nivel formando una cadena de dependencias), acá alcanza con una regla de dos niveles: los 4 `basics` siempre están desbloqueados; los 4 `challenges` se desbloquean todos juntos recién cuando los 4 `basics` están `completed`. No se agrega un campo `unlocks` a `Level` — se agrega `category: 'basics' | 'challenges'` y la regla vive en dos funciones puras de `levelManager.ts` (`areBasicsComplete`, `isLevelUnlocked`).
5. **Los 4 niveles `challenges` nuevos reusan los 6 verbos existentes** — no se toca el motor. Dos temas vienen dados por el brief (instancias múltiples gestionadas juntas; combo IAM + autoescalado); los otros dos se completan en el mismo espíritu narrativo que ya usa el MVP (situaciones de operación real: limpieza de cuenta, día de lanzamiento) y de paso le dan a `storage create` su primer nivel jugable — el MVP lo dejó sin nivel dedicado a propósito, y acá se cierra ese hueco sin agregar ningún `ObjectiveCheck` nuevo (se verifica con el `commandRan` que ya existía, apuntando a `verb: 'storage-create'`).
6. **Sin pantalla dedicada de logros** — el brief de tareas solo pide tocar `LevelSelect.svelte` (desbloqueo) y agregar un overlay de onboarding; no pide una pantalla `Achievements` nueva como la de `oh-my-kube`. Los logros se muestran como una tira compacta arriba de `LevelSelect.svelte` (contador + badges con tooltip), sin agregar un nuevo valor a `GameScreen` ni una ruta nueva. Una pantalla dedicada con más detalle queda para cuando el dashboard visual (Wave 2) le dé un lugar natural.
7. **Guarda de validación de niveles, sin dependencia nueva** — se agrega `src/lib/game/levelValidation.ts`, una función escrita a mano (`collectLevelErrors`), sin ninguna librería de esquemas. `assertValidLevel()` tira una excepción con el `id` del nivel y el campo específico que falló apenas se llama `registerAllLevels()` (en la práctica, apenas se importa `src/levels/index.ts`, porque la validación corre en el `map()` de nivel de módulo). Esto reemplaza los 8 `as unknown as Level` (4 existentes + 4 nuevos) de `src/levels/index.ts`.
8. **Entorno de test gana `jsdom`** — `player.ts` necesita `localStorage`, que no existe en el entorno `node` por default de Vitest. Se agrega `environment: 'jsdom'` a `vitest.config.ts` y la dependencia de desarrollo `jsdom` (misma versión que usa `oh-my-kube`: `^29.1.1`). Es la única dependencia nueva de toda la wave.
9. **Los mensajes de error del validador van en inglés** — siguiendo la convención ya establecida en `simulator.ts` (los mensajes de error de los comandos del CLI simulado, ej. `Error: instance "x" already exists.`, están en inglés porque imitan un CLI real). El validador de niveles es diagnóstico para desarrolladores, no contenido de nivel — mismo criterio. Todo lo que el jugador lee (títulos, descripciones, pistas, logros, onboarding) va en español.

## Arquitectura

### Tipos nuevos/extendidos en `src/lib/game/objectives.ts`

```ts
export type LevelCategory = 'basics' | 'challenges'

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: CloudState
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

No hay `bestTime` (ver decisión 3) ni `unlocks` (ver decisión 4). `ObjectiveCheck` no cambia — los 4 niveles `challenges` se resuelven con los 4 tipos que ya existían.

### `src/lib/game/scoring.ts`

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number }
```

Estrellas 1-3: arranca en 1; si `hintsUsed === 0` sube a 2 (multiplicador ×1.5); si además `level.maxCommands !== undefined && commandCount <= level.maxCommands`, sube a 3 (multiplicador adicional ×1.3, se aplica aunque `hintsUsed > 0` — igual que en `oh-my-kube`, el multiplicador de eficiencia de comandos es independiente del de "sin pistas"). Puntaje = `Math.round(100 * multiplicador)`. Sin bonus de tiempo ni de dificultad (no existen `timeLimit` ni `difficulty` en este motor).

### `src/lib/gamification/achievements.ts`

```ts
export interface PlayerStats {
  instancesCreated: number
  instancesStopped: number
  iamGrantsIssued: number
  autoscaleConfigured: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}
```

6 logros (título/descripción en español):

| id | título | condición |
|---|---|---|
| `first-instance` | Primera instancia | `instancesCreated >= 1` |
| `cost-saver` | Modo ahorro | `instancesStopped >= 1` |
| `first-iam-grant` | Acceso otorgado | `iamGrantsIssued >= 1` |
| `first-autoscale` | Elasticidad activada | `autoscaleConfigured >= 1` |
| `cloud-architect` | Arquitecto de la nube | niveles `completed` ≥ `totalLevels` |
| `perfectionist` | Perfeccionista | niveles con `stars === 3` ≥ `totalLevels` |

`checkAchievements(progress, stats, totalLevels = 8)` devuelve los ids ganados; `getAllAchievements()` expone la lista completa (para poder mostrar también los no ganados, atenuados, en la tira de `LevelSelect.svelte`).

### `src/lib/stores/player.ts`

```ts
export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}
```

Store `playerSave` (Svelte `writable`) + funciones: `updateLevelProgress` (mergea por nivel — `completed` con OR, `stars`/`bestCommands` quedándose con el mejor, `hintsUsed` con el mínimo — mismo merge que `oh-my-kube`), `recordInstanceCreated`/`recordInstanceStopped`/`recordIamGrantIssued`/`recordAutoscaleConfigured` (incrementan stats de por-vida, se llaman desde `executeCommand` en `game.ts` cada vez que el verbo correspondiente corre sin error, sin importar si el nivel ya se había completado antes — igual que `incrementApplyUsed` en `oh-my-kube`), `setAchievements(ids)` (se recalcula completo con `checkAchievements` en cada `completeLevel()`, a diferencia de `oh-my-kube` donde ese campo del save queda muerto/sin usar — acá si se persiste), `setHasSeenOnboarding`, y `saveToStorage`/`loadFromStorage`, ambas funciones síncronas contra `localStorage` bajo la clave `oh-my-cloud-save` (sin Tauri, ver decisión 2). `loadFromStorage` mergea contra los defaults campo por campo para tolerar saves de una versión anterior sin romper.

### Los 4 niveles `challenges` nuevos

Todos en `src/levels/challenges-0{1..4}.json`, `category: "challenges"`, reusan únicamente los 6 verbos y los 4 `ObjectiveCheck` existentes:

1. **`challenges-01` — "Migración de flota"** (instancias múltiples gestionadas juntas, tema dado por el brief): apagar una instancia vieja (`api-legacy`) y levantar dos instancias nuevas en zonas distintas (`api` en `us-east1`, `api-replica` en `us-west1`). 3 objetivos, los 3 son `instanceStatus`.
2. **`challenges-02` — "Acceso y elasticidad"** (combo IAM + autoescalado, tema dado por el brief): otorgar un rol y configurar autoescalado en el mismo nivel. 2 objetivos: `iamGrantExists` + `autoscaleConfig`.
3. **`challenges-03` — "Backups y limpieza"** (tema nuevo — le da a `storage create` su primer nivel jugable, cerrando el hueco que el MVP dejó a propósito): crear un bucket de backups, otorgar acceso de lectura al servicio de backup, y apagar una instancia de staging abandonada. 3 objetivos: `commandRan` (verbo `storage-create`, único caso de los 4 niveles que no usa `instanceStatus`/`iamGrantExists`/`autoscaleConfig` para su objetivo principal) + `iamGrantExists` + `instanceStatus`.
4. **`challenges-04` — "Día de lanzamiento"** (tema nuevo, capstone que combina los tres ejes anteriores): levantar dos instancias en regiones distintas, otorgar acceso de administrador al equipo de operaciones, y configurar autoescalado para el pico de tráfico esperado. 4 objetivos: 2× `instanceStatus` + `iamGrantExists` + `autoscaleConfig`.

Cada uno trae `maxCommands` igual a la cantidad de comandos de su solución de referencia (3, 2, 3 y 4 respectivamente), para que 3 estrellas sea alcanzable resolviéndolo de forma directa.

### Regla de desbloqueo (`src/lib/game/levelManager.ts`)

```ts
export function areBasicsComplete(progress: Record<string, LevelProgress>, levels: Level[]): boolean
export function isLevelUnlocked(level: Level, levels: Level[], progress: Record<string, LevelProgress>): boolean
```

`isLevelUnlocked` devuelve `true` de inmediato si `level.category === 'basics'`; para `challenges`, delega en `areBasicsComplete` (los 4 `basics` deben estar `completed` en `progress`). `LevelSelect.svelte` la usa para deshabilitar el botón y mostrar un ícono de candado (🔒) en cada nivel `challenges` hasta que se cumpla la condición — sin pantalla ni estado nuevo, es una función pura consultada en el render.

### Onboarding (`src/screens/Onboarding.svelte`)

3 pantallas, mismo patrón visual que `oh-my-kube` (ícono + título + cuerpo + puntos de progreso + botón "Siguiente"/"¡Empezar!"), contenido específico de `cloud`:

1. **"¿Qué es la nube?"** — alquilar cómputo y almacenamiento bajo demanda en vez de tener servidores propios.
2. **"Conceptos clave"** — instancia de cómputo, IAM (quién puede hacer qué) y autoescalado (agregar/quitar capacidad según demanda), tomados del contenido curado del nodo `cloud` en el hub.
3. **"¿Cómo se juega?"** — todos los comandos arrancan con `cloud`, se resuelven objetivos en la terminal, hay pistas sin penalización. Sin tips de auto-hint (no existe esa mecánica acá, ver decisión 3).

`hasSeenOnboarding` se carga en `onMount` de `src/routes/+page.svelte` (vía `loadFromStorage()`) y, si es `false`, cambia la pantalla a `'onboarding'` (nuevo valor de `GameScreen`, junto a `'select'` y `'game'`).

### Testing

Vitest para cada módulo nuevo (`scoring.test.ts`, `achievements.test.ts`, `player.test.ts`, `levelValidation.test.ts`, más las extensiones de `levelManager.test.ts`/`index.test.ts`/`game.test.ts`), siguiendo el mismo patrón AAA y de integración por nivel (resolver los hints de cada `challenges-0X` y verificar que se cumplen sus objetivos) que ya usa el MVP.

## Fuera de alcance

- Dashboard visual, editor de configuración en vivo, y cualquier verbo/`ObjectiveCheck` nuevo — Waves 2, 3 y 4 respectivamente, no se tocan acá.
- Cronómetro en vivo, `bestTime`, bonus de tiempo en el puntaje, auto-revelado de pistas por inactividad — no hay timers en esta arquitectura (ver decisión 3).
- Cadena de desbloqueo nivel-por-nivel (campo `unlocks`) — la regla de Wave 1 es de categoría completa (ver decisión 4).
- Pantalla dedicada `Achievements` con detalle por logro — la tira compacta en `LevelSelect.svelte` alcanza para esta wave (ver decisión 6).
- Tauri — sigue sin existir en este repo; `player.ts` es 100% `localStorage`.
- Tocar `parser.ts`/`simulator.ts`/`cloud.ts` — ningún verbo ni campo de estado nuevo.
- Actualizar `gameUrl`/`gameStatus` del nodo `cloud`, o el hallazgo transversal de `as unknown as Level` en los otros 5 repos hermanos que comparten el mismo hallazgo (`oh-my-helm`, `oh-my-networking`, `oh-my-git`, `oh-my-linux`, `oh-my-monitoring`) — cada uno recibe su propia Wave 1 por separado.
- Migración de saves entre versiones más allá del merge-con-defaults de campo faltante — no hay versión de esquema de save todavía.

## Siguiente paso

Invocar `writing-plans` (ya resuelto en este mismo documento de diseño → ver `docs/superpowers/plans/2026-07-16-oh-my-cloud-wave1-progression-plan.md`), 13 tareas: tipos + guarda de validación + wiring de la guarda + scoring + achievements + player store + wiring del store en `game.ts` + regla de desbloqueo + 4 niveles `challenges` + `LevelSelect.svelte` + `Game.svelte` + `Onboarding.svelte` + verificación final y README.
