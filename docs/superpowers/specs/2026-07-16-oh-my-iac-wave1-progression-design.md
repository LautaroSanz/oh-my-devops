---
tags: [spec, oh-my-iac, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-iac]]"
---

# oh-my-iac — Wave 1: Progresión y Enganche

> [!info] Contexto
> Primera de 4 olas de un plan transversal ("hacer de cada juego un producto robusto") que se aplica, una ola a la vez, a los 10 juegos del ecosistema `oh-my-devops`: **Ola 1 — progresión y enganche** (esta), Ola 2 — dashboard visual, Ola 3 — editor de configuración en vivo, Ola 4 — profundidad de dominio. Este documento cubre únicamente la Ola 1 para `oh-my-iac`; no toca las otras 3 dimensiones.
>
> La referencia concreta ya construida y funcionando es `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/screens/Onboarding.svelte`, `src/levels/challenges/*`). Este spec adapta ese diseño al motor real de `oh-my-iac`, definido en `docs/superpowers/specs/2026-07-16-oh-my-iac-mvp-design.md` y ya implementado (`src/lib/engine/*`, `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`, 4 niveles `basics-0{1..4}`).

## Resumen

Se agregan a `oh-my-iac`: un sistema de logros (5 logros, 4 stats de jugador), guardado de progreso en `localStorage` (sin Tauri — este juego no lo usa), puntaje por estrellas (1-3) basado en pistas usadas y comandos ejecutados, 4 niveles nuevos de categoría `challenges` (más difíciles que los 4 `basics` existentes), una regla de desbloqueo por categoría (los `challenges` quedan bloqueados hasta completar los 4 `basics`), y un overlay de onboarding de 4 pantallas mostrado una sola vez. También se corrige el hallazgo transversal de la última revisión: el cast `as unknown as Level` en `src/levels/index.ts` se reemplaza por una guarda de validación en runtime escrita a mano (sin dependencias nuevas) que falla ruidosamente ante un nivel mal formado.

## Decisiones tomadas

