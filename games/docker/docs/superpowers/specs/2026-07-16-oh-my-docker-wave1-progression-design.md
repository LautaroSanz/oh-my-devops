---
tags: [spec, oh-my-docker, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-docker]]"
---

# oh-my-docker — Wave 1: Progresión y enganche

> [!info] Contexto
> `oh-my-docker` ya tiene su MVP jugable (ver `docs/superpowers/specs/2026-07-16-oh-my-docker-mvp-design.md`): motor de comandos (`run`/`ps`/`stop`/`rm`/`logs`/`images`), 4 niveles "basics", y una UI mínima sin guardado ni progresión. Esta spec es la **Wave 1 de 4** de una expansión transversal a los 10 juegos del ecosistema ("hacer de cada juego un producto robusto"): progresión/enganche → dashboard visual → editor de config en vivo → profundidad de dominio, una ola a la vez. **Esta ola cubre únicamente progresión y enganche** — logros, guardado, puntaje/estrellas, niveles "challenges", desbloqueo y onboarding. Las otras 3 olas quedan fuera.
>
> La referencia concreta de esta ola es `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/*`, `src/screens/Onboarding.svelte`), leída en detalle antes de diseñar esto. `oh-my-docker` es un repo independiente (polyrepo, sin paquete compartido — `docs/Decisiones/2026-07-10-naming-y-estructura.md`), así que se porta el *patrón*, no código compartido.

## Resumen

Se agregan a `oh-my-docker`: un sistema de logros (`achievements.ts`, 7 logros específicos de Docker), guardado de progreso en `localStorage` (`player.ts`, sin Tauri — este repo nunca tuvo Tauri, a diferencia de `oh-my-kube`), puntaje y estrellas por nivel (`scoring.ts`), 4 niveles nuevos "challenges" (más difíciles que los 4 "basics" actuales), una regla de desbloqueo simple (challenges bloqueados hasta completar todos los basics), y un onboarding de bienvenida que se muestra una sola vez. De paso se corrige el hallazgo transversal de la última revisión: los niveles JSON se cargaban con `as unknown as Level` sin validación — ahora se valida en runtime al registrar cada nivel, y un nivel malformado falla fuerte (throw + `console.error` con el id y el campo).

Para que los 4 stats de logros pedidos (`imagesBuilt`, `containersRun`, `composeUpCount`, `volumesCreated`) tengan un enganche real (no proxies artificiales sobre los 6 verbos existentes), el motor gana 3 verbos nuevos, mínimos y deterministas, en la misma línea que los 6 ya existentes: `docker build -t <tag> <contexto>`, `docker volume create <nombre>`, `docker compose up`. Ninguno parsea archivos reales (sin Dockerfile, sin YAML de compose) — eso es "profundidad de dominio" y es explícitamente la Wave 4, no esta. `docker compose up` usa un `composeServices` declarado directamente en el nivel (mismo patrón que `manifests` en `oh-my-kube` para `kubectl apply -f`).

## Decisiones tomadas

