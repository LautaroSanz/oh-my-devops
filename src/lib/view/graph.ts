/**
 * Deriva el grafo de objetos de Docker desde el estado del simulador: nodos,
 * aristas y coordenadas de layout.
 *
 * El punto de este módulo es que cada arista salga del *mecanismo real* de
 * Docker — una referencia explícita de un objeto a otro por nombre, la misma
 * que usa el daemon — y nunca de una heurística de parecido de nombres. Docker
 * tiene la ventaja de que su modelo de objetos ya guarda esas referencias:
 *
 *   contenedor.image        → la imagen de la que salió
 *   contenedor.networks[]   → las redes a las que está enganchado
 *   contenedor.mounts[]     → los volúmenes que montó, y en qué ruta
 *   contenedor.ports[]      → qué puerto del host publicó
 *   composeService.dependsOn → qué servicio tiene que arrancar antes
 *
 * Si la referencia apunta a algo que no existe, la arista **no se dibuja** y el
 * nodo queda marcado como roto. Ese es el punto: un `-v volumen-que-no-existe`
 * o una red mal escrita no producen una flecha optimista, producen un agujero
 * visible.
 *
 * La estructura NO son capas de tráfico como en Kubernetes: Docker es un grafo
 * centrado en el contenedor. Tres bandas:
 *
 *   fila 0  lo que entra al contenedor  → la imagen (su contenido) y el puerto
 *                                         del host (su tráfico)
 *   fila 1  los contenedores
 *   fila 2  los objetos con ciclo de vida propio a los que el contenedor se
 *           engancha y que le sobreviven → redes y volúmenes
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { ComposeService, ContainerState, DockerState } from '../engine/resources'
import { formatUptime } from '../engine/simulator'

export type GraphKind = 'host' | 'image' | 'container' | 'network' | 'volume'

/**
 * Fila lógica de cada kind. El orden dentro de una fila se resuelve por
 * `kind` y después por nombre, así que `host` cae antes que `image` y
 * `network` antes que `volume` — determinístico y estable.
 */
export const ROW = {
  inbound: 0,
  container: 1,
  attached: 2,
} as const

const NODE_W = 152
const NODE_H = 46
const COL_GAP = 20
const ROW_GAP = 64
const PAD = 16

export type GraphRelation = 'from' | 'publish' | 'attached' | 'mount' | 'depends'

export interface GraphNode {
  id: string
  kind: GraphKind
  name: string
  /** Texto secundario: uptime, cantidad de enganches, o la referencia colgada. */
  detail: string
  /** Hay una referencia que apunta a algo inexistente, o dos contenedores se
   *  pelean el mismo puerto del host. Algo que el jugador tiene que arreglar. */
  broken: boolean
  /** El contenedor no comparte ninguna red con ningún otro: no se conocen,
   *  aunque en el dibujo estén al lado. Sólo se marca si hay alguien más. */
  isolated: boolean
  status?: ContainerState['status']
  row: number
  col: number
  x: number
  y: number
  w: number
  h: number
}

export interface GraphEdge {
  id: string
  from: string
  to: string
  relation: GraphRelation
  broken: boolean
  /** Uno de los extremos es un contenedor muerto: la relación existe pero está
   *  fría. Se dibuja tenue, no roja. */
  dim: boolean
  /** Texto sobre la arista. Hoy sólo la ruta de montaje de un volumen, que es
   *  información que no cabe en ninguno de los dos nodos. */
  label?: string
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface DockerGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  viewBox: string
  width: number
  height: number
}

const EMPTY: DockerGraph = { nodes: [], edges: [], viewBox: '0 0 0 0', width: 0, height: 0 }

// ponytail: Map construido con Object.entries en vez de indexar el record
// directo — un contenedor llamado "constructor" resolvería a un miembro de
// Object.prototype con `state.containers[name]`. Mismo bug que ya apareció en
// oh-my-kube.
function toMap<T>(record: Record<string, T> | undefined): Map<string, T> {
  if (typeof record !== 'object' || record === null) return new Map()
  return new Map(Object.entries(record))
}

/** Los niveles se cargan como JSON y se validan de forma superficial, así que
 *  un campo tipado como array puede llegar `undefined` en runtime. */
