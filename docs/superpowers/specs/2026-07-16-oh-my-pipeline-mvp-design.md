---
tags: [spec, oh-my-pipeline, mvp, fase-4]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-pipeline]]"
---

# oh-my-pipeline — MVP (Fase 4 de oh-my-devops)

> [!info] Contexto
> Tercer juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 4). Brainstormeado y aprobado sección por sección el 2026-07-16. Reusa el patrón de motor puro/inmutable ya probado dos veces (`oh-my-kube`, `oh-my-docker`), con una diferencia clave: CI/CD no tiene un CLI imperativo universal como `kubectl`/`docker`, así que el loop de juego se redefine alrededor de disparar y observar la ejecución de un pipeline en vez de crear/borrar recursos.

## Resumen

A diferencia de Kubernetes y Docker, CI/CD no tiene un CLI real universal que simular 1:1 — es más declarativo (se define un pipeline, se dispara con eventos). Se decidió, tras evaluar 3 enfoques de interacción (terminal con CLI simulado, editor de YAML, dashboard visual sin terminal), combinar **terminal + dashboard visual** para el MVP — mismo patrón ya probado en `oh-my-kube` (`Terminal` + `ClusterPanel`). El **editor de pipelines en YAML** (autoría, no solo ejecución) queda fuera de esta iteración: es un paradigma de UI nuevo (edición de texto, parseo, validación) que no existe todavía en el ecosistema y merece su propio ciclo brainstorm → spec → plan una vez que el loop base esté probado.

## Decisiones tomadas

1. **Repo nuevo**, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox — mismo alcance de simplificación deliberada que `oh-my-docker`.
2. **Interacción:** terminal con CLI simulado (`pipeline <verbo>`) + panel visual de stages (dashboard), sin editor de pipelines. El pipeline de cada nivel viene pre-definido en el JSON del nivel, no se autora en el juego.
3. **Grammar de comandos:** 6 verbos — `trigger`, `status`, `logs`, `retry`, `approve`, `cancel`.
4. **Ejecución determinística y síncrona:** `trigger` resuelve todos los stages posibles en un solo comando (sin timers, sin `Math.random`), deteniéndose solo ante un fallo o un gate de aprobación pendiente — mismo criterio de determinismo que `nextContainerName()`/`nextPodSuffix()` en los motores hermanos.
5. **4 niveles** (mismo criterio "esqueleto caminante" que `oh-my-docker`): trigger básico, fallo + retry, aprobación manual, cancelar.

## Arquitectura

### Stack
Idéntico a `oh-my-docker`: SvelteKit 2 + Svelte 5 (runes) + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (SPA, sin Tauri), Vite, `pnpm`, paleta Catppuccin Mocha portada de `oh-my-kube/src/app.css`.

### Modelo de estado

```ts
// src/lib/engine/resources.ts
type StageStatus = 'pending' | 'running' | 'success' | 'failed' | 'waiting-approval' | 'cancelled'

interface Stage {
  name: string
  status: StageStatus
  logs: string[]
  requiresApproval: boolean
  willFailOnce: boolean   // definido por nivel: falla la primera vez que se ejecuta, éxito garantizado al reintentar
}

interface PipelineState {
  stages: Stage[]
}
```

Un único pipeline por nivel (no hay múltiples pipelines ni selección de cuál — mismo criterio de simplicidad que "un solo cluster" en `oh-my-kube` o "sin namespaces" en `oh-my-docker`). Los comandos no necesitan nombrar el pipeline, solo el stage cuando aplica (`logs`/`retry`).

### Parser y dispatcher

Mismo patrón: `parseCommand` exige `pipeline` como primer token, dispatcher `applyCommand` con un handler puro por verbo.

```ts
type PipelineVerb = 'trigger' | 'status' | 'logs' | 'retry' | 'approve' | 'cancel'

interface ParsedCommand {
  verb: PipelineVerb
  stage?: string   // requerido para logs/retry, no aplica a los demás
  flags: Record<string, string | boolean>
  args: string[]
}
```

Reglas de negocio por verbo:
- `trigger`: recorre los stages desde el primero no-`success`. Si un stage tiene `willFailOnce` sin haber sido reintentado aún → queda `failed`, se detiene ahí. Si `requiresApproval` y no fue aprobado → queda `waiting-approval`, se detiene. Si no, `success`, sigue al siguiente stage.
- `status`: no modifica estado, solo devuelve el listado de stages con su status actual (mismo rol que `docker ps`).
- `logs <stage>`: devuelve `stage.logs.join('\n')`. Error si el stage no existe.
- `retry <stage>`: solo válido si `stage.status === 'failed'`. Resetea ese stage y los siguientes a `pending`, marca que ya fue reintentado (para que `willFailOnce` no vuelva a disparar), y re-corre la lógica de `trigger` desde ahí.
- `approve`: solo válido si hay exactamente un stage en `waiting-approval`. Lo marca como aprobado y continúa la ejecución desde ahí (misma lógica que `trigger`).
- `cancel`: marca todos los stages no terminales (`pending`, `running`, `waiting-approval`) como `cancelled`. Error si no hay nada en curso.