1. **7 logros, no 10.** El brief pide "5-8"; se listan los 4 pedidos explícitamente (primera imagen, 5 contenedores, primer compose up, todos los niveles) más 3 de relleno consistentes con el patrón de `oh-my-kube` (perfeccionista, sin pistas, guardián de volúmenes) para completar una categoría "volumen" que si no quedaría sin logro propio.
2. **3 verbos nuevos mínimos (`build`, `volume create`, `compose up`), no una feature de dominio completa.** Se evaluó mapear los 4 stats sobre los 6 verbos ya existentes (ej. contar `run` como "imagen construida") pero eso produce logros con nombres que mienten sobre lo que el jugador hizo. Se prefiere agregar los 3 verbos, del mismo tamaño y forma que los handlers existentes (~10-15 líneas cada uno, sin parseo de archivos), en vez de forzar semántica falsa. Se documenta explícitamente que esto NO es la Wave 4 (profundidad de dominio): no hay Dockerfile real, no hay YAML de compose editable, no hay redes ni named volumes montados en contenedores — solo lo necesario para que `imagesBuilt`/`volumesCreated`/`composeUpCount` cuenten algo real.
3. **Sin `unlocks: string[]` por nivel.** A diferencia de `oh-my-kube` (grafo de desbloqueo nivel-a-nivel), la regla pedida es más simple: "challenges bloqueados hasta completar todos los basics". Se implementa como una regla de categoría en `LevelSelect.svelte` (`category: 'basics' | 'challenges'` en `Level`), no como un grafo — evita una abstracción que hoy no hace falta (YAGNI).
4. **Sin bonus de tiempo en el scoring.** El brief especifica el shape exacto: *"stars 1-3 based on hintsUsed + commandCount vs level.maxCommands"* — sin mención de `timeLimit`/tiempo transcurrido. Esto además calza con la restricción arquitectónica de los 9 juegos no-kube: "fully synchronous/deterministic (no timers, no Math.random)". `oh-my-kube` sí usa `Date.now()` para el bonus de tiempo en su capa de stores (no en el motor puro), pero acá se prefiere no introducirlo — ni siquiera a nivel store — porque el propio brief no lo pide y mantiene el juego 100% determinista de punta a punta, útil para tests. `Level` en `oh-my-docker` no tiene `timeLimit`, solo `maxCommands` y `difficulty`.
5. **Sin tutorial por nivel ni tracking de "conceptos vistos".** `oh-my-kube` tiene `seenConcepts`/`seenTutorials`/`TutorialOverlay` por nivel — no pedido acá. El brief pide únicamente "una pequeña capa de onboarding mostrada una vez vía `hasSeenOnboarding`" — se implementa exactamente eso: un carrusel de 3 pantallas mostrado una sola vez al arrancar, sin sistema de conceptos por nivel.
6. **`PlayerSave` sin `settings` (tema, locale, etc.).** No pedido por el brief de esta ola; `oh-my-kube` lo tiene porque ya tenía Sandbox/Settings screens de una fase anterior. Agregar `settings` acá sería especulativo (YAGNI) — se deja para si una ola futura lo pide.
7. **`saveProgress`/`loadProgress`, no `saveToFile`/`loadFromFile`.** Nombres renombrados a propósito: no hay Tauri en este repo (ni lo hubo nunca — ver spec del MVP), así que no hay "archivo", solo `localStorage`. Funciones síncronas (`void`, no `Promise`), sin el baile Tauri-then-localStorage de `oh-my-kube` — instrucción explícita del brief para los 9 juegos no-kube.
8. **El campo `achievements: string[]` de `PlayerSave` se mantiene sin persistir activamente**, igual que en `oh-my-kube` (ahí tampoco se escribe en ningún flujo real — los logros se recalculan al vuelo con `checkAchievements` en la pantalla de logros). Se replica ese mismo comportamiento por consistencia con la referencia, en vez de agregar una re-computación-y-persistencia adicional que el propio `oh-my-kube` no tiene y que introduciría un caso borde (con el registro de niveles vacío, `totalLevels=0` haría que checks tipo `>= totalLevels` sean vacuamente verdaderos).
9. **Hints pasan de "todos visibles en un `<details>`" a "revelados de a uno con botón", contando en `hintsUsed`.** El MVP actual muestra todas las pistas libremente sin registrar nada — así, `hintsUsed` sería siempre 0 y el logro "sin pistas" no significaría nada. Se porta el patrón de revelado incremental de `oh-my-kube` (`revealHint()` en el store, incrementa `hintsUsed`).
10. **Migración de los 4 niveles "basics" existentes:** se les agrega `category: "basics"`, `difficulty: 1`, `maxCommands`, y `"volumes": {}` a su `initialState` (campo nuevo y obligatorio en `DockerState`). Sin este último cambio los niveles existentes quedarían inválidos contra el nuevo guard de tipos.

## Arquitectura

### Motor (`src/lib/engine/`)

`DockerState` gana un tercer bucket, `volumes: Record<string, VolumeState>` (`VolumeState { name: string }`). `DockerVerb` gana `'build' | 'volumeCreate' | 'composeUp'`. Nuevo tipo `ComposeService { name: string; image: string }` vive en `resources.ts` (capa de motor) para que tanto `simulator.ts` como `Level.composeServices` (capa de juego) lo importen sin ciclos.

`parser.ts` reconoce verbos de dos palabras (`docker volume create <n>`, `docker compose up`) además de los de una palabra ya existentes, y un flag de valor corto nuevo (`-t <tag>`, análogo a `--tag`, para `docker build`).

