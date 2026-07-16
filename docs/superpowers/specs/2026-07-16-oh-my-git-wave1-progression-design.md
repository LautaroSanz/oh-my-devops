---
tags: [spec, oh-my-git, wave1-progression]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-git — Wave 1: Progresión y enganche

> [!info] Contexto
> Primera de cuatro oleadas transversales que convierten cada juego de `oh-my-devops` en un producto robusto (Wave 1: progresión/enganche · Wave 2: dashboard visual · Wave 3: editor de configuración en vivo · Wave 4: profundidad de dominio — una oleada a la vez, sobre los 10 juegos). Esta spec cubre **solo** Wave 1 para `oh-my-git`. La referencia concreta de implementación es `oh-my-kube` (`src/lib/gamification/achievements.ts`, `src/lib/stores/player.ts`, `src/lib/game/scoring.ts`, `src/lib/game/objectives.ts`, `src/levels/challenges/`, `src/screens/Onboarding.svelte`) — las categorías de logros/stats ya vienen decididas por el dueño del proyecto; acá solo se ajustan al motor real de `oh-my-git` (grammar `add/commit/branch/checkout/merge/log`, estado `GitState`, sin Tauri).

## Resumen

`oh-my-git` hoy (post-MVP, ver `2026-07-16-oh-my-git-mvp-design.md`) tiene 4 niveles `basics`, cero logros, cero guardado de progreso, cero tutorial y ninguna restricción de desbloqueo — todo nivel es siempre seleccionable. Wave 1 agrega, sin tocar motor de comandos ni terminal:

1. **Logros** (`achievements.ts`): 4 stats de jugador (`commitsCreated`, `branchesCreated`, `mergesRun`, `checkoutsRun`) + 5 logros (primer commit, primera rama, primer merge, todos los niveles completos, 3 estrellas en todos).
2. **Guardado de progreso** (`player.ts`): store `playerSave` persistido directo a `localStorage` — sin Tauri, sin fallback, porque este juego (como los otros 9 no-`kube`) nunca corre embebido.
3. **Puntaje y estrellas** (`scoring.ts`): 1-3 estrellas por nivel, en base a `hintsUsed` + `commandCount` vs. `level.maxCommands` — sin bonus de tiempo, porque el motor es 100% síncrono y no hay timers ni `level.timeLimit`.
4. **4 niveles nuevos `challenges`**: encadenamiento de ramas y merges fast-forward, y un nivel dedicado a navegar entre ramas ya existentes a fuerza de `checkout`.
5. **Desbloqueo por categoría**: los 4 `challenges` quedan bloqueados hasta completar los 4 `basics` — no es el esquema de cadena `unlocks` por nivel de `oh-my-kube`, es más simple: una sola compuerta binaria `basics` → `challenges`.
6. **Onboarding**: overlay de 3 pantallas mostrado una sola vez (`hasSeenOnboarding`), contenido específico de Git (qué es un commit, qué es una rama/merge, cómo se juega).
7. **Corrección transversal**: el cast `as unknown as Level` en `src/levels/index.ts` (señalado como hallazgo no bloqueante en la Fase 6 del roadmap del hub, heredado del template de `oh-my-helm` en los 6 juegos construidos ese día) se reemplaza por un guard de validación en runtime escrito a mano, sin dependencias nuevas.

## Decisiones tomadas