### Terminal

Se porta el wiring de `oh-my-kube/src/components/Terminal.svelte` (ya portado una vez a `oh-my-docker`) sin cambios estructurales — solo cambia el banner de bienvenida y el import de `executeCommand`.

### Dashboard

Panel visual nuevo (no existía en `oh-my-docker`): una fila de cajas, una por stage, con color según `status` (gris `pending`, azul `running` — aunque en este MVP síncrono ningún stage queda visualmente en `running` más que instantáneamente, verde `success`, rojo `failed`, amarillo `waiting-approval`, gris oscuro `cancelled`). Reactivo al store `pipelineState`, mismo patrón que `ClusterPanel.svelte` en `oh-my-kube` (componente separado, se suscribe al store, sin lógica propia).

### Niveles y objetivos

Mismo shape que `oh-my-docker` (`Level`, `ObjectiveCheck` como discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
type ObjectiveCheck =
  | { type: 'stageStatus'; stage: string; status: StageStatus }
  | { type: 'pipelineSucceeded' }               // todos los stages en 'success'
  | { type: 'commandRan'; verb: PipelineVerb; stage?: string }

interface Level {
  id: string
  title: string
  description: string
  initialState: PipelineState
  objectives: Objective[]
  hints: string[]
}
```

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Disparar el pipeline: 3 stages (`build`, `test`, `deploy`), ninguno falla, ninguno requiere aprobación → objetivo: `pipelineSucceeded`.
2. `basics-02` — El stage `test` tiene `willFailOnce: true` → falla en el primer `trigger`. Hay que revisar `logs test`, después `retry test` → objetivo: `pipelineSucceeded`.
3. `basics-03` — El stage `deploy` tiene `requiresApproval: true` → el pipeline queda en `waiting-approval` en ese stage tras el `trigger`. Hay que correr `approve` → objetivo: `pipelineSucceeded`.
4. `basics-04` — El `initialState` arranca a mitad de camino: `build` y `test` ya en `success`, `deploy` ya en `waiting-approval` (simula un pipeline disparado en una sesión anterior). La consigna es cancelarlo en vez de aprobarlo → objetivo: `stageStatus{stage: 'deploy', status: 'cancelled'}`. No requiere `trigger` — el comando esperado es directamente `pipeline cancel`.

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primer pipeline",
  "description": "Dispará el pipeline y mirá cómo corre.",
  "initialState": {
    "stages": [
      { "name": "build", "status": "pending", "logs": ["Installing dependencies...", "Build succeeded"], "requiresApproval": false, "willFailOnce": false },
      { "name": "test", "status": "pending", "logs": ["Running test suite...", "42 tests passed"], "requiresApproval": false, "willFailOnce": false },
      { "name": "deploy", "status": "pending", "logs": ["Deploying to production...", "Deploy succeeded"], "requiresApproval": false, "willFailOnce": false }
    ]
  },
  "objectives": [
    { "description": "Hacé que el pipeline termine exitosamente", "check": { "type": "pipelineSucceeded" } }
  ],
  "hints": ["Probá pipeline trigger", "pipeline status para ver el progreso"]
}
```

### UI

Una sola pantalla de juego: selector de nivel simple (4, sin lock/unlock, igual que `oh-my-docker`) + panel de objetivos + dashboard de stages + terminal. Sin Menu/Sandbox/Settings/Onboarding.

### Testing

Vitest, mismo patrón: tests unitarios de `parser.ts`, `simulator.ts` (los 6 verbos + casos de error, incluyendo la secuencia fallo→retry→éxito y pausa→approve→éxito) y `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints realmente resuelve el objetivo (mismo patrón que `src/levels/index.test.ts` en `oh-my-docker`).

## Fuera de alcance

- Editor de pipelines en YAML (autoría) — futura Fase 4.2 o similar, con su propio brainstorm.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Ejecución con tiempo real/ticks — todo es síncrono y determinístico.
- Múltiples pipelines simultáneos o triggers automáticos por eventos (push, PR) — el trigger siempre es manual vía comando.
- Actualizar `gameUrl`/`gameStatus` del nodo `cicd` en el hub `oh-my-devops` (depende de una decisión de deploy, pospuesta).

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación, siguiendo la misma estructura de tareas que `oh-my-docker` (scaffold → engine/parser → simulator → objectives/levelManager → niveles → stores → terminal → dashboard → screens/routing → verificación), con una tarea extra para el componente de dashboard que no tuvo `oh-my-docker`.
