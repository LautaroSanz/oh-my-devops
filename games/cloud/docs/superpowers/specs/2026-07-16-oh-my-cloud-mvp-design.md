---
tags: [spec, oh-my-cloud, mvp, fase-6]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-cloud — MVP (Fase 6 de oh-my-devops)

> [!info] Contexto
> Sexto juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 6 — nodo `cloud`). Brainstormeado y aprobado el 2026-07-16. A diferencia de `oh-my-helm`/`oh-my-iac` (que tienen un CLI real y estable de facto para mirror: `install`/`upgrade`/`rollback`/`uninstall`, o `plan`/`apply`/`destroy`), no existe un CLI de nube unificado real — `aws`, `gcloud` y `az` difieren entre sí en cada verbo — así que, igual que se inventó la gramática de juego para `iac`/`helm`, este juego inventa un único CLI `cloud` propio. El enfoque sigue siendo terminal con CLI simulado, mismo patrón que los cinco juegos anteriores.

## Resumen

MVP walking-skeleton: motor de comandos `cloud` (`instance create`, `instance stop`, `instance list`, `storage create`, `iam grant`, `autoscale set`) sobre un estado inmutable de instancias de cómputo, buckets de almacenamiento, grants de IAM y configuración de autoescalado. 4 niveles cubren varios de los conceptos curados en el nodo `cloud` del hub (`docs/Roadmap.md`/`roadmap.ts` de `oh-my-devops`): instancia de cómputo, ahorro de costos apagando instancias, IAM y autoescalado. Región/zona se mecaniza como argumento obligatorio en `instance create` (zona) y en `storage create` (región); `Servicio gestionado` queda como color temático en las descripciones de nivel, no como verbo — mismo criterio que dejó `Provider`/`Módulo` fuera de `oh-my-iac` y `Repository`/`Template` fuera de `oh-my-helm`. `storage create` se mecaniza como comando del motor (con sus propios tests) pero no tiene nivel dedicado en este MVP — mismo criterio que dejó `list`/`history` sin nivel propio en `oh-my-helm` y `state`/`show` sin nivel propio en `oh-my-iac`.

## Decisiones tomadas

1. **Repo nuevo** `oh-my-cloud`, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox.
2. **Interacción:** terminal con CLI simulado únicamente — sin dashboard visual nuevo.
3. **Grammar de comandos:** 6 verbos, gramática propia (no existe un CLI real unificado de nube) — `instance create <name> <zone>`, `instance stop <name>`, `instance list`, `storage create <name> <region>`, `iam grant <principal> <role>`, `autoscale set <min> <max>`.
4. **Ejecución determinística y síncrona** — mismo criterio que los 5 juegos anteriores: sin timers, sin `Math.random`.
5. **4 niveles:** primera instancia, apagar una instancia (ahorro de costos), otorgar un rol IAM, configurar autoescalado.

## Arquitectura

### Stack

Idéntico a `oh-my-helm`/`oh-my-iac`/`oh-my-docker`/`oh-my-pipeline`: SvelteKit 2 + Svelte 5 + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (sin Tauri), paleta Catppuccin Mocha.

### Modelo de estado

```ts
// src/lib/engine/cloud.ts
type InstanceStatus = 'running' | 'stopped'

interface InstanceState {
  name: string
  zone: string
  size: string                         // fijo en 'small' en este MVP, no es una decisión jugable
  status: InstanceStatus
}

interface BucketState {
  name: string
  region: string
}

interface IamGrant {
  principal: string
  role: string
}

interface AutoscaleConfig {
  min: number
  max: number
}

interface CloudState {
  instances: Record<string, InstanceState>
  buckets: Record<string, BucketState>
  iamGrants: IamGrant[]                // lista simple, no hay verbo para revocar en este MVP
  autoscale: AutoscaleConfig | null    // null hasta el primer "autoscale set"
}
```

No existe un verbo `instance delete`/`terminate` en este MVP — una vez creada, una instancia (`running` o `stopped`) reserva su nombre para siempre dentro de la partida; no hay forma de liberarlo. `zone` (instancias) y `region` (buckets) son campos independientes, sin validación cruzada entre sí — el modelo no fuerza que una zona pertenezca a una región concreta.

### Parser y dispatcher

```ts
type CloudVerb =
  | 'instance-create'
  | 'instance-stop'
  | 'instance-list'
  | 'storage-create'
  | 'iam-grant'
  | 'autoscale-set'

interface ParsedCommand {
  verb: CloudVerb
  name?: string        // instancia (instance-create/instance-stop) o bucket (storage-create)
  zone?: string         // instance-create
  region?: string        // storage-create
  principal?: string      // iam-grant
  role?: string             // iam-grant
  min?: number               // autoscale-set
  max?: number                // autoscale-set
}
```

El comando tiene gramática de dos palabras clave por verbo (`cloud <recurso> <acción> ...`, ej. `cloud instance create web us-east1`) — el parser combina el segundo y tercer token (`instance` + `create` → `instance-create`) para resolver el verbo antes de extraer el resto de los argumentos posicionalmente.

