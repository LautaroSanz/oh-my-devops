---
tags: [spec, oh-my-monitoring, mvp, fase-6]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-monitoring — MVP (Fase 6 de oh-my-devops)

> [!info] Contexto
> Sexto juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 6 — nodo `monitoring`). Brainstormeado y aprobado el 2026-07-16. A diferencia de Helm/IaC (que sí tienen un CLI real y estable de facto para calcar), monitoring/observability no tiene un CLI universal — cada vendor (Prometheus/Grafana, Datadog, New Relic...) tiene el suyo — así que, mismo criterio que va a aplicar más adelante al nodo `cloud`, se inventa un único CLI ficticio (`mon`) que combina los verbos esenciales del dominio (métricas, alertas, logs) sin atarse a ningún producto real. Aun sin un CLI real que mirar, el MVP se mantiene como interacción de terminal pura — a diferencia de `oh-my-pipeline` (que sí sumó un dashboard visual porque CI/CD tampoco tiene CLI universal), acá el dominio es lo bastante chico (consultar/crear/reconocer) como para no justificar un dashboard nuevo. Se mantiene como juego propio para no romper la decisión de arquitectura polyrepo ya registrada (cada nodo, un repo independiente de portfolio).

## Resumen

MVP walking-skeleton: motor de comandos de un CLI `mon` inventado (`metrics`, `logs`, `alert create`, `alert list`, `ack`) sobre un estado inmutable de métricas fijas, reglas de alerta derivadas y logs fijos. 4 niveles cubren un subconjunto de los conceptos curados en el nodo `monitoring` del hub (`docs/Roadmap.md`/`roadmap.ts` de `oh-my-devops`): Métrica, Alerta (crear + reconocer) y Log como herramienta de diagnóstico. Los conceptos de `Trace`, `Dashboard` y `SLA/SLO` quedan como color temático en la prosa de los niveles, no como comandos jugables — mismo criterio que dejó `Provider`/`Módulo` fuera de `oh-my-iac` y `Repository`/`Template` fuera de `oh-my-helm`.

## Decisiones tomadas

1. **Repo nuevo** `oh-my-monitoring`, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox.
2. **Interacción:** terminal con CLI simulado únicamente — CLI propio `mon` (el dominio no tiene un CLI real universal para calcar), sin dashboard visual nuevo, sin editor de métricas ni de reglas de alerta más allá de su creación.
3. **Grammar de comandos:** 5 verbos — `metrics <name>`, `logs <service>`, `alert create <name> <metric> <threshold>`, `alert list`, `ack <name>`.
4. **Ejecución determinística y síncrona** — mismo criterio que los 5 juegos anteriores: sin timers, sin `Math.random`. El valor de cada métrica es fijo por nivel y nunca cambia mientras se juega — no hay simulación de series de tiempo.
5. **4 niveles:** inspección de una métrica, alerta que dispara al crearse, reconocimiento (`ack`) de esa alerta, diagnóstico con `logs` como capstone.

## Arquitectura

### Stack

Idéntico a `oh-my-helm`/`oh-my-iac`/`oh-my-docker`/`oh-my-pipeline`: SvelteKit 2 + Svelte 5 + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (sin Tauri), paleta Catppuccin Mocha.

### Modelo de estado

```ts
// src/lib/engine/monitoring.ts
export type AlertStatus = 'ok' | 'firing' | 'acked'

export interface AlertRule {
  name: string
  metric: string
  threshold: number
  status: AlertStatus
}

export interface LogLine {
  service: string
  message: string
}

export interface MonitoringState {
  metrics: Record<string, number>       // fijo por nivel, solo lectura — ningún verbo lo modifica
  alerts: Record<string, AlertRule>
  logs: LogLine[]                       // array plano, fijo por nivel, solo lectura
}
```

`metrics` y `logs` vienen fijos desde `initialState` de cada nivel y ningún verbo los modifica — son puramente de lectura. Solo `alerts` cambia con el juego (`alert create` agrega una regla, `ack` cambia su `status`).

### Parser y dispatcher

```ts
export type MonVerb = 'metrics' | 'logs' | 'alertCreate' | 'alertList' | 'ack'

export interface ParsedCommand {
  verb: MonVerb
  name?: string       // métrica (metrics), servicio (logs), o nombre de regla (alertCreate/ack)
  metric?: string     // requerido en alertCreate
  threshold?: number  // requerido en alertCreate
}
```

`alert` es un namespace con dos subcomandos (`create`/`list`), igual de válido gramaticalmente que un verbo de una sola palabra — el parser consume `alert` + el subcomando como un solo token lógico antes de leer el resto de los argumentos.