1. **Sin dashboard, sin editor de configuración, sin profundidad de dominio nueva en esta ronda** — eso es Wave 2/3/4. Esta ronda es exclusivamente progresión/enganche.
2. **`PlayerStats` cuenta ejecuciones exitosas del comando, no resultados especiales.** `mergesRun` sube en cualquier `git merge` exitoso — incluso un no-op "Already up to date." — igual que `checkoutsRun` cuenta cualquier `git checkout` exitoso. Es la lectura más simple y consistente con el nombre de la stat ("Run", no "Merges that actually advanced a pointer"); no hace falta distinguir fast-forward real de no-op para efectos de logros.
3. **A diferencia de `oh-my-kube`, todas las stats quedan realmente conectadas.** En la referencia, sólo `totalApplyUsed` se incrementa desde código de producción — `totalPodsCreated`, `totalNamespacesUsed`, `maxReplicasScaled` y `totalSandboxResources` están definidas y usadas en logros pero ningún componente las incrementa fuera de tests. Wave 1 de `oh-my-git` no repite ese gap: las 4 stats se incrementan desde `executeCommand` (store `game.ts`) sobre el verbo correspondiente.
4. **`incrementStat` persiste inmediatamente** (llama a `saveToStorage()` en el momento), a diferencia de `incrementApplyUsed` en `oh-my-kube` (que no guarda hasta el próximo `saveToFile()` de otra acción, porque ahí el costo de I/O real —archivo vía Tauri— justifica batchear). Acá el costo es un `localStorage.setItem` síncrono y barato, así que no hay razón para arriesgar perder un incremento si el jugador cierra la pestaña a mitad de nivel.
5. **Sin `bestTime`/`timeLimit`.** El motor es síncrono y determinístico por diseño (sin timers, sin `Math.random`, ver spec del MVP) — no hay noción de "tiempo real" que medir. `LevelProgress` y `scoring.ts` se recortan respecto a la referencia de `oh-my-kube`: solo `hintsUsed` + `commandCount`/`maxCommands` alimentan estrellas y puntaje.
6. **`Level` gana dos campos nuevos, ambos usados por esta wave:** `category: 'basics' | 'challenges'` (requerido, alimenta el desbloqueo) y `maxCommands?: number` (opcional, alimenta el puntaje de 3 estrellas). Los 4 niveles `basics-0X.json` existentes se actualizan para declarar `"category": "basics"`.
7. **Desbloqueo es una compuerta única, no una cadena por nivel.** `oh-my-kube` desbloquea nivel-por-nivel vía `level.unlocks: string[]` acumulado en `getUnlockedLevels`. Acá no hace falta esa granularidad — con 2 categorías y 4+4 niveles, la regla completa es "¿están completos los 4 `basics`? si sí, los 4 `challenges` están disponibles (sin orden interno forzado); si no, están bloqueados con un ícono de candado". Se implementa en el componente `LevelSelect.svelte`, no en el motor.
8. **Todo merge en los niveles nuevos respeta la restricción fast-forward-only del MVP.** El motor no soporta ramas divergentes (ver `2026-07-16-oh-my-git-mvp-design.md`, corregido en `038fbc3`) — cualquier diseño de nivel con dos ramas hermanas mergeadas por separado a un tercer destino fallaría con "branches have diverged". Los 4 niveles `challenges` se diseñaron y verificaron ejecutando a mano las soluciones contra la lógica real de `simulator.ts` para confirmar que cada merge programado es un fast-forward válido.
9. **El guard de validación vive en el único punto de entrada al registro** (`registerLevel`), no duplicado además en `src/levels/index.ts`. `registerLevel` pasa de aceptar `Level` a aceptar `unknown` y valida internamente vía `assertValidLevel` antes de guardar — así cualquier llamador (JSON de nivel real, o un objeto armado a mano en un test) pasa por el mismo chequeo, y `index.ts` deja de necesitar el cast.
10. **El onboarding es un overlay simple de pantallas fijas** (mismo patrón que `Onboarding.svelte` de `oh-my-kube`), no el sistema de tutorial paso-a-paso ligado a objetivos (`TutorialOverlay.svelte`/`tutorials.ts` de `oh-my-kube`, que engancha con `waitFor: 'objective-N'`/`'command'` dentro de un nivel específico). Ese nivel de detalle es útil en un juego con 30 niveles y mecánicas más ricas; para 8 niveles y 6 verbos alcanza con explicar los conceptos una vez al arrancar.

## Arquitectura

### `src/lib/gamification/achievements.ts` (nuevo)

```ts
export interface PlayerStats {
  commitsCreated: number
  branchesCreated: number
  mergesRun: number
  checkoutsRun: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}
```