1. **Módulos nuevos, mismo layout que `oh-my-kube`:** `src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`. Se agregan además `src/lib/game/levelValidation.ts` (guarda de runtime) y `src/lib/game/progression.ts` (regla de desbloqueo) — dos módulos que `oh-my-kube` no tiene en forma equivalente porque su regla de desbloqueo es un grafo por nivel (`unlocks: string[]`), no una compuerta por categoría.
2. **Stats de jugador (ya decididos, se implementan tal cual):** `resourcesApplied`, `driftsFixed`, `importsUsed`, `destroysUsed`. Se calculan por diffing preciso de estado antes/después de cada comando (no parseando el string de `CommandResult.output`), en `executeCommand`.
3. **5 logros (ya decididos, se implementan tal cual, sin agregar categorías nuevas):** primera aplicación, primer drift corregido, primera importación, todos los niveles completos, 3 estrellas en todos los niveles. `destroysUsed` queda trackeado como stat pero **no** tiene logro propio en esta lista — es una decisión explícita del brief ("no rediseñar las categorías"), no un olvido; queda disponible para una ola futura o para lógica de puntaje.
4. **`LevelProgress` sin `bestTime`:** a diferencia de `oh-my-kube`, no se agrega un campo `bestTime`. El motor de `oh-my-iac` es 100% síncrono y determinístico (sin timers, sin `Math.random` — restricción ya fijada en el spec del MVP), así que no hay ninguna fuente real de tiempo transcurrido que llenar ahí; agregar el campo sería especulativo. `LevelProgress` queda: `completed`, `stars`, `bestCommands`, `hintsUsed`.
5. **`Level` gana un solo campo nuevo: `maxCommands?: number`.** No se agregan `difficulty` ni `timeLimit` (que sí tiene `oh-my-kube`) — el scoring de esta ola no usa bonus por dificultad ni por tiempo, solo pistas usadas vs. comandos vs. `maxCommands`, tal como pide el brief.
6. **La categoría de nivel se infiere del prefijo del `id`** (`basics-*` / `challenges-*`), no se agrega un campo `category` al tipo `Level`. Ya existe esta convención de nombrado en los 4 niveles actuales y en los archivos JSON (`basics-01.json`, etc.); inferirla evita tocar el schema de esos 4 niveles más de lo necesario y evita una segunda fuente de verdad que se pueda desincronizar del nombre de archivo/id.
7. **Los 4 niveles `basics` existentes se retocan mínimamente:** se les agrega `maxCommands` (2, 2, 1, 1 — la longitud de su solución canónica ya escrita en `src/levels/index.test.ts`). Es necesario: sin esto, el logro "3 estrellas en todos los niveles" sería *imposible* de conseguir en los `basics`, porque nunca podrían llegar a 3 estrellas.
8. **Las pistas pasan de mostrarse todas juntas (`<details>` siempre expandible) a revelarse de a una,** con un botón "Ver pista" que incrementa un contador. Es la pieza de infraestructura mínima necesaria para que `hintsUsed` (y por lo tanto el puntaje) tenga algún significado — sin este cambio, `hintsUsed` sería siempre 0 y las 3 estrellas serían triviales en todos los niveles.
9. **Un solo contador de pistas, no dos.** `oh-my-kube` mantiene `hintsUsed` y `hintsRevealed` como dos campos que siempre se incrementan juntos (redundantes en la práctica). Acá se usa un único campo `hintsRevealed` que cumple ambos roles — simplificación deliberada, no un recorte de alcance.
10. **Guardado: solo `localStorage`, sin Tauri.** `oh-my-iac` (como los otros 8 juegos no-`kube`) no tiene integración con Tauri. Las funciones se llaman `savePlayerSave`/`loadPlayerSave` (no `saveToFile`/`loadFromFile` como en `oh-my-kube`) porque no hay ningún archivo real involucrado — nombrarlas "ToFile" sería engañoso. Son síncronas (no hace falta el `async`/dynamic-import que usa `oh-my-kube` para probar Tauri primero).
11. **`achievements: string[]` se persiste de verdad**, a diferencia de `oh-my-kube` donde ese campo de `PlayerSave` existe en el tipo pero ningún código le escribe nunca (la pantalla de logros de `oh-my-kube` recalcula todo en vivo con `checkAchievements` y nunca toca `playerSave.achievements`, dejándolo muerto). Acá, `completeLevel()` recalcula y persiste el array en cada nivel completado — cierra ese gap en vez de reproducirlo.
12. **No hay pantalla de galería de logros dedicada en esta ola.** En su lugar, `LevelSelect.svelte` (que de todos modos hay que tocar para el desbloqueo) suma una insignia compacta "🏆 ganados/total" en el header. Da feedback visible de enganche sin ampliar el alcance de tareas más allá de lo pedido.
13. **La guarda de validación (`assertValidLevel`) reemplaza el cast inseguro** en `src/levels/index.ts`. Valida campos requeridos y valores de enum (status de recurso, verbo, tipo de check de objetivo) a mano, sin dependencias nuevas, y **falla ruidosamente**: hace `console.error` con el id del nivel y el/los campo(s) inválido(s), y además lanza una excepción (no sigue silenciosamente con un cast falso).
14. **Regla de desbloqueo: compuerta por categoría, no grafo por nivel.** Los niveles `challenges-*` están bloqueados hasta que **todos** los `basics-*` tengan `completed: true`. Se implementa como una función pura y testeada (`isLevelUnlocked`), no como un campo `unlocks: string[]` por nivel (ese modelo tiene sentido en `oh-my-kube`, que desbloquea nivel-a-nivel; acá la regla real es más simple — una sola compuerta de categoría).
15. **Onboarding: overlay de 4 pantallas**, mismo patrón de interacción que `Onboarding.svelte` de `oh-my-kube` (pantalla a pantalla, puntos de progreso, botón "Siguiente"/"¡Empezar!"), mostrado una sola vez vía `hasSeenOnboarding`. Contenido: qué es IaC declarativo, plan/apply/state, drift, cómo se juega.
16. **4 niveles `challenges` nuevos**, dos temas por brief: 2 niveles de "plan multi-recurso con estados planned/drifted/unmanaged mezclados en un mismo nivel", y 2 niveles de "destroy con ordenamiento tipo dependencia". El ordenamiento tipo dependencia se resuelve **con la regla que el motor ya tiene** (no se puede hacer `destroy` de un recurso `unmanaged`, hay que `import`arlo primero) — no se agrega ningún modelado de dependencias nuevo al motor; es coherente con que esta ola es de progresión/enganche, no de profundidad de dominio (Ola 4).

