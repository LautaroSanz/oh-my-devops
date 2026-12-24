---
tags: [spec, oh-my-linux, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-linux — Wave 1: Progresión y enganche

> [!info] Contexto
> Primera de 4 "olas" transversales que se van a aplicar, una por vez, a los 10 juegos del ecosistema oh-my-devops para convertir cada MVP walking-skeleton en un producto robusto: Ola 1 progresión/enganche (esta), Ola 2 dashboard visual, Ola 3 editor de configuración en vivo, Ola 4 profundidad de dominio. Esta spec cubre **sólo** la Ola 1 para `oh-my-linux`. La referencia concreta de implementación es `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/lib/game/objectives.ts`, `src/levels/challenges/*`, `TutorialOverlay`/`Onboarding`), leída en detalle antes de diseñar esta ola. `oh-my-linux` parte de un MVP con 4 niveles "basics", sin logros, sin guardado, sin tutorial y sin progresión de desbloqueo (ver `2026-07-16-oh-my-linux-mvp-design.md`).

## Resumen

Se agregan cuatro piezas de progresión/enganche sobre el MVP existente, sin tocar dashboard visual, editor de configuración ni profundidad de dominio (eso queda para las Olas 2-4):

1. **Logros** (`achievements.ts`): 5 logros fijos sobre 4 stats del jugador (`filesRead`, `permissionsChanged`, `processesKilled`, `envVarsSet`).
2. **Guardado de progreso** (`player.ts`): store `playerSave` persistido en `localStorage` (sin Tauri, a diferencia de `oh-my-kube` — este repo nunca tuvo capa Tauri).
3. **Puntaje y estrellas** (`scoring.ts`): 1-3 estrellas por nivel según pistas usadas y comandos vs. un presupuesto (`maxCommands`) por nivel.
4. **4 niveles nuevos "challenges"**: escenarios de incidente que combinan navegación + `chmod` + `kill` + `export` en un solo nivel, desbloqueados recién cuando los 4 "basics" están completos.

Además, se corrige el hallazgo transversal de seguridad de tipos detectado en la Fase 6 del hub (`Roadmap.md`): el contenido de nivel JSON se casteaba con `as unknown as Level` sin validación de runtime. Se agrega un type-guard escrito a mano (`levelValidation.ts`, sin dependencia nueva) que valida campos requeridos y valores de enum al registrar cada nivel, y falla fuerte (throw + `console.error` con el id del nivel y el campo específico) ante contenido malformado.

## Decisiones tomadas