Reglas de negocio por verbo:
- `metrics <name>`: no muta estado. Error si `name` no existe en el catálogo fijo de métricas del nivel. Si existe, imprime su valor actual.
- `logs <service>`: no muta estado. Filtra las líneas de `logs` cuyo campo `service` coincide exactamente con `<service>` e imprime cada línea que matchea, una por renglón. Si no hay coincidencias no es error — imprime un aviso ("No hay logs para el servicio `<service>`.").
- `alert create <name> <metric> <threshold>`: error si ya existe una regla con ese `name`. Error si `metric` no está en el catálogo de métricas del nivel. Si pasa ambas validaciones, crea la regla con `status` calculado **en el momento de creación**, comparando el valor actual de la métrica contra `threshold`: `firing` si `metrics[metric] > threshold`, si no `ok`. La métrica nunca se vuelve a evaluar después — el `status` de la regla solo puede cambiar por un `ack` posterior, no por releer la métrica.
- `alert list`: no muta estado. Lista todas las reglas existentes (name, metric, threshold, status). Si no hay ninguna, imprime un aviso, no es error.
- `ack <name>`: error si no existe una regla con ese `name`. Error si la regla no está en `firing` (no se puede reconocer algo que ya está `ok` o que ya fue `acked` — mismo criterio que Alertmanager real). Si está en `firing`, pasa su `status` a `acked`. No modifica el valor de la métrica subyacente ni el `threshold` de la regla.

### Terminal

Mismo wiring de `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`, sin cambios estructurales — solo cambia el banner y el import de `executeCommand`.

### Niveles y objetivos

Mismo shape que los juegos anteriores (`Level`, `ObjectiveCheck` discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
type ObjectiveCheck =
  | { type: 'commandRan'; verb: MonVerb; name?: string }
  | { type: 'alertStatus'; name: string; status: AlertStatus }
```

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Inspección de métrica: catálogo con una métrica (por ejemplo `cpu_usage` en un valor alto), sin alertas todavía → `mon metrics cpu_usage` → objetivo: `commandRan{verb: 'metrics', name: 'cpu_usage'}`.
2. `basics-02` — Alerta que dispara: la misma métrica sigue arriba de lo normal → `mon alert create high_cpu cpu_usage 80` (con la métrica ya por encima de 80) → objetivo: `alertStatus{name: 'high_cpu', status: 'firing'}` (falla si el jugador elige un `threshold` que no deje la regla en `firing`).
3. `basics-03` — Reconocer la alerta: la regla `high_cpu` del nivel anterior arranca ya `firing` en el `initialState` (el equipo la vio, pero nadie la reconoció) → `mon ack high_cpu` → objetivo: `alertStatus{name: 'high_cpu', status: 'acked'}`.
4. `basics-04` — Diagnóstico con logs (capstone): una alerta `firing` sobre latencia de un servicio, con la descripción del nivel apuntando en prosa a un servicio sospechoso (`checkout`), y `logs` con líneas de varios servicios → `mon logs checkout` → objetivo: `commandRan{verb: 'logs', name: 'checkout'}`.

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primera métrica",
  "description": "Un servicio nuevo ya está exponiendo métricas. Fijate cuánto está usando de CPU.",
  "initialState": {
    "metrics": { "cpu_usage": 87 },
    "alerts": {},
    "logs": []
  },
  "objectives": [
    { "description": "Consultá el valor de cpu_usage", "check": { "type": "commandRan", "verb": "metrics", "name": "cpu_usage" } }
  ],
  "hints": ["Probá mon metrics cpu_usage"]
}
```

### UI

Selector de nivel simple + panel de objetivos + terminal. Sin dashboard visual nuevo — el estado se ve a través de `mon alert list`/`mon metrics`/`mon logs` en la terminal, mismo criterio minimalista que `oh-my-helm`/`oh-my-iac`.

### Testing

Vitest, mismo patrón: unit tests de `parser.ts`/`simulator.ts` (los 5 verbos + casos de error) y de `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints resuelve el objetivo.

## Fuera de alcance

- `Trace` (tracing distribuido) — queda como color temático en la prosa de los niveles, sin comando ni modelo de datos propio.
- `Dashboard` como pantalla visual — la terminal (`mon metrics`/`alert list`/`logs`) alcanza para este alcance; queda solo como palabra mencionada en la narrativa.
- `SLA`/`SLO` — color temático, sin cálculo real ni comando propio.
- Edición o recálculo en vivo de métricas — vienen fijas por nivel, de solo lectura; no hay simulación de series de tiempo.
- Borrado o edición de reglas de alerta (`alert delete`/`alert update`) — no existen esos verbos en este MVP, solo `create`, `list` y `ack`.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Ejecución con tiempo real — todo síncrono y determinístico, sin `Math.random` ni timers.
- Actualizar `gameUrl`/`gameStatus` del nodo `monitoring` en el hub `oh-my-devops`.

## Siguiente paso

Invocar `writing-plans`, mismo patrón de ~9 tareas que `oh-my-helm` (sin tarea de dashboard, ya que este MVP no tiene uno).