`simulator.ts` gana `handleBuild` (crea/actualiza una imagen a partir de `-t nombre:tag`, id fake determinista vía contador incremental — nunca `Math.random`), `handleVolumeCreate` (crea un volumen, idempotente como el `docker volume create` real), y `handleComposeUp` (arranca de una sola vez todos los servicios de `composeServices`, recibido como tercer parámetro opcional de `applyCommand` — mismo patrón que `manifests` en `applyCommand` de `oh-my-kube`).

### Niveles y objetivos (`src/lib/game/objectives.ts`)

```ts
export type LevelCategory = 'basics' | 'challenges'

export type ObjectiveCheck =
  | { type: 'containerRunning'; name: string }
  | { type: 'containerNotExists'; name: string }
  | { type: 'containerCount'; status?: 'running' | 'exited'; count: number }
  | { type: 'imageExists'; name: string }
  | { type: 'commandRan'; verb: DockerVerb; name?: string }
  | { type: 'volumeExists'; name: string }        // nuevo

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory                          // nuevo
  difficulty: 1 | 2 | 3                              // nuevo
  initialState: DockerState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number                               // nuevo
  composeServices?: ComposeService[]                 // nuevo
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestCommands?: number
  hintsUsed: number
}
```

### Guard de validación de niveles (`src/lib/game/levelManager.ts`)

Reemplaza el `as unknown as Level` de `src/levels/index.ts`. `validateLevel(data: unknown): Level` es una función hand-written (sin dependencia nueva, sin zod) que revisa campo por campo: `id`/`title` (string no vacío), `category` (enum), `difficulty` (1|2|3), `initialState.{images,containers,volumes}` (objetos), `objectives` (array no vacío, cada `check.type` en el enum conocido), `hints` (array), `maxCommands`/`composeServices` (tipo correcto si están presentes). Si algo falla: `console.error` con el id del nivel y la lista de campos inválidos, y `throw` — nunca un cast silencioso. `src/levels/index.ts` pasa cada JSON crudo (tipado `unknown`) por `validateLevel` antes de `registerLevel`.

### Scoring (`src/lib/game/scoring.ts`)

```ts
function calculateScore(level: Level, hintsUsed: number, commandCount: number): { score: number; stars: number }
```
1 estrella por completar; 2 si `hintsUsed === 0`; 3 si además `commandCount <= level.maxCommands`. Puntaje base 100 + `difficulty * 50`, multiplicado por 1.5 (sin pistas) y 1.3 (bajo el límite de comandos) — mismo shape que `oh-my-kube`, sin el multiplicador de tiempo (decisión 4).

### Logros (`src/lib/gamification/achievements.ts`)

```ts
export interface PlayerStats {
  imagesBuilt: number
  containersRun: number
  composeUpCount: number
  volumesCreated: number
}
```

7 logros (`id` / título / condición):
1. `primera-imagen` — "Primera imagen" — `imagesBuilt >= 1`
2. `capitan-de-contenedores` — "Capitán de contenedores" — `containersRun >= 5`
3. `orquestador` — "Orquestador" — `composeUpCount >= 1`
4. `guardian-de-volumenes` — "Guardián de volúmenes" — `volumesCreated >= 3`
5. `docker-master` — "Docker Master" — todos los niveles completados
6. `perfeccionista` — "Perfeccionista" — 3 estrellas en todos los niveles
7. `sin-pistas` — "Sin pistas" — una categoría entera (basics o challenges, 4 niveles) completada con `hintsUsed === 0` en los 4

### Guardado (`src/lib/stores/player.ts`)

```ts
export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}
```
`playerSave` writable de Svelte. `updateLevelProgress(levelId, progress)` (merge tomando el mejor resultado histórico, igual que `oh-my-kube`). `incrementStat(key: keyof PlayerStats)` genérico (evita 4 funciones casi idénticas). `setHasSeenOnboarding(seen)`. `saveProgress()`/`loadProgress()` — síncronas, directo a `localStorage['oh-my-docker-save']`, con `mergeWithDefaults` para tolerar saves de versiones anteriores sin romper.

### Niveles "challenges" (4 nuevos, `difficulty` 2-3)