## Arquitectura

### `src/lib/game/objectives.ts` (modificado)

```ts
export interface Level {
  id: string
  title: string
  description: string
  initialState: IacState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number        // nuevo — habilita la 3ra estrella en scoring.ts
}

export interface LevelProgress {   // nuevo
  completed: boolean
  stars: number
  bestCommands?: number
  hintsUsed: number
}
```

### `src/lib/game/levelValidation.ts` (nuevo)

Guarda de runtime escrita a mano, sin dependencias nuevas. Valida: `id`/`title` (string no vacío), `description` (string), `initialState.resources` (cada entrada con `type`/`name`/`attributes`/`desiredAttributes` como `Record<string,string>` y `status` dentro del enum `ResourceStatus`, más que la clave del mapa coincida con `type.name`), `objectives` (cada `check` con el `type` dentro del enum y los campos que ese variant requiere — `resourceStatus` necesita `name`+`status` válido, `resourceNotExists` necesita `name`, `commandRan` necesita `verb` válido), `hints` (array de strings), `maxCommands` (número positivo si está presente).

```ts
export function validateLevel(data: unknown): string[]        // lista de errores, vacía si es válido
export function isValidLevel(data: unknown): data is Level     // type predicate
export function assertValidLevel(data: unknown, sourceLabel?: string): Level
// — console.error + throw con el id del nivel y los campos inválidos si validateLevel() no está vacío
```

`src/levels/index.ts` reemplaza `basics01 as unknown as Level` por `assertValidLevel(basics01, 'basics-01')` para cada nivel registrado.

### `src/lib/game/scoring.ts` (nuevo)

Sin bonus de tiempo ni de dificultad (el motor no tiene timers y `Level` no tiene `difficulty`):

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number }
// 1 estrella: completar. 2 estrellas: hintsUsed === 0.
// 3 estrellas: hintsUsed === 0 && commandCount <= level.maxCommands (si maxCommands existe).
// score = stars * 100
```

### `src/lib/gamification/achievements.ts` (nuevo)

```ts
export interface PlayerStats {
  resourcesApplied: number
  driftsFixed: number
  importsUsed: number
  destroysUsed: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}
```

5 logros: `first-apply` (Primera aplicación, `resourcesApplied >= 1`), `first-drift-fixed` (Cazador de drift, `driftsFixed >= 1`), `first-import` (Adopción exitosa, `importsUsed >= 1`), `infra-master` (Maestro de la infraestructura, todos los niveles `completed`), `perfectionist` (Perfeccionista, todos los niveles con `stars === 3`). `totalLevels` por defecto 8, pero siempre se pasa explícito desde el llamador (`getAllLevels().length`) para no desincronizarse si se agregan niveles.

### `src/lib/stores/player.ts` (nuevo)

```ts
export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

export const playerSave: Writable<PlayerSave>

