---
tags: [spec, oh-my-helm, mvp, fase-6]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-helm — MVP (Fase 6 de oh-my-devops)

> [!info] Contexto
> Quinto juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 6 — nodo `helm`). Brainstormeado y aprobado el 2026-07-16. Igual que `oh-my-iac` (Terraform), Helm tiene un CLI real y estable de facto (`install`/`upgrade`/`rollback`/`uninstall`), así que el enfoque es terminal con CLI simulado, mismo patrón que `oh-my-kube`/`oh-my-docker`/`oh-my-iac`. A diferencia de expandir `oh-my-kube`, se mantiene como juego propio para no romper la decisión de arquitectura polyrepo ya registrada (cada nodo, un repo independiente de portfolio).

## Resumen

MVP walking-skeleton: motor de comandos Helm (`install`, `upgrade`, `rollback`, `uninstall`, `list`, `history`) sobre un estado inmutable de releases con historial de revisiones. 4 niveles cubren los conceptos curados en el nodo `helm` del hub (`docs/Roadmap.md`/`roadmap.ts` de `oh-my-devops`): Release, Values (implícito en cada revisión), Rollback y ciclo de vida completo de instalación/desinstalación. El concepto de `Repository` queda como color temático (catálogo de charts ya disponible), no como comando jugable — mismo criterio que dejó `Provider`/`Módulo` fuera de `oh-my-iac`. El concepto de `Template` (values → manifiestos renderizados) tampoco se mecaniza; los `values` se muestran como datos planos en `history`/`list`, no se renderiza YAML.

## Decisiones tomadas

1. **Repo nuevo** `oh-my-helm`, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox.
2. **Interacción:** terminal con CLI simulado únicamente — sin dashboard visual nuevo, sin editor de `values`.
3. **Grammar de comandos:** 6 verbos — `install <release> <chart>`, `upgrade <release> <chart>`, `rollback <release> <revision>`, `uninstall <release>`, `list`, `history <release>`.
4. **Ejecución determinística y síncrona** — mismo criterio que los 4 juegos anteriores: sin timers, sin `Math.random`.
5. **4 niveles:** primera instalación, upgrade, rollback, uninstall.

## Arquitectura

### Stack
Idéntico a `oh-my-iac`/`oh-my-docker`/`oh-my-pipeline`: SvelteKit 2 + Svelte 5 + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (sin Tauri), paleta Catppuccin Mocha.

### Modelo de estado

```ts
// src/lib/engine/releases.ts
type RevisionStatus = 'deployed' | 'superseded'
type ReleaseStatus = 'deployed' | 'uninstalled'

interface Revision {
  number: number
  chart: string                      // "nginx-1.2.0"
  values: Record<string, string>
  status: RevisionStatus
}

interface ReleaseState {
  name: string
  status: ReleaseStatus
  revisions: Revision[]               // historial completo; la última es la vigente si status === 'deployed'
}

interface HelmState {
  releases: Record<string, ReleaseState>
  availableCharts: Record<string, string[]>  // chart name -> versiones disponibles, catálogo fijo por nivel
}
```

El "catálogo" (`availableCharts`) viene fijo desde `initialState` de cada nivel — no hay `repo add` jugable en este MVP.

### Parser y dispatcher

```ts
type HelmVerb = 'install' | 'upgrade' | 'rollback' | 'uninstall' | 'list' | 'history'

interface ParsedCommand {
  verb: HelmVerb
  name?: string      // release; requerido salvo en 'list'
  chart?: string      // requerido en install/upgrade ("chart@version" o "chart" con última versión del catálogo)
  revision?: number   // requerido en rollback
}
```