function asArray<T>(value: T[] | undefined): T[] {
  return Array.isArray(value) ? value : []
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name)
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`
}

interface Draft {
  id: string
  kind: GraphKind
  name: string
  detail: string
  broken: boolean
  isolated: boolean
  status?: ContainerState['status']
  row: number
}

interface Link {
  from: string
  to: string
  relation: GraphRelation
  broken: boolean
  label?: string
}

export function buildGraph(
  state: DockerState | undefined,
  composeServices: ComposeService[] = [],
): DockerGraph {
  // No basta con `!state`: un lookup que resuelve a Object.prototype devuelve
  // algo truthy que no tiene `.containers`.
  if (typeof state !== 'object' || state === null) return EMPTY

  const containerMap = toMap(state.containers)
  const imageMap = toMap(state.images)
  const volumeMap = toMap(state.volumes)
  const networkMap = toMap(state.networks)
  const now = typeof state.time === 'number' ? state.time : 0

  const containers = [...containerMap.values()]
    .filter((c): c is ContainerState => typeof c === 'object' && c !== null && typeof c.name === 'string')
    .sort(byName)

  const drafts: Draft[] = []
  const links: Link[] = []

  // ── Quién está en cada red, para poder decir quién habla con quién ────────
  // Sólo cuentan las redes que existen de verdad: estar en una red inexistente
  // no te conecta con nadie.
  const membersOf = new Map<string, string[]>()
  for (const c of containers) {
    for (const net of asArray(c.networks)) {
      if (!networkMap.has(net)) continue
      const members = membersOf.get(net)
      if (members) members.push(c.name)
      else membersOf.set(net, [c.name])
    }
  }

  /** El mecanismo real de "estos dos se pueden hablar": compartir una red. */
  function neighboursOf(container: ContainerState): Set<string> {
    const found = new Set<string>()
    for (const net of asArray(container.networks)) {
      for (const other of membersOf.get(net) ?? []) {
        if (other !== container.name) found.add(other)
      }
    }
    return found
  }

  // ── Puertos del host: la frontera con el mundo de afuera ─────────────────
  const publishers = new Map<number, { container: string; port: number }[]>()
  for (const c of containers) {
    for (const p of asArray(c.ports)) {
      if (typeof p?.host !== 'number' || typeof p?.container !== 'number') continue
      const list = publishers.get(p.host)
      if (list) list.push({ container: c.name, port: p.container })
      else publishers.set(p.host, [{ container: c.name, port: p.container }])
    }
  }

  for (const host of [...publishers.keys()].sort((a, b) => a - b)) {
    const list = publishers.get(host)!
    // Docker real rechaza el segundo `-p 8080:...` con "port is already
    // allocated". El simulador no lo chequea, así que el grafo es el único
    // lugar donde la colisión se ve.
    const collision = list.length > 1
    drafts.push({
      id: `host/${host}`,
      kind: 'host',
      name: `host:${host}`,
      detail: collision
        ? `colisión: ${list.length} contenedores`
        : `→ :${list[0]!.port}`,
      broken: collision,
      isolated: false,
      row: ROW.inbound,
    })
    for (const entry of list) {
      links.push({
        from: `host/${host}`,
        to: `container/${entry.container}`,
        relation: 'publish',
        broken: collision,
      })
    }
  }

  // ── Imágenes: el molde del que sale cada contenedor ──────────────────────
  const usersOfImage = new Map<string, number>()
  for (const c of containers) {
    if (typeof c.image !== 'string') continue
    usersOfImage.set(c.image, (usersOfImage.get(c.image) ?? 0) + 1)
  }

  for (const [key, img] of [...imageMap.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const id = typeof img?.id === 'string' ? img.id.slice(0, 12) : '<sin id>'
    const users = usersOfImage.get(key) ?? 0
    drafts.push({
      id: `image/${key}`,
      kind: 'image',
      name: key,
      // Una imagen sin contenedores no está rota: es la que `docker rmi` puede
      // borrar sin pelea (nivel advanced-07).
      detail: users === 0 ? `${id} · sin uso` : id,
      broken: false,
      isolated: false,
      row: ROW.inbound,
    })
  }

  // ── Contenedores ─────────────────────────────────────────────────────────
  for (const c of containers) {
    const image = typeof c.image === 'string' ? c.image : ''
    const imageMissing = !imageMap.has(image)
    const badNetwork = asArray(c.networks).find((n) => !networkMap.has(n))
    const badMount = asArray(c.mounts).find((m) => !volumeMap.has(m?.volume))
    const exited = c.status === 'exited'
    const isolated = containers.length > 1 && neighboursOf(c).size === 0

    const elapsed = exited
      ? now - (c.finishedAt ?? c.createdAt ?? 0)
      : now - (c.createdAt ?? 0)
    const uptime = exited
      ? `salió hace ${formatUptime(Math.max(0, elapsed))}`
      : `Up ${formatUptime(Math.max(0, elapsed))}`

    let detail: string
    if (imageMissing) detail = `falta imagen ${image || '<ninguna>'}`
    else if (badNetwork !== undefined) detail = `red '${badNetwork}' no existe`
    else if (badMount !== undefined) detail = `volumen '${badMount.volume}' no existe`
    else detail = isolated ? `${uptime} · aislado` : uptime

    drafts.push({
      id: `container/${c.name}`,
      kind: 'container',
      name: c.name,
      detail,
      broken: imageMissing || badNetwork !== undefined || badMount !== undefined,
      isolated,
      status: exited ? 'exited' : 'running',
      row: ROW.container,
    })

    // Imagen → contenedor. Sin arista si la imagen no está local: eso es
    // exactamente lo que `docker run` rechaza con "Unable to find image".
    if (!imageMissing) {
      links.push({
        from: `image/${image}`,
        to: `container/${c.name}`,
        relation: 'from',
        broken: false,
      })
    }

    for (const net of [...new Set(asArray(c.networks))].sort()) {
      if (!networkMap.has(net)) continue
      links.push({
        from: `container/${c.name}`,
        to: `network/${net}`,
        relation: 'attached',
        broken: false,
      })
    }

    for (const mount of asArray(c.mounts)) {
      if (!volumeMap.has(mount?.volume)) continue
      links.push({
        from: `container/${c.name}`,
        to: `volume/${mount.volume}`,
        relation: 'mount',
        broken: false,
        label: mount.path,
      })
    }
  }

  // ── Redes: el canal compartido. Dos contenedores en la misma red se ven ───
  for (const net of [...networkMap.values()].sort(byName)) {
    if (typeof net?.name !== 'string') continue
    const members = membersOf.get(net.name) ?? []
    drafts.push({
      id: `network/${net.name}`,
      kind: 'network',
      name: net.name,
      detail: members.length === 0 ? 'sin contenedores' : plural(members.length, 'contenedor', 'contenedores'),
      broken: false,
      isolated: false,
      row: ROW.attached,
    })
  }

  // ── Volúmenes: lo que sobrevive a la muerte del contenedor ───────────────
  const mountsPerVolume = new Map<string, number>()
  for (const c of containers) {
    for (const m of asArray(c.mounts)) {
      if (!volumeMap.has(m?.volume)) continue
      mountsPerVolume.set(m.volume, (mountsPerVolume.get(m.volume) ?? 0) + 1)
    }
  }

  for (const vol of [...volumeMap.values()].sort(byName)) {
    if (typeof vol?.name !== 'string') continue
    const mounted = mountsPerVolume.get(vol.name) ?? 0
    drafts.push({
      id: `volume/${vol.name}`,
      kind: 'volume',
      name: vol.name,
      // Un volumen sin contenedor no está roto: es el caso que enseña que los
      // datos siguen ahí después de `docker rm`.
      detail: mounted === 0 ? 'datos sin contenedor' : mounted === 1 ? 'montado' : `montado ×${mounted}`,
      broken: false,
      isolated: false,
      row: ROW.attached,
    })
  }

  // ── dependsOn de compose: el orden de arranque y de baja ─────────────────
  // Es una referencia por nombre de servicio, igual que las demás. La arista
  // sólo existe cuando los dos contenedores están levantados de verdad.
  for (const svc of composeServices) {
    if (typeof svc?.name !== 'string' || !containerMap.has(svc.name)) continue
    for (const dep of [...new Set(asArray(svc.dependsOn))].sort()) {
      if (!containerMap.has(dep) || dep === svc.name) continue
      links.push({
        from: `container/${svc.name}`,
        to: `container/${dep}`,
        relation: 'depends',
        broken: false,
      })
    }
  }

  return layout(drafts, links)
}

/** Asigna columnas y coordenadas, compactando las filas vacías. */
function layout(drafts: Draft[], links: Link[]): DockerGraph {
  const rowsUsed = [...new Set(drafts.map((d) => d.row))].sort((a, b) => a - b)
  const yIndexOf = new Map(rowsUsed.map((row, i) => [row, i]))

  const nodes: GraphNode[] = []
  let maxCols = 0

  for (const row of rowsUsed) {
    const inRow = drafts
      .filter((d) => d.row === row)
      .sort((a, b) => a.kind.localeCompare(b.kind) || byName(a, b))
    maxCols = Math.max(maxCols, inRow.length)

    inRow.forEach((d, col) => {
      nodes.push({
        ...d,
        col,
        x: PAD + col * (NODE_W + COL_GAP),
        y: PAD + yIndexOf.get(row)! * (NODE_H + ROW_GAP),
        w: NODE_W,
        h: NODE_H,
      })
    })
  }

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const edges: GraphEdge[] = []

  for (const link of links) {
    const from = byId.get(link.from)
    const to = byId.get(link.to)
    if (!from || !to) continue

    const dim = from.status === 'exited' || to.status === 'exited'
    const sameRow = from.y === to.y
    const downward = from.y < to.y

    edges.push({
      id: `${link.from}->${link.to}`,
      from: link.from,
      to: link.to,
      relation: link.relation,
      broken: link.broken,
      dim,
      label: link.label,
      x1: from.x + from.w / 2,
      // Una arista dentro de la misma fila (dependsOn entre contenedores) sale
      // y entra por arriba: el componente la dibuja como un salto.
      y1: sameRow ? from.y : downward ? from.y + from.h : from.y,
      x2: to.x + to.w / 2,
      y2: sameRow ? to.y : downward ? to.y : to.y + to.h,
    })
  }

  const width = maxCols === 0 ? 0 : PAD * 2 + maxCols * NODE_W + (maxCols - 1) * COL_GAP
  const height =
    rowsUsed.length === 0 ? 0 : PAD * 2 + rowsUsed.length * NODE_H + (rowsUsed.length - 1) * ROW_GAP

  return { nodes, edges, viewBox: `0 0 ${width} ${height}`, width, height }
}
