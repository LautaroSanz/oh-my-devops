# Arquitectura de oh-my-kube

Documento para la persona que va a tocar el código en seis meses y ya no se
acuerda por qué está así.

## La decisión que ordena todo

**El motor no sabe que existe Svelte.** `lib/engine/` y `lib/view/` son funciones
puras: reciben estado, devuelven estado nuevo. No importan stores, no tocan el
DOM, no tienen efectos.

```
comando (string)
   │
   ▼
lib/engine/parser.ts ──────► ParsedCommand | null
   │
   ▼
lib/engine/simulator.ts ───► CommandResult { state, output, error? }
   │                          (estado nuevo, nunca mutado)
   ▼
lib/stores/cluster.ts ─────► clusterState.set(result.state)
   │
   ├──► lib/view/topology.ts ──► grafo (nodos + aristas + layout)
   └──► lib/game/objectives.ts ─► ¿se cumplió el objetivo del nivel?
```

La consecuencia práctica: el 90% de la lógica se testea llamando funciones con
objetos literales, sin montar un componente ni simular un click. De ahí salen los
382 tests. Cuando algo se puede testear así, va al motor; cuando necesita el DOM,
es porque es presentación y va a un componente.

**Regla de oro para cambios:** si te encontrás importando un store dentro de
`lib/engine/` o `lib/view/`, la abstracción se rompió. Pasá el dato como
argumento.

## Las capas

| Capa | Responsabilidad | Muta estado |
|---|---|:---:|
| `lib/engine/` | Parsear comandos, transformar el cluster, formatear salida estilo `kubectl` | no |
| `lib/view/` | Derivar representaciones visuales del estado (hoy: el grafo de topología) | no |
| `lib/game/` | Niveles, objetivos, scoring, reglas de desbloqueo | no |
| `lib/gamification/` | Logros y estadísticas acumuladas | no |
| `lib/stores/` | Estado reactivo de Svelte, persistencia del save | **sí** |
| `components/` · `screens/` | Presentación e interacción | — |

`lib/stores/` es la única capa donde vive la mutación, y está concentrada en tres
archivos (`cluster.ts`, `game.ts`, `player.ts`). Todo lo de arriba es puro.

## El estado del cluster

`ClusterState` (en `lib/engine/resources.ts`) es un árbol plano de records
indexados por nombre, agrupados por namespace:

```ts
ClusterState {
  namespaces: Record<string, NamespaceState>   // 15 tipos de recurso cada uno
  currentNamespace: string
  time: number        // reloj simulado, en ms
}
```

Dos detalles que importan:

**El reloj es simulado.** `time` avanza con los comandos, no con el reloj de
pared. Por eso las edades que muestra `kubectl get pods` (`2m`, `1h`) son
consistentes y reproducibles: un test puede afirmar que un pod tiene exactamente
5 minutos.

**Indexar records es un riesgo.** `ns.services[nombre]` resuelve a miembros de
`Object.prototype` si el nombre es `constructor` o `toString`. En `lib/view/`
esto se evita construyendo un `Map` con `Object.entries()`. Si agregás un lookup
por nombre provisto por el jugador, hacé lo mismo — este bug ya apareció una vez
en un repo hermano del ecosistema.

## Cómo funciona un nivel

Los niveles son JSON declarativo en `src/levels/<tier>/<tier>-NN.json`. Un nivel
describe el estado inicial y los objetivos, nunca la solución:

```jsonc
{
  "id": "workloads-02",
  "title": "Scale Up",
  "category": "workloads",
  "initialState": { /* el cluster con el que arrancás */ },
  "objectives": [ /* condiciones sobre el estado final */ ]
}
```

`lib/game/objectives.ts` evalúa los objetivos contra el estado del cluster
después de cada comando. Como son condiciones sobre el *estado* y no sobre los
*comandos tipeados*, cualquier camino que llegue al estado pedido resuelve el
nivel.

`levelSolvability.test.ts` verifica que todos los niveles registrados sean
alcanzables — es la red que evita publicar un nivel imposible.

### Agregar un tipo de recurso

1. El tipo en `lib/engine/resources.ts` y su record en `NamespaceState`.
2. El manejo del verbo en `lib/engine/simulator.ts`.
3. El formato de salida en el módulo `*Format.ts` que corresponda (la salida
   tiene que calcar la de `kubectl`, columnas incluidas).
4. Si tiene relaciones con otros recursos, el nodo y las aristas en
   `lib/view/topology.ts` — **con el mecanismo real**, no con heurísticas de
   nombre (ver abajo).
5. Tests de las tres cosas: parseo, transformación de estado, formato.

## La vista de topología

`lib/view/topology.ts` deriva un grafo del `NamespaceState`. Existe por un motivo
concreto: la vista anterior (`ClusterViewSketch`) enlazaba Deployments con Pods
por **prefijo de nombre** (`pod.name.startsWith(deploy.name + '-')`), que dibuja
la flecha incluso cuando el selector está mal. Enseñaba un modelo mental
incorrecto de Kubernetes.

Ahora todas las aristas salen del mecanismo real:

| Relación | Mecanismo | Se rompe cuando |
|---|---|---|
| Deployment/StatefulSet/DaemonSet → Pod | `selector` vs `pod.labels` | el selector no matchea, o hay menos pods listos que réplicas |
| Service → Pod | `selector` vs `pod.labels` | ningún pod matchea → **sin endpoints** |
| Ingress → Service | `serviceName` | el Service no existe |
| HPA → Deployment | `targetName` | el target no existe |
| NetworkPolicy → Pod | `podSelector` vs `pod.labels` | no cubre ningún pod |

Un nodo o arista `broken` se dibuja punteado y en rojo. Eso convierte el fallo
silencioso más común de Kubernetes — un selector desalineado — en algo visible de
un vistazo.

Un selector vacío **no matchea nada** a propósito. En Kubernetes real es un caso
especial (endpoints manuales), pero "no matchea nada" es la señal honesta y evita
que un selector vacío parezca matchear todo.

## Persistencia

`lib/stores/player.ts` guarda el progreso. Bajo Tauri escribe al filesystem; en
el navegador cae a `localStorage`. La app no ramifica: la detección está
encapsulada en el store.

Todo save que entra pasa por `mergeWithDefaults()` / `sanitizeSettings()`, que
valida campo por campo contra una whitelist. Un save viejo, corrupto o editado a
mano no puede meter valores inválidos en el estado. **Si agregás un setting,
agregalo también al sanitizador** — si no, se descarta en silencio al cargar.

## Limitaciones conocidas

Deliberadas, no olvidos:

- **Los niveles JSON se castean con `as unknown as Level`**, sin validación de
  esquema en runtime. Heredado del template original del ecosistema. Los niveles
  son contenido propio y versionado, así que el riesgo real es bajo, pero un
  nivel mal formado falla en runtime en vez de en el build.
- **No hay PersistentVolumes, PVCs ni StorageClasses.** Es el gap más grande
  contra el temario del CKA (10% del examen). Candidato a Wave 3 — ver
  `docs/Especializacion.md` en el hub.
- **No hay nodos.** El cluster no modela scheduling: no hay taints, tolerations
  ni affinity. Eso se aprende rompiendo un cluster real, no en un simulador.
- **ConfigMaps y Secrets no se conectan a los Pods en la topología.** El motor no
  modela `volumeMounts` ni `envFrom`, así que no hay arista honesta que dibujar.
- **No hay `rollout`.** Los Deployments no llevan historial de revisiones, así que
  no hay `rollout undo`. El historial de revisiones se enseña en `oh-my-helm`.