export function updateLevelProgress(levelId: string, progress: LevelProgress): void
export function incrementResourcesApplied(count: number): void
export function incrementDriftsFixed(count: number): void
export function incrementImportsUsed(): void
export function incrementDestroysUsed(): void
export function refreshAchievements(totalLevels: number): void
export function setHasSeenOnboarding(seen: boolean): void   // persiste al toque, es una acción rara y deliberada
export function resetPlayerSave(): void                      // reset completo — usado en tests, disponible a futuro para un botón "borrar progreso"
export function savePlayerSave(): void                        // localStorage únicamente, síncrono
export function loadPlayerSave(): void                        // localStorage únicamente, síncrono, rellena defaults en saves viejos/parciales
```

Los `increment*` no guardan en `localStorage` en cada llamada (evita escrituras excesivas por cada comando) — se acumulan en memoria y se persisten todos juntos cuando `completeLevel()` llama a `savePlayerSave()` al final del nivel. `setHasSeenOnboarding` sí persiste inmediato, porque es una acción única y rara.

### `src/lib/game/progression.ts` (nuevo)

```ts
export function isLevelUnlocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean
// true si level.id no empieza con "challenges"
// si empieza con "challenges": true solo si TODOS los niveles "basics-*" en allLevels
// tienen progress[id]?.completed === true
```

### `src/lib/stores/game.ts` (modificado)

`GameState` gana `commandCount: number`, `hintsRevealed: number`, `resultSaved: boolean`. `GameScreen` gana el miembro `'onboarding'`.

- `executeCommand`: además de lo que ya hace, incrementa `commandCount` en cada comando parseado (haya fallado o no — un comando fallido también gasta "presupuesto" para las 3 estrellas), y si el comando no fue error, calcula qué recursos pasaron de `planned`→`applied` o `drifted`→`applied` comparando el estado *antes* y *después* del comando (no parseando el `output`), incrementando `resourcesApplied`/`driftsFixed`/`importsUsed`/`destroysUsed` según el verbo.
- `revealHint()`: devuelve la próxima pista sin revelar (o `null` si no hay más), incrementa `hintsRevealed`.
- `completeLevel()`: si el nivel actual está completo (`isLevelComplete`) y todavía no se guardó (`!resultSaved`), calcula el puntaje con `calculateScore`, llama a `updateLevelProgress`, `refreshAchievements(getAllLevels().length)` y `savePlayerSave()`, marca `resultSaved: true` (para no volver a guardar si el jugador sigue tipeando comandos después de completar) y devuelve `{ score, stars }`. Si ya se guardó o no está completo, devuelve `null`.

### Niveles `challenges` nuevos

| id | Título | Tema | Recursos (estado inicial) | Solución canónica | `maxCommands` |
|----|--------|------|---------------------------|--------------------|----------------|
| `challenges-01` | Auditoría heredada | multi-recurso mezclado (planned + drifted + unmanaged) | `instance.api` (planned), `storage.assets` (drifted), `database.legacy` (unmanaged, atributos ya coincidentes) | `iac apply`, `iac import database.legacy` | 2 |
| `challenges-02` | Incidente doble | multi-recurso, doble drift + decoy ya aplicado | `instance.web` (applied, decoy), `instance.worker` (drifted), `network.public` (drifted) | `iac apply` | 1 |
| `challenges-03` | Bajar el ambiente de staging | destroy con ordenamiento tipo dependencia | `instance.staging-web` (applied), `database.staging` (unmanaged) | `iac destroy instance.staging-web`, `iac import database.staging`, `iac destroy database.staging` | 3 |
| `challenges-04` | Migración completa | capstone: mezcla los 4 estados y los 3 verbos de escritura | `instance.api` (planned), `storage.backups` (drifted), `network.legacy` (unmanaged, coincide), `database.deprecated` (applied, a destruir) | `iac apply`, `iac import network.legacy`, `iac destroy database.deprecated` | 3 |

`challenges-03` es el ejemplo concreto de "ordenamiento tipo dependencia": intentar `iac destroy database.staging` antes de importarlo falla con el error que el motor ya tiene (`Error: ... is not managed. Use import first.`) — el nivel obliga a resolver en el orden correcto usando una regla que el `simulator.ts` actual ya implementa, sin tocar el motor.

### `src/screens/LevelSelect.svelte` (modificado)

Dos secciones ("Básicos" / "Desafíos", derivadas del prefijo del `id`, no de un campo nuevo). Cada nivel `challenges-*` bloqueado muestra un ícono 🔒 y el botón queda `disabled`; hay una nota visible ("Completá todos los niveles básicos para desbloquear los desafíos") mientras haya algún desafío bloqueado. El header suma la insignia de logros "🏆 ganados/total". Cada nivel completado muestra sus estrellas (`★★☆`).

### `src/screens/Onboarding.svelte` (nuevo) + ruteo

4 pantallas (icono + título + cuerpo + tips opcionales), mismo patrón de interacción que `oh-my-kube`. `src/routes/+layout.svelte` llama a `loadPlayerSave()` junto a `registerAllLevels()` y, si `!hasSeenOnboarding`, fuerza `setScreen('onboarding')` antes del primer render (no hace falta `onMount` async — `localStorage` es síncrono). `src/routes/+page.svelte` suma la rama `'onboarding'` al `if/else` existente.

### `src/screens/Game.svelte` (modificado)

Las pistas se revelan de a una con un botón ("Ver pista (N/M)") en vez de una lista siempre expandida. Al completarse el nivel (`$isLevelComplete && !$gameState.resultSaved`), un `$effect` llama a `completeLevel()` una sola vez y muestra el resultado (estrellas + puntaje).

### Testing

Vitest, mismo patrón que el resto del repo: unit tests por módulo nuevo (`scoring.test.ts`, `achievements.test.ts`, `player.test.ts`, `progression.test.ts`, `levelValidation.test.ts`), extensión de `game.test.ts` para la nueva lógica de stats/hints/completado, extensión de `index.test.ts` para los 4 niveles `challenges` (mismo bucle genérico de "resolver con la solución canónica satisface todos los objetivos"). Sin archivos de test para las pantallas Svelte (`LevelSelect.svelte`, `Onboarding.svelte`, `Game.svelte`) — convención ya establecida en el MVP para UI de hoja, verificada con `pnpm check` + `pnpm build`.

## Fuera de alcance

- Dashboard visual (Ola 2), editor de configuración en vivo (Ola 3), profundidad de dominio adicional — nuevos verbos, nuevos tipos de recurso, más niveles temáticos — (Ola 4). No se tocan en este documento.
- Pantalla de galería de logros dedicada (tipo `Achievements.svelte` de `oh-my-kube`) — la insignia compacta en `LevelSelect` alcanza para esta ola.
- Grafo de dependencias real entre recursos (`dependsOn` explícito en el motor) — el "ordenamiento tipo dependencia" en `challenges-03`/`challenges-04` se resuelve con la regla de `import`-antes-de-`destroy` que el motor ya tiene, no se modela nada nuevo.
- Tauri, sincronización entre dispositivos — solo `localStorage`.
- Pantalla de configuración (tema, tamaño de fuente, locale) — no existe en este juego todavía y no la requiere esta ola.
- Actualizar `gameUrl`/`gameStatus` del nodo `iac` en el hub `oh-my-devops` (`docs/Roadmap.md`) — se actualiza por separado cuando el hub trackea el estado de la ola completa.

## Siguiente paso

Invocar `writing-plans` para generar el plan task-by-task con TDD estricto (test → falla → implementación → pasa → commit por tarea), en el orden de dependencias: tipos + guarda de validación → scoring → achievements → player store → progression/desbloqueo → retrofit de `maxCommands` en los 4 `basics` + wiring de `assertValidLevel` → 4 niveles `challenges` nuevos → store `game.ts` (stats/hints/completado) → `LevelSelect.svelte` → `Onboarding.svelte` + ruteo → `Game.svelte` → verificación final (`pnpm test`/`check`/`build`) + actualización de `README.md`.