1. **`challenges-01` — "Imagen propia"** (combina múltiples comandos): construir una imagen propia con `docker build` y correrla con `docker run`. Objetivo compuesto: imagen existe + contenedor corriendo.
2. **`challenges-02` — "Stack de dos servicios"** (escenario multi-contenedor): `docker compose up` levanta `api` + `db` de una vez (vía `composeServices` del nivel). Objetivo: 2 contenedores corriendo, `db` específicamente arriba.
3. **`challenges-03` — "Orden de baja"** (orden de limpieza/edge case): dos contenedores corriendo (`web`, `cache`); hay que dar de baja `web` (stop→rm, en ese orden) sin tocar `cache`. Objetivo: `web` no existe, `cache` sigue corriendo.
4. **`challenges-04` — "Stack persistente"** (el más difícil, combina los 3 verbos nuevos): construir una imagen (`build`), crear un volumen (`volume create`) y correr el contenedor (`run`). Objetivo triple: imagen + volumen + contenedor.

### Desbloqueo (`src/screens/LevelSelect.svelte`)

Sin grafo de `unlocks`. Regla única: un nivel `category === 'challenges'` está bloqueado (🔒, no clickeable) si no todos los niveles `category === 'basics'` tienen `completed === true` en `$playerSave.levels`. Se muestra además la cantidad de estrellas ganadas por nivel (★★☆) — información ya disponible en `playerSave`, sin costo extra de diseño.

### Logros y onboarding (UI)

`Achievements.svelte` (pantalla nueva, accesible desde un botón "🏆 Logros" en `LevelSelect`): grilla de los 7 logros, desbloqueados vs. bloqueados (mismo patrón visual que `oh-my-kube`). `Onboarding.svelte` (pantalla nueva): carrusel de 3 pasos en español — "¿Qué es un contenedor?", "Imágenes vs. contenedores", "¿Cómo se juega?" — mostrado una sola vez vía `hasSeenOnboarding`, disparado desde `+layout.svelte` en `onMount` tras `loadProgress()`.

### Cambios en `Game.svelte` / `game.ts`

`GameState` gana `commandCount`, `hintsUsed`, `hintsRevealed` (sin `startTime`, decisión 4). `executeCommand` incrementa `commandCount` en cada comando parseado y, si el comando tuvo éxito, el stat correspondiente (`run`→`containersRun`, `build`→`imagesBuilt`, `composeUp`→`composeUpCount`, `volumeCreate`→`volumesCreated`) vía `incrementStat`. Nueva función `revealHint()` (revela la próxima pista, incrementa `hintsUsed`). Nueva función `completeLevel()` (calcula score/estrellas con `calculateScore`, llama `updateLevelProgress` + `saveProgress`, dispara una sola vez vía un efecto guardado con una variable local, mismo patrón que `LevelInfo.svelte` de `oh-my-kube`). La UI de pistas pasa de un `<details>` con todo visible a un botón "Ver pista" que revela de a una.

## Fuera de alcance

- **Dashboard visual** (Wave 2): sin gráficos, sin panel de estado del "cluster"/contenedores tipo `ClusterView`. El estado sigue viéndose solo a través del output de la terminal y el checklist de objetivos.
- **Editor de config en vivo** (Wave 3): nada de esto acá.
- **Profundidad de dominio** (Wave 4): sin parseo real de Dockerfile, sin YAML de `docker-compose.yml`, sin redes, sin named volumes montados en contenedores, sin `docker exec`, sin healthchecks ni límites de recursos. Los 3 verbos nuevos (`build`/`volume create`/`compose up`) son deliberadamente mínimos — solo lo necesario para que los 4 stats pedidos tengan un enganche real, no una feature de dominio nueva.
- Tutorial por nivel, tracking de "conceptos vistos", modo sandbox, `settings` (tema/locale) — no pedidos por el brief de esta ola.
- Tauri — este repo nunca lo tuvo (decisión ya tomada en el MVP) y esta ola no lo reabre.
- Actualizar `gameUrl`/`gameStatus` del nodo `docker` en el hub `oh-my-devops` — depende de una decisión de deploy que sigue pospuesta (igual que en el MVP).

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación TDD: motor (tipos + parser + simulator para los 3 verbos nuevos) → objectives/levelManager (tipos + guard de validación) → scoring → achievements → player (store + guardado) → migración de los 4 niveles "basics" + 4 niveles "challenges" nuevos + registro validado → wiring en `game.ts`/`Game.svelte` (hints, stats, completeLevel) → `LevelSelect.svelte` (desbloqueo + estrellas) → `Achievements.svelte` + `Onboarding.svelte` → verificación final (`pnpm test`/`check`/`build`) → actualización de `README.md`.