5 logros: `first-commit`, `first-branch`, `first-merge` (cada uno, `stats.X >= 1`), `git-graduate` (todos los niveles completos), `perfectionist` (3 estrellas en todos). `checkAchievements(progress, stats, totalLevels): string[]` y `getAllAchievements(): Achievement[]`, sin default para `totalLevels` (a diferencia de `oh-my-kube`, que default-ea a 30 — acá el total es fijo en 8 y siempre se pasa explícito desde `getAllLevels().length`).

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

Store `playerSave` (writable). `updateLevelProgress` fusiona el mejor resultado por nivel (mismo criterio que `oh-my-kube`: máximo de estrellas, mínimo de hints/comandos). `incrementStat(key, amount = 1)` genérico — una sola función para las 4 stats, no 4 funciones casi idénticas. `setHasSeenOnboarding`, `refreshAchievements(totalLevels)`. `saveToStorage()`/`loadFromStorage()` son **síncronas** y van directo a `localStorage` bajo la key `oh-my-git-save` — sin el `try { Tauri } catch { localStorage }` de `oh-my-kube`, porque acá no hay Tauri en absoluto.

### `src/lib/game/scoring.ts` (nuevo)

```ts
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number }
```

1 estrella base; 2 si `hintsUsed === 0`; 3 si además `commandCount <= level.maxCommands` (cuando el nivel declara `maxCommands`). Puntaje con los mismos multiplicadores relativos que `oh-my-kube` (sin hints ×1.5, bajo `maxCommands` ×1.3) pero sin el bonus de `timeLimit` ni el bonus de `difficulty` (este `Level` no tiene ninguno de los dos campos).

### `src/lib/game/levelValidation.ts` (nuevo) — corrige el hallazgo transversal

`assertValidLevel(raw: unknown): Level` valida a mano: `id`/`title` (string no vacío), `description` (string), `category` (`'basics'|'challenges'`), `initialState` completo (`files` con valores de `FileStatus` válidos, `commits` con forma `Commit`, `branches` con valores string, `currentBranch` string no vacío), cada `objectives[].check` según su discriminante (`fileStatus`/`branchExists`/`currentBranch`/`branchHead`/`commandRan`, cada uno con sus campos propios validados y `verb` restringido a los 6 `GitVerb` reales), `hints` (array de strings) y `maxCommands` (number si está presente). Ante cualquier campo inválido, tira `LevelValidationError` nombrando el `id` del nivel (o `"(missing id)"`) y el campo exacto que falló, y además lo loguea con `console.error` antes de tirar. `registerLevel` en `levelManager.ts` pasa a recibir `unknown` y llama `assertValidLevel` antes de guardar — `src/levels/index.ts` deja de castear (`as unknown as Level` desaparece) y pasa los módulos JSON crudos directo a `registerLevel`.

### Niveles nuevos (`src/levels/challenges-0{1..4}.json`)

Los 4 respetan la restricción fast-forward-only (decisión 8) — cada solución fue ejecutada a mano contra la lógica real de `simulator.ts` antes de fijar los `commitId` esperados en los objetivos:

1. **`challenges-01` — "Cadena de ramas"**: crea `feature-a` desde `main`, commitea; crea `feature-b` **desde la punta de `feature-a`** (no desde `main`), commitea; vuelve a `main` y mergea ambas en cadena. Ejercita "múltiples ramas y merges secuenciales" mediante una rama que nace de otra rama, no de `main`.
2. **`challenges-02` — "Cadena de hotfixes"**: 3 incidentes seguidos, cada uno con su propia rama desde `main`, commit, `checkout main` y merge — **antes** de crear la siguiente rama. Mismo tema que 01 pero con el patrón real de trabajo (volver a `main` entre cada rama), más largo (18 comandos vs. 11).
3. **`challenges-03` — "Ida y vuelta"**: 3 ramas ya existen en el `initialState` (`main`, `staging`, `hotfix`, las 3 apuntando al mismo commit) — sin crear ninguna rama nueva, hay que ir y volver entre `staging` y `hotfix` para commitear un archivo en cada una, y terminar parado en `staging`. Sin merges: el foco es exclusivamente la precisión de `checkout` entre ramas múltiples veces.
4. **`challenges-04` — "Lanzamiento completo"**: capstone — combina los 6 verbos (`branch`/`checkout`/`add`/`commit`/`merge`×2/`log`) para integrar dos módulos (`auth`, `billing`) en `main` y cerrar revisando el historial con `git log`.