Reglas de negocio por verbo:
- `instance create <name> <zone>`: error si falta `name` o `zone`. Error si ya existe una instancia con ese nombre, sin importar su estado (`running` o `stopped` — no hay `delete` para liberar el nombre). Crea la instancia con `size: 'small'` fijo y `status: 'running'`.
- `instance stop <name>`: error si falta `name`. Error si la instancia no existe. Error si ya está `stopped`. Marca `status: 'stopped'`.
- `instance list`: no muta estado. Lista todas las instancias (nombre, zona, tamaño, estado). Si no hay ninguna, informa `"No instances created."`.
- `storage create <name> <region>`: error si falta `name` o `region`. Error si ya existe un bucket con ese nombre. Crea el bucket.
- `iam grant <principal> <role>`: error si falta `principal` o `role`. Error si ese grant exacto (mismo `principal` **y** `role`) ya existe — evita otorgar el mismo rol dos veces. Un mismo `principal` puede recibir varios `role` distintos (se agregan como grants separados). Agrega `{principal, role}` a la lista `iamGrants`.
- `autoscale set <min> <max>`: error si falta `min` o `max`, o si alguno no es un entero válido. Error si `min` o `max` son negativos. Error si `min > max`. Reemplaza `autoscale` con `{min, max}` — sobreescribe cualquier configuración previa sin conservar historial (no hay noción de revisión de autoescalado en este MVP).

### Terminal

Mismo wiring de `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`, sin cambios estructurales — solo cambia el banner y el import de `executeCommand`.

### Niveles y objetivos

Mismo shape que los juegos anteriores (`Level`, `ObjectiveCheck` discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
type ObjectiveCheck =
  | { type: 'instanceStatus'; name: string; status: InstanceStatus }
  | { type: 'iamGrantExists'; principal: string; role: string }
  | { type: 'autoscaleConfig'; min: number; max: number }
  | { type: 'commandRan'; verb: CloudVerb; name?: string }
```

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Primera instancia: sin instancias todavía → `instance create <name> <zone>` → objetivo: `instanceStatus{status:'running'}`.
2. `basics-02` — Ahorro de costos: instancia ya `running` (narrativa: quedó prendida fuera de horario) → `instance stop <name>` → objetivo: `instanceStatus{status:'stopped'}`.
3. `basics-03` — Otorgar acceso: `iamGrants` vacío, narrativa de alguien que se suma al equipo → `iam grant <principal> <role>` → objetivo: `iamGrantExists`.
4. `basics-04` — Autoescalado: `autoscale` en `null`, narrativa de tráfico variable → `autoscale set <min> <max>` → objetivo: `autoscaleConfig{min,max}` con los valores exactos declarados por el nivel.

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primera instancia",
  "description": "Todavía no hay nada corriendo en la nube. Creá tu primera instancia de cómputo.",
  "initialState": {
    "instances": {},
    "buckets": {},
    "iamGrants": [],
    "autoscale": null
  },
  "objectives": [
    { "description": "Creá la instancia 'web' en la zona 'us-east1'", "check": { "type": "instanceStatus", "name": "web", "status": "running" } }
  ],
  "hints": ["Probá cloud instance create web us-east1"]
}
```

### UI

Selector de nivel simple + panel de objetivos + terminal. Sin dashboard visual nuevo — el estado se ve a través de `cloud instance list` en la terminal, mismo criterio minimalista que `oh-my-docker`/`oh-my-iac`/`oh-my-helm`.

### Testing

Vitest, mismo patrón: unit tests de `parser.ts`/`simulator.ts` (los 6 verbos + casos de error) y de `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints resuelve el objetivo.

## Fuera de alcance

- Tamaño (`size`) de instancia como argumento jugable — queda fijo en `'small'`; el campo existe en el estado para reflejar el modelo real, pero no es una decisión del jugador en este MVP.
- Verbo `instance delete`/`terminate` — no se mecaniza; un nombre de instancia usado queda reservado para siempre dentro de la partida.
- Nivel dedicado para `storage create` — el comando existe y está testeado en el motor, pero ningún objetivo de los 4 niveles lo requiere todavía.
- Validación cruzada entre `zone` y `region` (que una zona pertenezca a una región concreta) — son campos independientes por simplicidad.
- Revocar un grant de IAM, o listar/mostrar grants por comando — la lista de grants solo crece en este MVP.
- Historial/revisiones de configuración de autoescalado — `autoscale set` siempre sobreescribe el valor vigente.
- `Servicio gestionado` como mecánica de comando — queda como color temático en las descripciones de nivel.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Dashboard visual — la terminal alcanza para este alcance.
- Ejecución con tiempo real — todo síncrono y determinístico.
- Actualizar `gameUrl`/`gameStatus` del nodo `cloud` en el hub `oh-my-devops`.

## Siguiente paso

Invocar `writing-plans`, mismo patrón de 9 tareas que `oh-my-helm` (sin tarea de dashboard, ya que este MVP no tiene uno).