Reglas de negocio por verbo:
- `install <name> <chart>`: error si el release ya existe con `status: 'deployed'`. Error si `chart` no está en `availableCharts`. Crea el release con `revisions = [{number: 1, chart, values: valores por defecto del chart, status: 'deployed'}]`, `status: 'deployed'`.
- `upgrade <name> <chart>`: error si el release no existe o está `uninstalled` (hay que `install` primero). Error si `chart` no está en `availableCharts`. Agrega una revisión nueva (`number = última + 1`, `chart`, `status: 'deployed'`), marca la revisión anterior como `superseded`.
- `rollback <name> <revision>`: error si el release no existe o está `uninstalled`. Error si la revisión destino no existe en el historial. Crea una revisión **nueva** que copia `chart`/`values` de la revisión destino (`number = última + 1`, `status: 'deployed'`), marca la anterior como `superseded` — el rollback nunca borra historial, siempre avanza hacia adelante (semántica real de Helm).
- `uninstall <name>`: error si no existe o ya está `uninstalled`. Marca `status: 'uninstalled'` en el release; conserva el historial de revisiones intacto para que `history` lo siga mostrando.
- `list`: lista los releases con `status: 'deployed'` (name, chart vigente, número de revisión vigente). No muestra releases `uninstalled`.
- `history <name>`: lista todas las revisiones del release (number, chart, status). Error si el release no existe (independientemente de su status).

### Terminal

Mismo wiring de `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`, sin cambios estructurales — solo cambia el banner y el import de `executeCommand`.

### Niveles y objetivos

Mismo shape que los juegos anteriores (`Level`, `ObjectiveCheck` discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
type ObjectiveCheck =
  | { type: 'releaseStatus'; name: string; status: ReleaseStatus }
  | { type: 'releaseRevision'; name: string; revision: number }
  | { type: 'commandRan'; verb: HelmVerb; name?: string }
```

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Primera instalación: catálogo con un chart disponible, sin releases todavía → `install <name> <chart>` → objetivo: `releaseStatus{status:'deployed'}` + `releaseRevision{revision: 1}`.
2. `basics-02` — Upgrade: release ya `deployed` en revisión 1, nueva versión de chart disponible en el catálogo → `upgrade <name> <chart>` → objetivo: `releaseRevision{revision: 2}`.
3. `basics-03` — Rollback: release en revisión 2 con una versión de chart rota (color narrativo: "esta versión tiene un bug") → `rollback <name> 1` → objetivo: nueva revisión (3) `deployed` con el chart de la revisión 1.
4. `basics-04` — Uninstall: release `deployed` que ya no hace falta → `uninstall <name>` → objetivo: `releaseStatus{status:'uninstalled'}`.

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primer release",
  "description": "Todavía no instalaste nada. Instalá el chart disponible.",
  "initialState": {
    "releases": {},
    "availableCharts": { "nginx": ["1.0.0"] }
  },
  "objectives": [
    { "description": "Instalá nginx como el release 'web'", "check": { "type": "releaseStatus", "name": "web", "status": "deployed" } }
  ],
  "hints": ["Probá helm install web nginx"]
}
```

### UI

Selector de nivel simple + panel de objetivos + terminal. Sin dashboard visual nuevo — el estado se ve a través de `helm list`/`history` en la terminal, mismo criterio minimalista que `oh-my-docker`/`oh-my-iac`.

### Testing

Vitest, mismo patrón: unit tests de `parser.ts`/`simulator.ts` (los 6 verbos + casos de error) y de `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints resuelve el objetivo.

## Fuera de alcance

- `repo add` como comando jugable — catálogo de charts fijo por nivel, sin gestión de repositorios.
- Renderizado de templates (`helm template`) — los `values` se muestran como datos planos, no se renderiza YAML.
- Edición de `values` en vivo — vienen fijos por revisión, definidos en el nivel.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Dashboard visual — la terminal alcanza para este alcance.
- Ejecución con tiempo real — todo síncrono y determinístico.
- Actualizar `gameUrl`/`gameStatus` del nodo `helm` en el hub `oh-my-devops`.

## Siguiente paso

Invocar `writing-plans`, mismo patrón de ~9 tareas que `oh-my-iac` (sin tarea de dashboard, ya que este MVP no tiene uno).