Cada uno declara `maxCommands` igual a la longitud exacta de su solución de referencia (11, 18, 7, 13) para el bono de 3 estrellas.

### Desbloqueo (`LevelSelect.svelte`)

```ts
const basicsLevels = levels.filter((l) => l.category === 'basics')
const allBasicsComplete = basicsLevels.every((l) => playerSave.levels[l.id]?.completed === true)
const isLocked = (level) => level.category === 'challenges' && !allBasicsComplete
```

Los niveles bloqueados se renderizan con ícono 🔒, `disabled`, y una descripción reemplazada ("Completá todos los niveles básicos para desbloquear") en vez de la descripción real del nivel — spoiler-free. Se agrega además una tira compacta de logros ganados en la cabecera del selector (sin ser un dashboard: es texto/emoji, no gráficos ni layout nuevo — eso es Wave 2).

### Progresión dentro de un nivel (`game.ts`)

`gameState` gana `commandCount`, `hintsUsed`, `hintsRevealed`. `executeCommand` incrementa `commandCount` en cada comando parseado (éxito o error, igual que `oh-my-kube`) y llama `incrementStat` sobre el verbo correspondiente cuando el comando fue exitoso. `revealHint()` entrega el próximo hint sin revelar y cuenta como usado (reemplaza el `<details>` de "ver todas las pistas de una" del MVP — necesario para que `hintsUsed` sea un dato real, no siempre 0). `completeLevel()` calcula el resultado con `calculateScore`, persiste con `updateLevelProgress`, recalcula logros con `refreshAchievements` y guarda con `saveToStorage`.

### Onboarding (`Onboarding.svelte`, nuevo)

3 pantallas fijas en español: qué es un commit, qué es una rama/merge, cómo se juega (con tips: `git log` para ver historial, pistas disponibles, que los niveles `challenges` se desbloquean al completar los básicos). `GameScreen` gana el valor `'onboarding'`; `+page.svelte` llama `loadFromStorage()` al montar y, si `!hasSeenOnboarding`, arranca en esa pantalla — mismo patrón que `oh-my-kube`, sin el `await` (acá `loadFromStorage` es síncrono).

## Fuera de alcance

- Dashboard visual de ningún tipo (Wave 2), editor de configuración en vivo (Wave 3), profundidad de dominio nueva — nuevos verbos, `rebase`, conflictos de merge real, remotos (Wave 4).
- `bestTime`/`timeLimit`/bonus de tiempo en el puntaje — el motor sigue sin timers.
- Merges no fast-forward — sigue sin soportarse; los niveles nuevos están diseñados para nunca necesitarlo.
- Tutorial paso-a-paso enganchado a objetivos dentro de un nivel (como `TutorialOverlay.svelte` de `oh-my-kube`) — el onboarding de esta wave es un overlay de pantallas fijas, una sola vez.
- Pantalla dedicada de logros con detalle/fecha de desbloqueo — Wave 1 solo agrega una tira compacta en el selector de niveles.
- Sandbox mode, modo claro/oscuro, configuración de settings de jugador — no forman parte de esta wave para ningún juego.
- Actualizar `gameUrl`/`gameStatus`/estado de Wave 1 del nodo `git` en el hub `oh-my-devops` — queda para cuando se cierre la ronda completa de los 10 juegos.

## Siguiente paso

Invocar el plan de implementación tarea-por-tarea con TDD (`docs/superpowers/plans/2026-07-16-oh-my-git-wave1-progression-plan.md`), mismo patrón que el plan del MVP: cada tarea con test primero, código completo, verificación, commit.
