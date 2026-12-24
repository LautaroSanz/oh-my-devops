---
tags: [spec, oh-my-networking, mvp, fase-6]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-networking — MVP (Fase 6 de oh-my-devops)

> [!info] Contexto
> Sexto juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 6 — nodo `networking`, "Networking básico"). Brainstormeado y aprobado el 2026-07-16. A diferencia de Docker/Kubernetes/Helm/Terraform, networking no tiene un único CLI real unificado — pero sí tiene herramientas Unix clásicas y estables (`dig`, `ping`) más el patrón universal de gestión de firewall (`allow`/`deny`/`list`, el mismo vocabulario que usan `ufw`/reglas de `iptables` simplificadas). El MVP agrupa esas herramientas bajo un namespace propio `net`, mismo patrón terminal-only que `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`.

## Resumen

MVP walking-skeleton: motor de comandos `net` (`dig`, `ping`, `fw allow`, `fw deny`, `fw list`) sobre un estado inmutable de hosts (nombre → IP + puerto de servicio) y reglas de firewall (puerto → acción, **default deny**). 4 niveles cubren los conceptos curados en el nodo `networking` del hub (`docs/Roadmap.md`/`roadmap.ts` de `oh-my-devops`): Dirección IP, DNS, Puerto, Firewall — con Protocolo (TCP/UDP) y HTTP/HTTPS como color temático en la salida de los comandos (ej. `web (10.0.0.5) - HTTP tcp/80`), y Load Balancer como color temático únicamente en la descripción de niveles, nunca como verbo — mismo criterio que dejó `Provider`/`Módulo` fuera de `oh-my-iac` y `Repository`/`Template` fuera de `oh-my-helm`.

## Decisiones tomadas

1. **Repo nuevo** `oh-my-networking`, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox.
2. **Interacción:** terminal con CLI simulado únicamente — sin dashboard visual nuevo, sin editor de topología de red.
3. **Grammar de comandos:** 5 verbos — `dig <host>`, `ping <host>`, `fw allow <port>`, `fw deny <port>`, `fw list`.
4. **Ejecución determinística y síncrona** — mismo criterio que los 5 juegos anteriores: sin timers, sin `Math.random`.
5. **4 niveles:** primer `dig`, `ping` bloqueado por firewall default-deny + `fw allow`, revocar una regla `allow` vieja (`fw deny`), combo de mínimo privilegio con 2 hosts verificado contra `fw list`.

## Arquitectura

### Stack
Idéntico a `oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`: SvelteKit 2 + Svelte 5 + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (sin Tauri), paleta Catppuccin Mocha.

### Modelo de estado

```ts
// src/lib/engine/network.ts
export type FirewallAction = 'allow' | 'deny'

export interface HostState {
  name: string
  ip: string
  port: number       // "puerto de servicio" fijo del host — lo que se intenta alcanzar (ej. 80)
  protocol: string    // color temático (ej. "HTTP", "TCP") — no se simula, solo se muestra en la salida
}

export interface NetState {
  hosts: Record<string, HostState>          // nombre -> host
  firewall: Record<string, FirewallAction>  // puerto (como string) -> acción; puertos ausentes = deny (default)
}
```

El firewall es **default-deny**: un puerto sin entrada explícita en `firewall` se trata como `'deny'`. Solo `fw allow`/`fw deny` agregan o sobreescriben una entrada explícita — nunca se borran entradas, mismo criterio de "el estado solo avanza hacia adelante" que usó `oh-my-helm` para el historial de revisiones.

### Parser y dispatcher

```ts
export type NetVerb = 'dig' | 'ping' | 'fwAllow' | 'fwDeny' | 'fwList'

export interface ParsedCommand {
  verb: NetVerb
  host?: string   // requerido en dig/ping
  port?: number   // requerido en fwAllow/fwDeny
}
```

`fw allow`/`fw deny`/`fw list` son subcomandos de un mismo prefijo (`net fw ...`), pero se modelan como 3 verbos distintos a nivel de tipo (`fwAllow`/`fwDeny`/`fwList`) — mismo enfoque plano que usó `oh-my-iac` para sus 6 verbos, sin anidar un segundo discriminated union.

Reglas de negocio por verbo:
- `dig <host>`: no muta estado. Error **"unknown host"** si el host no existe en `hosts`. Si existe, imprime la resolución nombre → IP.
- `ping <host>`: no muta estado. Resuelve el host (mismo chequeo que `dig`, mismo error **"unknown host"** si no existe). Si resuelve, revisa `firewall[String(host.port)]` (default `'deny'` si no hay entrada explícita). Si la acción no es `'allow'`, error distinto **"blocked by firewall"**. Si es `'allow'`, imprime una línea de éxito con el formato `"<name> (<ip>) - <protocol> tcp/<port>: ..."` (color temático de Puerto/Protocolo/HTTP).
- `fw allow <port>`: error si `port` no es un entero. Crea o sobreescribe `firewall[String(port)] = 'allow'`.
- `fw deny <port>`: igual que `fw allow`, con `'deny'`.
- `fw list`: lista las reglas explícitas (`puerto → acción`). Si no hay ninguna, informa que el default es `deny`.

