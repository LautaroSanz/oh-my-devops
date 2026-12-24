---
tags: [spec, oh-my-docker, mvp, fase-3]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-docker]]"
---

# oh-my-docker — MVP (Fase 3 de oh-my-devops)

> [!info] Contexto
> Segundo juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 3). Brainstormeado y aprobado sección por sección el 2026-07-16. Reusa patrones ya probados en `oh-my-kube` (repo hermano, mismo ecosistema polyrepo) en vez de diseñar desde cero.

## Resumen

`oh-my-docker` completo (motor + terminal + ~30 niveles + tutorial guiado + logros + sandbox + Tauri) es del mismo tamaño que `oh-my-kube` entero — demasiado grande para un solo ciclo spec → plan → implementación. Esta spec cubre únicamente el **MVP**: un "esqueleto caminante" que valida el loop central (parsear un comando Docker → simular sobre estado inmutable → chequear objetivo) con el mínimo de capas de producto alrededor. Todo lo demás queda explícitamente fuera de alcance para iterar después, una vez que el loop central esté probado.

## Decisiones tomadas

1. **Repo nuevo, no extensión de `oh-my-kube`.** Sigue el patrón polyrepo ya establecido (`docs/Decisiones/2026-07-10-naming-y-estructura.md` en `oh-my-devops`) — cada juego es un repo independiente.
2. **Scaffold nuevo y mínimo, se porta a mano solo lo necesario de `oh-my-kube`** (no se clona el repo entero, no se extrae un paquete compartido). Se portan explícitamente: el patrón de motor (reducer puro e inmutable), el wiring de `Terminal.svelte` con xterm.js, la forma de `Level`/`ObjectiveCheck`, y las variables CSS Catppuccin Mocha de `app.css`. Todo lo demás (Tauri, logros, tutorial, sandbox, `ClusterViewSketch`, `player.ts`/guardado) no se porta.
3. **Solo web, sin Tauri, para el MVP.** `oh-my-kube` ya demostró (Fase 1 de `oh-my-devops`) que el mismo código corre igual como app Tauri o como SPA web sin cambios — así que Tauri se puede sumar después sin rediseñar nada. Empezar sin él reduce superficie (sin `src-tauri/`, sin `@tauri-apps/plugin-fs`).
4. **Grammar de comandos acotada a contenedores:** `docker run`, `ps`, `stop`, `rm`, `logs`, `images`. Sin `docker build`/Dockerfile, sin `docker-compose`, sin redes ni volúmenes — mismo nivel de acotación que la categoría "basics" de `oh-my-kube` (pods sueltos, sin Deployments/Services todavía).
5. **Sin persistencia de progreso.** Los 4 niveles del MVP se muestran todos disponibles desde un selector simple; no hay guardado entre sesiones, no hay `unlocks`/gráfico de desbloqueo. Esto es una simplificación deliberada del MVP, no una decisión permanente — se reconsidera si se agregan más niveles en una fase posterior.
6. **Sin tutorial guiado, logros, ni sandbox.** Quedan fuera de esta iteración explícitamente (ver "Fuera de alcance").

## Arquitectura

### Stack
SvelteKit 2 + Svelte 5 (runes) + TypeScript + Vitest, build con `adapter-static` (SPA, `fallback: index.html`), Vite, `pnpm`. Sin CSS framework — variables CSS Catppuccin Mocha portadas de `oh-my-kube/src/app.css`.

### Modelo de estado (motor)

Un único árbol de estado inmutable, sin namespaces (a diferencia de Kubernetes, Docker no los tiene a este nivel):

```ts
// src/lib/engine/resources.ts
interface DockerState {
  images: Record<string, ImageState>       // key: "nginx:latest"
  containers: Record<string, ContainerState> // key: nombre del contenedor
}

interface ImageState {
  name: string   // "nginx"
  tag: string    // "latest"
  id: string     // hash corto simulado, ej. "a1b2c3d4e5f6"
}

interface ContainerState {
  name: string
  image: string              // "nginx:latest"
  status: 'running' | 'exited'
  logs: string[]              // líneas de log pre-escritas por nivel, no generadas dinámicamente
}
```

Sin simulación de build ni de pull de red: las imágenes de cada nivel vienen pre-cargadas en `initialState`, igual que `oh-my-kube` pre-carga los namespaces `default`/`kube-system`.

### Parser y dispatcher

Mismo patrón que `oh-my-kube/src/lib/engine/parser.ts` + `simulator.ts`:

```ts
// src/lib/engine/resources.ts
interface ParsedCommand {
  verb: 'run' | 'ps' | 'stop' | 'rm' | 'logs' | 'images'
  name?: string        // nombre de contenedor (stop/rm/logs) o --name en run
  image?: string        // "nginx" o "nginx:latest" (solo run)
  flags: Record<string, string | boolean>
  args: string[]
}

// src/lib/engine/parser.ts
function parseCommand(input: string): ParsedCommand | null
// tokeniza input, exige que el primer token sea literalmente "docker"
// (devuelve null si no — eso es lo que produce "command not found" en la terminal)

// src/lib/engine/simulator.ts
interface CommandResult { state: DockerState; output: string; error?: boolean; clear?: boolean }
function applyCommand(state: DockerState, cmd: ParsedCommand): CommandResult
// switch por verbo, cada handler es función pura (state, ...) => CommandResult
// nunca muta — usa spread inmutable, igual que updateNamespace() en oh-my-kube
```

