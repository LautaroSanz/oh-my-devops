---
tags: [spec, oh-my-networking, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-networking — Wave 1: Progresión y enganche

> [!info] Contexto
> `oh-my-devops` está corriendo una expansión de 4 waves ("hacer de cada juego un producto robusto") sobre los 10 juegos del ecosistema: Wave 1 progresión/enganche, Wave 2 dashboard visual, Wave 3 editor de configuración en vivo, Wave 4 profundidad de dominio — una wave a la vez, en todos los juegos. Este documento cubre **solo Wave 1** para `oh-my-networking`. La referencia concreta de esta wave es la implementación real de `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/levels/challenges/`, `src/screens/Onboarding.svelte`) — este spec adapta esas mismas piezas a la grammar y el estado real de `oh-my-networking` (motor `net dig/ping/fw allow/fw deny/fw list` sobre hosts + firewall default-deny), sin rediseñar las categorías de logros/stats que ya vinieron decididas.

## Resumen

`oh-my-networking` hoy (MVP, ver `2026-07-16-oh-my-networking-mvp-design.md`) tiene 4 niveles "basics", cero logros, cero guardado, cero tutorial y cero progresión de desbloqueo (los niveles siempre están disponibles). Esta wave agrega, sin tocar dashboard visual ni editor de configuración (esos son Wave 2 y Wave 3):

1. **Logros** (`achievements.ts`): 8 logros sobre 3 stats nuevos del jugador (`digsRun`, `pingsRun`, `fwRulesChanged`) más progreso de nivel (completar todo, 3 estrellas en todo).
2. **Guardado de progreso** (`player.ts`): store `playerSave` con progreso por nivel, stats, puntaje total y flag de onboarding, persistido directo a `localStorage` (sin Tauri, a diferencia de `oh-my-kube` — ninguno de los 9 juegos no-kube usa Tauri).
3. **Puntaje** (`scoring.ts`): 1 a 3 estrellas por nivel según pistas usadas y comandos vs. el nuevo campo `Level.maxCommands`.
4. **4 niveles nuevos "challenges"**: escenarios multi-host más exigentes que fuerzan a combinar `allow` y `deny` para llegar a un ruleset final correcto.
5. **Progresión de desbloqueo**: los niveles `challenges-*` quedan bloqueados hasta completar los 4 `basics-*`.
6. **Onboarding**: overlay de 3 pantallas mostrado una sola vez (`hasSeenOnboarding`), con contenido propio de IP/DNS/firewall (no el de contenedores/Kubernetes de `oh-my-kube`).
7. **Corrección transversal de type-safety**: reemplazo del cast ciego `as unknown as Level` (sin validación) por un type-guard escrito a mano (`levelValidation.ts`) que valida campos/enums requeridos al registrar cada nivel y falla ruidosamente (throw con id de nivel + campo) ante contenido malformado.

Total de niveles al cierre de esta wave: **8** (4 `basics` + 4 `challenges`).

## Decisiones tomadas