### Terminal

Mismo wiring de `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`, sin cambios estructurales — solo cambia el banner y el import de `executeCommand`.

### Niveles y objetivos

Mismo shape que los juegos anteriores (`Level`, `ObjectiveCheck` discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
type ObjectiveCheck =
  | { type: 'firewallRule'; port: number; action: FirewallAction }
  | { type: 'firewallExact'; rules: Record<string, FirewallAction> }   // el ruleset explícito debe ser exactamente este, ni una entrada de más ni de menos
  | { type: 'commandRan'; verb: NetVerb; host?: string; port?: number }
```

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Primer `dig`: un host conocido (`web`), sin reglas de firewall relevantes todavía → `dig web` → objetivo: `commandRan{verb:'dig', host:'web'}` (el `dig` no muta estado persistente, así que se verifica por el historial de comandos exitosos, igual que hizo `oh-my-iac` para verbos sin efecto de estado).
2. `basics-02` — Bloqueado por el firewall: mismo host `web`, sin reglas explícitas (default deny) → `ping web` falla ("blocked by firewall") → `fw allow 80` → `ping web` reintentado tiene éxito → objetivo: `commandRan{verb:'ping', host:'web'}` (el intento fallido no cuenta porque solo los comandos sin error se agregan al historial).
3. `basics-03` — Revocar una regla vieja: quedó una regla `allow` en un puerto viejo (8080, ex-panel de administración) que ya no se usa — narrativa de endurecimiento de seguridad → `fw deny 8080` → objetivo: `firewallRule{port: 8080, action: 'deny'}`.
4. `basics-04` — Mínimo privilegio: dos hosts (`web` puerto 80 que debe quedar accesible, `db` puerto 5432 que nunca debería estar expuesta) con el firewall inicial invertido (`5432: allow`, `80` ausente) → `fw allow 80` + `fw deny 5432` → objetivo: `firewallExact{rules: {'80':'allow','5432':'deny'}}`, que exige que `fw list` refleje **exactamente** ese ruleset final, ni una regla de más.

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Primera resolución DNS",
  "description": "Necesitás llegar al servidor 'web', pero todavía no sabés su dirección IP. Resolvelo por nombre.",
  "initialState": {
    "hosts": {
      "web": { "name": "web", "ip": "10.0.0.5", "port": 80, "protocol": "HTTP" }
    },
    "firewall": {}
  },
  "objectives": [
    { "description": "Resolvé el host 'web' con dig", "check": { "type": "commandRan", "verb": "dig", "host": "web" } }
  ],
  "hints": ["Probá net dig web"]
}
```

### UI

Selector de nivel simple + panel de objetivos + terminal. Sin dashboard visual nuevo — el estado se ve a través de `net fw list` en la terminal, mismo criterio minimalista que `oh-my-docker`/`oh-my-iac`/`oh-my-helm`.

### Testing

Vitest, mismo patrón: unit tests de `parser.ts`/`simulator.ts` (los 5 verbos + casos de error, incluyendo la distinción "unknown host" vs "blocked by firewall") y de `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints resuelve el objetivo.

## Fuera de alcance

- Topología de red editable o descubrimiento de hosts — el catálogo de hosts viene fijo por nivel en `initialState`, sin comando para agregar hosts.
- `traceroute`, resolución recursiva de DNS, o cualquier otro comando de diagnóstico — solo los 5 verbos listados.
- Concepto de `Load Balancer` como mecánica de comando — queda como color temático en las descripciones de nivel, no como verbo (mismo criterio que dejó `Provider`/`Módulo` fuera de `oh-my-iac` y `Repository`/`Template` fuera de `oh-my-helm`).
- Reglas de firewall que se puedan borrar — solo se agregan o sobreescriben (`allow`/`deny`), el estado nunca vuelve a "sin regla explícita" una vez seteado.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Dashboard visual — la terminal alcanza para este alcance.
- Ejecución con tiempo real — todo síncrono y determinístico.
- Actualizar `gameUrl`/`gameStatus` del nodo `networking` en el hub `oh-my-devops`.

## Siguiente paso

Invocar `writing-plans`, mismo patrón de 9 tareas que `oh-my-helm` (sin tarea de dashboard, ya que este MVP no tiene uno).