Reglas de negocio por verbo (mínimas, con errores reales de Docker donde corresponde):
- `run`: si la imagen no existe en `state.images`, error `"Unable to find image '<img>' locally"`. Si existe, crea el contenedor con `status: 'running'`.
- `ps`: lista contenedores `running` (default) o todos con `-a`.
- `stop`: pone `status: 'exited'`. Error si el contenedor no existe.
- `rm`: borra el contenedor del estado. Error `"Error: You cannot remove a running container... Use -f"` si sigue `running`.
- `logs`: devuelve `container.logs.join('\n')`. Error si no existe.
- `images`: lista `state.images`.

### Terminal

Se porta el wiring de `oh-my-kube/src/components/Terminal.svelte` casi sin cambios: xterm.js + `FitAddon`, line-editor hand-rolled sobre `term.onKey` (Enter, Backspace, flechas para historial), sin PTY real. Solo cambia el texto del banner de bienvenida y el import de `executeCommand` (ahora del store de este repo). Mismo método expuesto `typeCommand()` para uso futuro de un tutorial (aunque el tutorial en sí no se implementa en este MVP).

### Niveles y objetivos

Mismo shape que `oh-my-kube/src/lib/game/objectives.ts`, sin `unlocks`:

```ts
// src/lib/game/objectives.ts
interface Level {
  id: string
  title: string
  description: string
  initialState: DockerState
  objectives: Objective[]
  hints: string[]
}
interface Objective { description: string; check: ObjectiveCheck }
type ObjectiveCheck =
  | { type: 'containerRunning'; name: string }
  | { type: 'containerNotExists'; name: string }
  | { type: 'containerCount'; status?: 'running' | 'exited'; count: number }
  | { type: 'imageExists'; name: string }
  | { type: 'commandRan'; verb: ParsedCommand['verb']; name?: string }
```

`commandRan` chequea contra el `commandHistory: string[]` que ya mantiene el store de comandos (mismo campo que `oh-my-kube/src/lib/stores/game.ts` usa para historial de terminal) — busca si algún comando parseado con ese verbo (y, si se especifica, ese nombre de contenedor) fue ejecutado con éxito. Es el único check del MVP que no mira el estado final sino la lista de comandos corridos, porque `docker logs` no cambia el `DockerState` — solo imprime output.

`checkObjective()`/`checkAllObjectives()` — funciones puras, re-evaluadas contra el `DockerState` vivo después de cada comando, igual que en `oh-my-kube`.

4 niveles en `src/levels/basics-0{1..4}.json`, registrados en `src/levels/index.ts` (sin categorías/subcarpetas, dado el tamaño del MVP):

1. `basics-01` — Tu primer contenedor (`docker run`) → objetivo: `containerRunning name=web`
2. `basics-02` — Listar contenedores (`docker ps`, con un contenedor ya corriendo en `initialState` más uno para correr) → objetivo: `containerCount status=running count=2`
3. `basics-03` — Parar y borrar (`docker stop` + `docker rm`) → objetivo: `containerNotExists name=web`
4. `basics-04` — Ver logs (`docker logs`, contenedor pre-cargado con 2-3 líneas de log ya escritas) → objetivo: `commandRan verb=logs name=web`

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primer contenedor",
  "description": "Corré un contenedor a partir de la imagen nginx que ya está disponible.",
  "initialState": {
    "images": { "nginx:latest": { "name": "nginx", "tag": "latest", "id": "a1b2c3d4e5f6" } },
    "containers": {}
  },
  "objectives": [
    { "description": "Corré un contenedor llamado 'web' con la imagen nginx", "check": { "type": "containerRunning", "name": "web" } }
  ],
  "hints": ["Probá docker run", "Usá --name para ponerle nombre", "docker run --name web -d nginx"]
}
```

### UI

Una sola pantalla de juego, sin Menu/Sandbox/Settings/Onboarding: selector de nivel simple (lista de 4, sin lock/unlock) + panel de objetivos (checklist que se actualiza en vivo) + terminal, layout grid igual a `oh-my-kube/src/screens/Game.svelte` (panel arriba, terminal abajo, sin `ResizeHandle` para simplificar). Sin visualización de "cluster" tipo `ClusterView`/`ClusterViewSketch` — el estado se ve reflejado únicamente a través del output de la terminal y el panel de objetivos (posible adición futura, no MVP).

### Testing

Vitest, mismo patrón que `oh-my-kube`: tests unitarios de `parser.ts`, `simulator.ts` (todos los verbos + casos de error) y `objectives.ts`/`levelManager.ts` (registro de niveles + chequeo de objetivos). Sin tests de componentes Svelte, sin e2e — mismo criterio que el repo hermano.

## Fuera de alcance

- Tauri (empaquetado desktop) — se agrega en una fase posterior si hace falta, sin requerir rediseño (patrón ya validado en `oh-my-kube`).
- Tutorial guiado (`TutorialOverlay`), logros (`achievements.ts`), modo sandbox, guardado de progreso (`player.ts`, localStorage).
- `docker build`/Dockerfile, `docker-compose`, redes, volúmenes.
- Visualización tipo `ClusterView`/`ClusterViewSketch`.
- Onboarding/carrusel de bienvenida.
- Cualquier actualización de `gameUrl`/`gameStatus` del nodo `docker` en el hub `oh-my-devops` (eso depende de deploy, que sigue pospuesto según Fase 1/Fase N del roadmap).

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación: scaffold del proyecto → motor (parser + simulator + tipos) → niveles + objectives → terminal + UI mínima → verificación.