1. **Sin Tauri, guardado directo a `localStorage`**: los 9 juegos no-kube no tienen Tauri. `player.ts` expone `saveToLocalStorage()`/`loadFromLocalStorage()` síncronos, sin la danza "Tauri primero, `localStorage` como fallback" de `oh-my-kube`.
2. **PlayerStats fija a los 3 campos ya decididos**: `digsRun`, `pingsRun`, `fwRulesChanged` — sin agregar categorías nuevas. Se incrementan únicamente cuando el comando correspondiente corre **sin error** (`pingsRun` cuenta solo pings exitosos, no los bloqueados por el firewall — esto es intencional: el logro "primer ping exitoso" debe reflejar señal real, no intentos).
3. **8 logros, no 4**: el brief menciona 4 ideas explícitas (primer ping, primera regla de firewall, todos los niveles, 3 estrellas en todo) más los 3 stats candidatos. Para dar profundidad comparable a `oh-my-kube` (10 logros sobre 5 stats) sin inventar categorías nuevas, se agregan 4 logros de umbral intermedio sobre los mismos 3 stats (`digsRun>=10`, `pingsRun>=10`, `fwRulesChanged>=15`) más los 4 explícitos — 8 en total, todos derivados de las categorías ya decididas.
4. **`Level.maxCommands` es el único campo nuevo en `Level`**: el brief de scoring dice explícitamente "stars 1-3 based on hintsUsed + commandCount vs level.maxCommands" — sin mención de `timeLimit` ni de un timer. Se omite deliberadamente cualquier lógica de tiempo (a diferencia de `oh-my-kube`), evitando agregar un `startTime`/reloj que nadie pidió. Los 4 niveles `basics-*` existentes se actualizan con un `maxCommands` calculado a partir de su solución mínima ya verificada en `levels/index.test.ts`, para que el logro "3 estrellas en todos los niveles" sea alcanzable también en `basics`.
5. **El registro `achievements: string[]` en `PlayerSave` se mantiene sin escritura activa**, igual que en la referencia de `oh-my-kube` (se comprobó leyendo `player.ts`/`game.ts` de `oh-my-kube` que ese campo nunca se actualiza — `checkAchievements()` se computa on-the-fly a partir de `levels`+`stats` cada vez que se necesita mostrarlo). Esta wave replica ese mismo comportamiento en vez de inventar un mecanismo de persistencia de logros que la referencia no tiene.
6. **Sin pantalla dedicada de logros**: el brief no la pide explícitamente (a diferencia del ícono de candado en `LevelSelect` o el overlay de onboarding, que sí se piden con nombre). Para que los logros sean visibles sin construir una pantalla nueva (que empezaría a pisar terreno de "dashboard visual", Wave 2), `LevelSelect.svelte` muestra un badge de contador (`🏆 N/M`) en el header y estrellas por nivel ya jugado — suficiente para el enganche de esta wave sin adelantar trabajo de Wave 2.
7. **Desbloqueo por tier, no por cadena de niveles**: a diferencia de `oh-my-kube` (que tiene un campo `unlocks: string[]` por nivel formando una cadena), `oh-my-networking` no tiene ese campo y no lo necesita para esta regla — el desbloqueo es "todos los `challenges-*` bloqueados hasta que los 4 `basics-*` estén completos", derivable del prefijo del `id` sin tocar el shape de `Level`. Se implementa en `src/lib/game/progression.ts` como funciones puras y testeables (`isChallengeLevel`, `areAllBasicsComplete`, `isLevelLocked`), no como lógica inline en el componente.
8. **Sistema de pistas incremental reemplaza el `<details>` de "ver todas"**: la UI actual de `Game.svelte` revela todas las pistas de un level de una — sin eso, `hintsUsed` siempre sería `0` y el scoring nunca daría 1 estrella. Se cambia a un botón "Pista (n/total)" que revela una pista por click e incrementa `hintsUsed`, mínimo indispensable para que `scoring.ts` tenga una señal real (no se agrega auto-hint por timer ni "mostrame el comando" — eso sería scope de `oh-my-kube` que esta wave no pide).
9. **`LevelProgress` no existía en `oh-my-networking`**: a diferencia de `oh-my-kube`, el `objectives.ts` original de este repo nunca definió ese tipo (no había guardado de progreso). Se agrega junto con `Level.maxCommands` como extensión mínima de tipos compartidos, con la misma forma que en `oh-my-kube` (`completed`, `stars`, `bestTime?`, `bestCommands?`, `hintsUsed`).
10. **Entorno de tests pasa a `jsdom`**: `player.ts` usa el `localStorage` global del navegador, que no existe en el entorno `node` por defecto de Vitest (verificado: Node 22 no expone `localStorage` como global). Se agrega `jsdom` como devDependency y `environment: 'jsdom'` en `vitest.config.ts`, mismo ajuste que ya tiene `oh-my-kube` para el mismo problema.
11. **`docs/Roadmap.md` del hub no se toca en este plan** — actualizar `gameUrl`/`gameStatus` del nodo `networking` es responsabilidad del orquestador que corre las 4 waves sobre los 10 juegos, no de este plan por-repo.

## Arquitectura

### `src/lib/gamification/achievements.ts`

Mismo shape que la referencia de `oh-my-kube` (`Achievement`, `checkAchievements`, `getAllAchievements`), con `PlayerStats` y los 8 logros de esta wave:

```ts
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
```

| id | título | condición |
|---|---|---|
| `primera-resolucion` | Primera resolución | `digsRun >= 1` |
| `senal-recibida` | Señal recibida | `pingsRun >= 1` (primer ping **exitoso**) |
| `guardian-del-firewall` | Guardián del firewall | `fwRulesChanged >= 1` (primera regla de firewall) |
| `explorador-dns` | Explorador DNS | `digsRun >= 10` |
| `operador-de-red` | Operador de red | `pingsRun >= 10` |
| `arquitecto-de-red` | Arquitecto de red | `fwRulesChanged >= 15` |
| `red-completa` | Red completa | todos los niveles completados |
| `perfeccionista` | Perfeccionista | 3 estrellas en todos los niveles |

`checkAchievements(progress, stats, totalLevels = 8)` — el default de 8 refleja los 4 `basics` + 4 `challenges` de esta wave.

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

Sin `settings` (theme/fontSize/locale/learningMode/clusterView de `oh-my-kube` no aplican — esta wave no toca configuración en vivo, eso es Wave 3) y sin `seenConcepts`/`seenTutorials` (no hay tutorial por-nivel en esta wave, solo el onboarding único).

API: `updateLevelProgress(levelId, progress)` (mismo merge "nunca empeora": stars con `Math.max`, tiempos/comandos con `Math.min`, `hintsUsed` con `Math.min`), `incrementDigsRun()`, `incrementPingsRun()`, `incrementFwRulesChanged()`, `setHasSeenOnboarding(seen)`, `saveToLocalStorage()`, `loadFromLocalStorage()` — sin intento de Tauri, directo a `localStorage.getItem/setItem('oh-my-networking-save')`.