1. **Sin Tauri.** `saveToStorage`/`loadFromStorage` van directo a `localStorage`, sin la danza "Tauri primero, `localStorage` como fallback" de `oh-my-kube` — acá no hay nada de qué caer, porque nunca hubo capa Tauri en este repo (ver `2026-07-10-naming-y-estructura.md`, `oh-my-kube` es el único de los 10 con Tauri).
2. **Sin `bestTime`/`timeLimit` ni cronómetro en la UI.** A diferencia de `oh-my-kube`, `LevelProgress` y `calculateScore` **no** incluyen un campo de tiempo. La arquitectura de los 9 juegos no-`kube` es "100% síncrona y determinística — sin timers, sin `Math.random`" (ver brief de esta ola y la spec del MVP); agregar un campo que nunca se poblaría sería generalidad especulativa (YAGNI). Las estrellas dependen sólo de `hintsUsed` y de `commandCount` vs. `level.maxCommands`.
3. **Sin nuevos tipos de `ObjectiveCheck`.** Los 4 niveles "challenges" se diseñan combinando los 4 verbos (`cd`/`ls`, `chmod`, `kill`, `export`) usando **únicamente** los 4 `ObjectiveCheck` que ya existen (`cwdEquals`, `commandRan`, `processStatus`, `envVar`). La verificación de que un `chmod` realmente arregló los permisos se hace de forma transitiva con `commandRan{verb:'cat'}` — un `cat` exitoso sólo es posible si el bit de lectura ya estaba arreglado — mismo patrón que ya usa `basics-02`. Expandir el vocabulario de objetivos (p.ej. un check de contenido de archivo) es una decisión de **Ola 4 (profundidad de dominio)**, fuera de alcance acá.
4. **Nuevo campo requerido `category: 'basics' | 'challenges'` en `Level`.** No existía ninguna noción de categoría en `oh-my-linux` (a diferencia de `oh-my-kube`, que ya tenía `LevelCategory` con 5 valores). Se agrega la versión mínima de 2 valores porque la regla de desbloqueo de esta ola (challenges bloqueados hasta completar todos los basics) necesita un discriminador explícito por nivel — no hay forma de derivarlo del `id` de forma robusta.
5. **Nuevo campo opcional `maxCommands?: number` en `Level`.** Requerido por `scoring.ts` para calcular 3 estrellas. Se retrofitea a los 4 niveles "basics" existentes (con el largo exacto de su solución scripteada en `index.test.ts`) además de fijarse en los 4 niveles nuevos, así el sistema de estrellas es uniforme en los 8 niveles desde el día uno.
6. **`playerSave` NO persiste una lista de logros.** `oh-my-kube` declara `achievements: string[]` en `PlayerSave` pero nunca lo escribe — la pantalla de logros deriva todo con `checkAchievements(...)` al vuelo. Para no arrastrar ese campo muerto, en `oh-my-linux` los logros se computan siempre on-demand a partir de `playerSave.levels`/`playerSave.stats`; no hay un campo `achievements` en el save.
7. **`envVarsSet` se trackea pero no tiene logro propio en esta ola.** El brief pide 4 stats (`filesRead`, `permissionsChanged`, `processesKilled`, `envVarsSet`) pero sólo 5 ideas de logro (`first-cat`, `first-chmod-fix`, `first-kill`, `completar todo`, `3 estrellas en todo`) — ninguna atada 1:1 a `envVarsSet`. Se trackea igual por paridad entre los 4 verbos "de escritura" del motor y como base para logros de una ola futura; no se inventa un quinto logro no pedido (YAGNI).
8. **Sin dependencia nueva para tests de `localStorage`.** En vez de agregar `jsdom` como devDependency y cambiar el `environment` de Vitest (como hace `oh-my-kube`, que además arrastra `@testing-library/jest-dom` y `@vitest/browser`), se usa `vi.stubGlobal('localStorage', <stub en memoria de 2 métodos>)` directamente en los archivos de test. Es la opción más chica que resuelve exactamente lo que se necesita (leer/escribir dos claves) sin traer un DOM completo que este repo no usa en ningún otro lado.
9. **Sin pantalla de logros dedicada.** La lista de tareas de esta ola no pide una pantalla nueva (a diferencia de `Achievements.svelte`/ruta `achievements` de `oh-my-kube`). Los logros y las estrellas se muestran directamente en `LevelSelect.svelte` (que sí está en el alcance explícito por la regla de desbloqueo): un contador compacto `🏆 X/5` arriba de la lista, y estrellas ganadas por nivel junto a cada botón. Evita agregar una pantalla/ruta nueva fuera de lo pedido.
10. **Onboarding como overlay, no como pantalla/ruta nueva.** `oh-my-kube` tiene una `Onboarding.svelte` de pantalla completa con 3 slides paginados y su propio `GameScreen` (`'onboarding'`). Acá se pide explícitamente algo "chico" — un único overlay (`OnboardingOverlay.svelte`) con una tarjeta, sin paginado, montado condicionalmente sobre `LevelSelect` cuando `!playerSave.hasSeenOnboarding`, sin agregar un valor nuevo a `GameScreen`.
11. **`hintsUsed` reemplaza al par `hintsUsed`/`hintsRevealed` de `oh-my-kube`.** En la referencia, ambos campos siempre se incrementan juntos (son el mismo contador con dos nombres). Acá se usa un solo campo `hintsUsed` en `gameState`, que sirve tanto de índice ("qué pista sigue") como de penalización de puntaje — elimina una duplicación sin perder funcionalidad (DRY).
12. **Las pistas pasan de `<details>` estático a revelado incremental.** El MVP actual muestra todas las pistas de un nivel en un `<details>` sin costo. Para que `hintsUsed` sea un número real (no siempre 0), `Game.svelte` cambia a un botón "Ver otra pista" que revela una pista por click y llama a `revealHint()` en el store.
13. **`commandCount` cuenta todo comando reconocido, éxito o error** (mismo criterio que `oh-my-kube`) — no cuenta `clear` ni entradas no reconocidas (`command not found`), porque esos ni siquiera llegan al verbo del motor.

## Arquitectura

### `src/lib/gamification/achievements.ts` (nuevo)

```ts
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
```

5 logros (`ACHIEVEMENTS`, mismo patrón de array + `.filter(...).map(a => a.id)` que `oh-my-kube`): `first-cat` (`filesRead >= 1`), `first-chmod-fix` (`permissionsChanged >= 1`), `first-kill` (`processesKilled >= 1`), `all-levels-complete` (todos los niveles `completed`), `perfectionist` (todos los niveles con `stars === 3`). `checkAchievements(progress, stats, totalLevels = 8)` y `getAllAchievements()` públicos, sin estado — puros.

