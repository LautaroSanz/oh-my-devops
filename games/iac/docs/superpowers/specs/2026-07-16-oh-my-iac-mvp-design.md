---
tags: [spec, oh-my-iac, mvp, fase-5]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-iac]]"
---

# oh-my-iac — MVP (Fase 5 de oh-my-devops)

> [!info] Contexto
> Cuarto juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 5). Brainstormeado y aprobado el 2026-07-16. A diferencia de `oh-my-pipeline` (CI/CD, sin CLI universal), IaC sí tiene un CLI real y estable de facto — el patrón `plan`/`apply`/`destroy` de Terraform, que hasta competidores como Pulumi calcan — así que el enfoque vuelve a ser terminal con CLI simulado, mismo patrón que `oh-my-kube`/`oh-my-docker`.

## Resumen

MVP walking-skeleton: motor de comandos IaC (`plan`, `apply`, `destroy`, `state`, `show`, `import`) sobre un estado inmutable de recursos, sin archivo de configuración editable (el "desired state" viene fijo por nivel, mismo criterio que dejó afuera el editor de YAML en `oh-my-pipeline`). 4 niveles cubren los conceptos ya curados en el nodo `iac` del hub (`docs/Roadmap.md`/`roadmap.ts` de `oh-my-devops`): declarativo, estado, plan/apply, drift.

## Decisiones tomadas

1. **Repo nuevo**, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox.
2. **Interacción:** terminal con CLI simulado únicamente — sin dashboard visual nuevo (a diferencia de `oh-my-pipeline`) ni editor de archivos de configuración.
3. **Grammar de comandos:** 6 verbos — `plan`, `apply`, `destroy`, `state`, `show`, `import`.
4. **Ejecución determinística y síncrona** — mismo criterio que los 3 juegos anteriores: sin timers, sin `Math.random`.
5. **4 niveles:** primer apply, drift + corrección, destroy, import.

## Arquitectura

### Stack
Idéntico a `oh-my-docker`/`oh-my-pipeline`: SvelteKit 2 + Svelte 5 + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (sin Tauri), paleta Catppuccin Mocha.

### Modelo de estado

```ts
// src/lib/engine/resources.ts
type ResourceStatus = 'planned' | 'applied' | 'drifted' | 'unmanaged'

interface ResourceState {
  type: string                     // "instance", "bucket", "database"
  name: string
  attributes: Record<string, string>
  status: ResourceStatus
  desiredAttributes: Record<string, string>  // lo que la config declara para este recurso
}

interface IacState {
  resources: Record<string, ResourceState>   // key: "type.name"
}
```

El "desired state" vive dentro de cada `ResourceState.desiredAttributes` (fijo desde `initialState` del nivel, no se edita en el juego). `attributes` es lo que el recurso tiene *ahora* — cuando coinciden con `desiredAttributes` el recurso está sincronizado; cuando no, está en `drifted`.

### Parser y dispatcher

```ts
type IacVerb = 'plan' | 'apply' | 'destroy' | 'state' | 'show' | 'import'

interface ParsedCommand {
  verb: IacVerb
  name?: string   // requerido para destroy/show/import, no aplica a plan/apply/state
  flags: Record<string, string | boolean>
  args: string[]
}
```

Reglas de negocio por verbo:
- `plan`: no muta estado. Para cada recurso con `status !== 'applied'` o con `attributes` distintos de `desiredAttributes`, imprime una línea de diff (`+` crear si `planned`/no existe, `~` corregir si `drifted`). No incluye recursos `unmanaged` (esos requieren `import`, no `apply`).
- `apply`: para cada recurso `planned` → crea (`attributes = desiredAttributes`, `status = 'applied'`). Para cada recurso `drifted` → corrige (`attributes = desiredAttributes`, `status = 'applied'`). Recursos `unmanaged` no se tocan. Error si no hay nada para aplicar.
- `destroy <name>`: borra el recurso del estado (deja de existir). Error si el recurso no existe o es `unmanaged` (no se puede destruir algo no gestionado, hay que `import` primero).
- `state`: lista todos los recursos con su status actual (no incluye info de si están drifted en detalle, solo status — para el detalle usar `show`).
- `show <name>`: muestra type/name/attributes/status/desiredAttributes de un recurso. Error si no existe.
- `import <name>`: solo válido si el recurso existe y es `unmanaged`. Lo pasa a `applied` si `attributes` ya coincide con `desiredAttributes`, o a `drifted` si no coincide (el import nunca cambia los `attributes` reales, solo empieza a trackearlo).

### Terminal

Mismo wiring de `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`, sin cambios estructurales — solo cambia el banner y el import de `executeCommand`.

### Niveles y objetivos

Mismo shape que los juegos anteriores (`Level`, `ObjectiveCheck` discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
type ObjectiveCheck =
  | { type: 'resourceStatus'; name: string; status: ResourceStatus }
  | { type: 'allSynced' }        // todos los recursos gestionados están en 'applied' (nada planned/drifted)
  | { type: 'resourceNotExists'; name: string }
  | { type: 'commandRan'; verb: IacVerb; name?: string }
```

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Primer apply: 1-2 recursos en `planned` (aún no existen) → `plan` (ver qué se crearía) → `apply` → objetivo: `allSynced`.
2. `basics-02` — Drift: un recurso ya `applied` pero con `attributes` distintos de `desiredAttributes` (alguien lo cambió a mano) → `plan` muestra el diff, `apply` lo corrige → objetivo: `allSynced`.
3. `basics-03` — Destroy: un recurso `applied` que ya no hace falta → `destroy <name>` → objetivo: `resourceNotExists`.
4. `basics-04` — Import: un recurso `unmanaged` (existe pero no está trackeado) → `import <name>` → objetivo: `resourceStatus{status: 'applied'}` (el nivel se diseña con `attributes` ya coincidentes con `desiredAttributes`, para que el import solo requiera ese único comando).

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primera infraestructura",
  "description": "Todavía no creaste nada. Mirá qué falta y aplicalo.",
  "initialState": {
    "resources": {
      "instance.web": {
        "type": "instance",
        "name": "web",
        "attributes": {},
        "status": "planned",
        "desiredAttributes": { "size": "small", "region": "us-east" }
      }
    }
  },
  "objectives": [
    { "description": "Aplicá la configuración declarada", "check": { "type": "allSynced" } }
  ],
  "hints": ["Probá iac plan", "iac apply"]
}
```

### UI

Selector de nivel simple + panel de objetivos + terminal. Sin dashboard visual nuevo (a diferencia de `oh-my-pipeline`) — el estado se ve a través de `iac state`/`show` en la terminal, mismo criterio minimalista que `oh-my-docker`.

### Testing

Vitest, mismo patrón: unit tests de `parser.ts`/`simulator.ts` (los 6 verbos + errores) y `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints resuelve el objetivo.

## Fuera de alcance

- Editor de archivos de configuración — recursos deseados fijos por nivel.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Dashboard visual (a diferencia de `oh-my-pipeline`) — la terminal alcanza para este alcance.
- Concepto de `Provider`/`Módulo` como mecánica de comando — quedan como color temático en las descripciones de nivel, no como verbos.
- Ejecución con tiempo real — todo síncrono y determinístico.
- Actualizar `gameUrl`/`gameStatus` del nodo `iac` en el hub `oh-my-devops`.

## Siguiente paso

Invocar `writing-plans`, mismo patrón de 9 tareas que `oh-my-docker` (sin tarea de dashboard, ya que este MVP no tiene uno).