### `src/lib/game/scoring.ts`

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number }
```

1 estrella base; 2 si `hintsUsed === 0`; 3 si además `commandCount <= level.maxCommands` (cuando el nivel define `maxCommands`). Sin componente de tiempo — deliberadamente fuera de alcance (ver Decisiones tomadas, punto 4).

### `src/lib/game/levelValidation.ts` (corrección transversal)

Reemplaza `basics01 as unknown as Level` (sin ninguna validación) por `validateLevel(raw: unknown): Level`, un type-guard escrito a mano (sin librería nueva) que valida: `id`/`title` no vacíos, `description` string, `initialState.hosts.*` (name/ip/port/protocol con los tipos correctos), `initialState.firewall.*` (`'allow'|'deny'`), `objectives` no vacío con cada `check.type` en el enum válido (`firewallRule`/`firewallExact`/`commandRan`) y sus campos según el tipo (incluyendo `check.verb` contra el enum de `NetVerb`), `hints` array de strings, `maxCommands` numérico si está presente. Ante cualquier campo inválido, lanza `LevelValidationError` con el id del nivel y el campo exacto en el mensaje (ej. `Invalid level "basics-01": field "initialState.hosts.web.port" must be a number`) — falla ruidosamente en vez de dejar pasar un cast silencioso. Se invoca desde `src/levels/index.ts` en el momento del registro (`registerAllLevels()`), sobre los 8 niveles (4 `basics` + 4 `challenges`).

### `src/lib/game/progression.ts` (regla de desbloqueo)

```ts
export function isChallengeLevel(level: Level): boolean
export function areAllBasicsComplete(allLevels: Level[], progress: Record<string, LevelProgress>): boolean
export function isLevelLocked(level: Level, allLevels: Level[], progress: Record<string, LevelProgress>): boolean
```

Un nivel está bloqueado si y solo si es `challenges-*` y no todos los `basics-*` registrados tienen `progress[id].completed === true`. `LevelSelect.svelte` usa `isLevelLocked` para deshabilitar el botón y mostrar un ícono de candado (🔒) con un texto explicativo en reemplazo de la descripción del nivel.

### Los 4 niveles `challenges-*`

| id | título | tema |
|---|---|---|
| `challenges-01` | Salida a producción | 3 hosts (`web` HTTP, `api` HTTPS, `db` TCP interno) desde firewall vacío — ruleset final exacto de 3 entradas + confirmar acceso con `ping` a los 2 servicios públicos. |
| `challenges-02` | Bomba de tiempo | 1 host, pero firewall inicial invertido con puertos legacy abiertos (panel admin 8080, FTP 21, Telnet 23) y el puerto real bloqueado — 4 reglas a corregir, mezcla de 1 `allow` + 3 `deny`. |
| `challenges-03` | Confianza cero | 4 hosts (2 públicos + 2 internos) con firewall totalmente invertido — el más grande de los 4, fuerza a usar `allow` y `deny` en partes iguales (2 y 2) sobre un ruleset de 4 entradas. |
| `challenges-04` | Onboarding del nuevo servicio | Combina las 3 mecánicas: `dig` para resolver un host nuevo, `fw allow`/`fw deny` para el ruleset final, y `ping` para confirmar — el nivel capstone de la wave. |

Todos usan `firewallExact` (ruleset final exacto) y/o `commandRan` (confirmar con `ping`/`dig`), sin verbos nuevos — mismo motor de 5 verbos del MVP. Cada uno lleva `maxCommands` igual a la longitud de su solución mínima verificada.

### Onboarding

`src/screens/Onboarding.svelte`, mismo patrón visual que la referencia de `oh-my-kube` (carrusel de 3 pantallas con puntos de progreso), contenido propio:

1. **¿Qué es una dirección IP?** — IP vs. nombres de host, por qué existe la resolución de nombres.
2. **¿Qué es un firewall?** — default-deny, `allow`/`deny` nunca se borran (mismo lenguaje que ya usa el spec del MVP).
3. **¿Cómo se juega?** — los 5 comandos `net dig`/`net ping`/`net fw allow`/`net fw deny`/`net fw list`.

Se muestra una sola vez controlado por `playerSave.hasSeenOnboarding` (persistido en `localStorage` en cuanto se completa el carrusel). `src/routes/+page.svelte` carga el save en `onMount` y renderiza el overlay antes que cualquier pantalla de juego mientras el flag esté en `false`.

## Fuera de alcance

- Dashboard visual del estado de red/firewall (dibujar hosts, reglas, topología) — Wave 2.
- Editor de niveles o de configuración en vivo — Wave 3.
- Profundidad de dominio adicional (`traceroute`, DNS recursivo, `Load Balancer` como verbo) — Wave 4, y de todos modos ya excluido explícitamente por el spec del MVP.
- Tauri y cualquier guardado que no sea `localStorage`.
- Tutorial guiado por nivel (tipo `TutorialOverlay`/`LEVEL_TUTORIALS` de `oh-my-kube`) — esta wave solo agrega el onboarding único de bienvenida.
- Pantalla dedicada de galería de logros — se cubre con el badge de contador en `LevelSelect` (ver Decisiones tomadas, punto 6).
- Componente de tiempo/reloj en el scoring — el brief de esta wave no lo pide (ver Decisiones tomadas, punto 4).
- Reglas de firewall borrables, `unlocks` por nivel encadenado, o cualquier cambio al motor de comandos (`dig`/`ping`/`fw allow`/`fw deny`/`fw list` siguen siendo los únicos 5 verbos) — sin cambios de reglas de negocio del MVP.
- Actualizar `docs/Roadmap.md`/`roadmap.ts` del hub `oh-my-devops` — responsabilidad del orquestador de las 4 waves, no de este plan.

## Siguiente paso

Invocar `writing-plans` para generar el plan task-by-task de implementación (TDD por tarea: test → correr → falla → implementar → correr → pasa → commit), cubriendo en orden: extensión de tipos compartidos (`LevelProgress`, `Level.maxCommands`) → `achievements.ts` → `player.ts` (+ `jsdom` en `vitest.config.ts`) → `scoring.ts` → `levelValidation.ts` (+ el fix del cast en `src/levels/index.ts`) → `maxCommands` en los 4 `basics-*.json` existentes → los 4 `challenges-*.json` nuevos + extensión de `levels/index.test.ts` → `progression.ts` → wiring de stats/pistas/`completeLevel` en `game.ts` → UI (`Game.svelte`, `LevelSelect.svelte`, `Onboarding.svelte`, `+page.svelte`) → verificación final (`pnpm test`/`check`/`build`) y actualización del `README.md` del repo.