### `src/lib/stores/player.ts` (nuevo)

```ts
export interface PlayerSave {
  levels: Record<string, LevelProgress>
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}
```

Store `writable<PlayerSave>`, con `updateLevelProgress(levelId, progress)` (mismo merge inmutable que `oh-my-kube`: mejor de `stars`/menor de `hintsUsed`/menor de `bestCommands`, recomputa `totalScore` como suma de `stars * 100`), 4 incrementadores puntuales (`incrementFilesRead`, `incrementPermissionsChanged`, `incrementProcessesKilled`, `incrementEnvVarsSet`), `setHasSeenOnboarding` (persiste inmediatamente), y `saveToStorage`/`loadFromStorage` — lectura/escritura directa de `localStorage` bajo la clave `oh-my-linux-save`, con `mergeWithDefaults` para tolerar saves parciales de versiones anteriores y un `try/catch` silencioso ante JSON corrupto (cae a los defaults, mismo criterio que `oh-my-kube`).

### `src/lib/game/scoring.ts` (nuevo)

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number }
```

1 estrella base; sin pistas → 2 estrellas y multiplicador `1.5`; además, si `commandCount <= level.maxCommands` (cuando el nivel define `maxCommands`) → multiplicador adicional `1.3`, y sólo sube a 3 estrellas si además no usó pistas. Constantes con nombre (`BASE_SCORE`, `NO_HINTS_MULTIPLIER`, `UNDER_MAX_COMMANDS_MULTIPLIER`) en vez de los literales inline de `oh-my-kube`, por la regla de "no magic numbers". Sin bonus de dificultad ni de tiempo (`Level` de este juego no tiene `difficulty` ni `timeLimit`, ver Decisión 2).

### `src/lib/game/levelValidation.ts` (nuevo — corrige el hallazgo transversal)

`validateLevel(raw: unknown, source: string): Level` — type-guard escrito a mano, sin dependencia nueva. Valida en orden: `raw` es objeto; `id`/`title`/`description` strings no vacíos; `category` ∈ `{basics, challenges}`; `maxCommands` (si está) es número positivo; `initialState` completo (`filesystem` es un mapa de entradas válidas —`type` ∈ `{file,dir}`, `permissions` matchea `/^[r-][w-][x-][r-][w-][x-][r-][w-][x-]$/`, incluye la raíz `"/"`—, `cwd` existe en `filesystem`, `processes` válido —`status` ∈ `{running,killed}`—, `env` es un mapa de strings); `objectives` no vacío, cada `check` con `type` ∈ los 4 conocidos y los campos que le corresponden a ese `type`; `hints` es array de strings. Ante cualquier violación, `console.error` con el mensaje completo (id de nivel + campo + motivo) y `throw new LevelValidationError(...)` — nunda un cast silencioso. `src/levels/index.ts` reemplaza el `as unknown as Level` por `validateLevel(raw, 'archivo.json')` en el loop de registro, para los 8 niveles.

### 4 niveles nuevos "challenges" (temas)

Arco narrativo de una semana de guardia (`on-call`), continuando el tono de los 4 "basics" (`config.txt`, `secreto.txt`, `runaway-worker`, `API_TOKEN`). Cada nivel combina navegación (`cd`/`ls`) + `chmod` + `cat` + `ps`/`kill` + `export` en un único escenario, con dificultad creciente y usando sólo los 4 `ObjectiveCheck` existentes (Decisión 3):

1. **`challenges-01` — "Guardia nocturna"**: incidente de pagos a las 3 AM. Navegación de 1 salto, un archivo sin permiso de lectura, un proceso colgado, una variable de entorno faltante. El más generoso en `maxCommands` — introduce la combinación de los 4 verbos.
2. **`challenges-02` — "El directorio equivocado"**: dos carpetas con nombre parecido (`payments-old` vs `payments-live`); hay que usar `ls` para distinguir la vigente de la desactualizada antes de navegar. Mismo combo de 4 verbos, presupuesto de comandos más ajustado.
3. **`challenges-03` — "El proceso impostor"**: navegación de 2 saltos; dos procesos con nombres parecidos (`payments-sync-worker` vs `payments-sync-backup`) — el archivo que hay que leer aclara cuál es el correcto para no matar el que no es.
4. **`challenges-04` — "La causa raíz"**: el nivel más profundo (2 saltos con subcarpeta `logs`) y el único donde el valor exacto de la variable de entorno **no** está en la descripción del nivel — sólo se conoce leyendo el archivo de post-mortem con `cat`. Objetivo `commandRan{verb:'cat'}` explícito, cerrando el arco con los 4 `ObjectiveCheck` existentes en un solo nivel (uno cada uno).

Los 4 quedan registrados con `category: 'challenges'`; los 4 "basics" existentes se retrofitean con `category: 'basics'`.

### Regla de desbloqueo

`src/lib/game/progression.ts` (nuevo, puro y testeado — la lógica de UI en `LevelSelect.svelte` queda sin tests, siguiendo la convención ya existente en el repo de no testear componentes `.svelte`):

```ts
export function areBasicsComplete(levels: Record<string, LevelProgress>, allLevels: Level[]): boolean
export function isLevelLocked(level: Level, levels: Record<string, LevelProgress>, allLevels: Level[]): boolean
```

Un nivel `challenges` está bloqueado si y sólo si no todos los niveles `basics` tienen `completed: true`. `LevelSelect.svelte` usa `isLevelLocked` para deshabilitar el botón y mostrar un ícono de candado (🔒) sobre el título; además muestra estrellas ganadas (`⭐`/`☆`) junto a cada nivel completado y un contador compacto de logros (`🏆 X/5`) arriba de la lista.

### Onboarding

`src/components/OnboardingOverlay.svelte` (nuevo): una única tarjeta superpuesta a `LevelSelect` (no una pantalla/ruta nueva, ver Decisión 10) con: título, explicación corta de que el juego simula una shell real, 3 tips (los comandos que mutan estado no imprimen nada en éxito; cada pista pedida resta una estrella posible; los niveles "challenges" se destraban al completar los 4 básicos) y un botón que llama `setHasSeenOnboarding(true)`. Se muestra cuando `!$playerSave.hasSeenOnboarding`; `+layout.svelte` llama `loadFromStorage()` en `onMount` para hidratar el store antes de que `LevelSelect` decida si mostrarlo.

### Integración en el store de juego

`src/lib/stores/game.ts` gana `commandCount`, `hintsUsed` y `resultShown` en `GameState`; `executeCommand` incrementa `commandCount` para todo comando reconocido y dispara el incrementador de stat correspondiente (`cat`→`incrementFilesRead`, `chmod`→`incrementPermissionsChanged`, `kill`→`incrementProcessesKilled`, `export`→`incrementEnvVarsSet`) sólo cuando el comando no dio error; `revealHint()` devuelve la próxima pista sin revelar e incrementa `hintsUsed`; `completeLevel()` (idempotente vía `resultShown`) calcula el resultado con `calculateScore`, llama `updateLevelProgress` y `saveToStorage`, y lo devuelve. `Game.svelte` llama `completeLevel()` en un `$effect` atado a `isLevelComplete` y muestra estrellas + puntaje una vez resuelto el nivel.

## Fuera de alcance

- Dashboard visual (Ola 2), editor de configuración en vivo (Ola 3), profundidad de dominio / nuevos `ObjectiveCheck` (Ola 4) — explícitamente otras olas, no se tocan acá.
- Cronómetro / `bestTime` / `timeLimit` — la arquitectura de este juego es 100% síncrona, sin timers (Decisión 2).
- Pantalla de logros dedicada (`Achievements.svelte` + ruta) — logros visibles sólo como contador compacto en `LevelSelect` (Decisión 9).
- Onboarding paginado multi-slide, tutorial guiado por nivel (`TutorialOverlay`/`ConceptModal` de `oh-my-kube`) — un único overlay chico (Decisión 10).
- Sandbox mode, settings/tema/locale — no existen en este repo y no los pide esta ola.
- Nueva dependencia de testing (`jsdom`, `@testing-library/*`) — se resuelve con un stub de `localStorage` en memoria (Decisión 8).
- Tauri — este repo nunca lo tuvo (Decisión 1).
- Actualizar `Roadmap.md`/`roadmap.ts` del hub `oh-my-devops` — queda para cuando se cierre la ola completa en los 10 juegos.

## Siguiente paso

Invocar `writing-plans` para generar el plan task-by-task (tipos → `scoring.ts` → `achievements.ts` → `player.ts` → `levelValidation.ts` (+ wiring en `levels/index.ts`) → progresión en `game.ts`/`Game.svelte` → `progression.ts` + `LevelSelect.svelte` + `OnboardingOverlay.svelte` → 4 niveles `challenges` + wiring final → verificación de suite completa + actualización de `README.md`), con TDD estricto en cada módulo puro y stub de `localStorage` en vez de `jsdom`.
