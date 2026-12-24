/**
 * Deriva el diagrama de red del estado del simulador: subredes como
 * contenedores, hosts adentro, rutas dirigidas entre subredes y CNAMEs entre
 * hosts.
 *
 * La regla del módulo es que cada arista salga del *mecanismo real* del motor y
 * nunca del parecido entre nombres. Acá el riesgo concreto es el CNAME: en los
 * niveles hay pares como `portal` / `portal-srv` y `app` / `app-lb`, así que
 * enlazar por prefijo de nombre dibujaría el alias correcto por casualidad y
 * seguiría dibujándolo cuando el `cname` tiene un typo — justo el error que
 * `advanced-06` viene a enseñar. La única fuente de una arista de alias es el
 * campo `cname`, resuelto contra la clave del record `hosts`, que es lo que el
 * motor resuelve y lo que el jugador escribe.
 *
 * Lo mismo con la alcanzabilidad: no se recalcula acá. Se le pregunta al motor
 * (`isHostReachable`, `isRouteReachable`, `shortestSubnetPath`), así la vista
 * no puede contradecir a la terminal.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { FirewallAction, HostState, NetState } from '../engine/network'
import {
  OPERATOR_SUBNET,
  hasRoute,
  isHostReachable,
  isRouteReachable,
  shortestSubnetPath,
  winningScopedRule,
} from '../engine/simulator'

export { OPERATOR_SUBNET }

/** Una subred: la del operador, una declarada en el nivel, o un nombre que
 *  alguien referenció sin declarar. */
export type ZoneKind = 'operator' | 'subnet' | 'undeclared'

/**
 * Cómo llega (o no) el tráfico del operador al host.
 * - `local`: el host no declara subred, o declara la del operador — no hace
 *   falta ruta.
 * - `routed`: hay ruta directa operador → subred, que es lo que exige `ping`.
 * - `indirect`: `traceroute` encuentra un camino de varios saltos, pero `ping`
 *   falla porque el motor sólo mira la ruta directa. Ver limitaciones en
 *   `docs/arquitectura.md`.
 * - `no-route`: no hay ningún camino.
 */
export type HostReach = 'local' | 'routed' | 'indirect' | 'no-route'

export type FirewallSource = 'scoped' | 'flat' | 'default'

export interface HostFirewall {
  action: FirewallAction
  source: FirewallSource
  /** La regla que decide, escrita como la leería el jugador. */
  label: string
}

export type AliasStatus = 'ok' | 'dangling' | 'cycle'

export interface AliasInfo {
  /** El nombre al que apunta el `cname` de este host. */
  target: string
  status: AliasStatus
  /** Cadena completa, desde este host hasta el final o hasta el eslabón roto. */
  chain: string[]
  /** IP del host terminal, cuando la cadena resuelve. */
  resolvesTo?: string
}

export interface TopologyHost {
  id: string
  /** La clave del record `hosts`: lo que el motor resuelve y el jugador escribe. */
  key: string
  ip: string
  port: number
  protocol: string
  zoneId: string
  reach: HostReach
  /** Veredicto del motor: `isHostReachable`. */
  reachable: boolean
  /** Error de configuración que el jugador debería arreglar (no es lo mismo que
   *  ser inalcanzable a propósito). */
  broken: boolean
  /** Por qué no llega el tráfico, o `alcanzable`. */
  detail: string
  alias?: AliasInfo
  firewall: HostFirewall
  /** Camino de subredes que imprimiría `traceroute`. */
  path: string[]
  /** Aristas de ruta que forman ese camino, para poder resaltarlo. */
  pathEdgeIds: string[]
  x: number
  y: number
  w: number
  h: number
}

export interface TopologyZone {
  id: string
  name: string
  kind: ZoneKind
  /** Está declarada en `subnets` (o es la del operador). */
  declared: boolean
  /** Saltos desde el operador según el grafo de rutas. `undefined` = sin camino. */
  hop?: number
  /** Hay ruta directa desde el operador, que es lo que exige `ping`. */
  directRoute: boolean
  hostIds: string[]
  row: number
  x: number
  y: number
  w: number
  h: number
}

export interface RouteEdge {
  id: string
  from: string
  to: string
  /** Existen las dos rutas, ida y vuelta. Una sola es tráfico de un solo sentido. */
  bidirectional: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface AliasEdge {
  id: string
  from: string
  to: string
  /** La cadena de alias vuelve sobre sí misma: en DNS real es un error. */
  broken: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface Topology {
  zones: TopologyZone[]
  hosts: TopologyHost[]
  routes: RouteEdge[]
  aliases: AliasEdge[]
  viewBox: string
  width: number
  height: number
}

// ── Geometría ────────────────────────────────────────────────────────────────
const HOST_W = 152
const HOST_H = 52
const HOST_GAP = 10
const HOSTS_PER_ROW = 3
const ZONE_PAD = 12
const ZONE_HEADER_H = 24
const ZONE_MIN_W = 172
const ZONE_EMPTY_H = 22
const ZONE_GAP_X = 44
const ROW_GAP_Y = 74
const CANVAS_PAD = 18

const EMPTY: Topology = {
  zones: [], hosts: [], routes: [], aliases: [],
  viewBox: '0 0 0 0', width: 0, height: 0,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Map en vez de indexar el record: un host llamado `constructor` resolvería a
 *  un miembro heredado de `Object.prototype` con `state.hosts[name]`. */
function toMap<T>(record: Record<string, T>): Map<string, T> {
  return new Map(Object.entries(record))
}

/** Sólo los hosts que el motor podría usar de verdad. Un nivel a medio escribir
 *  puede traer una entrada sin ip o sin puerto; dibujarla mentiría. */
function usableHosts(record: Record<string, HostState>): Map<string, HostState> {
  const result = new Map<string, HostState>()
  for (const [key, host] of Object.entries(record)) {
    if (!isRecord(host)) continue
    if (typeof host.ip !== 'string' || typeof host.protocol !== 'string') continue
    if (typeof host.port !== 'number') continue
    result.set(key, host as HostState)
  }
  return result
}

function byName(a: string, b: string): number {
  return a.localeCompare(b)
}

/**
 * Un estado usable: cada campo puede faltar o venir con el tipo equivocado si el
 * estado salió de un JSON de nivel a medio escribir o de un miembro heredado de
 * `Object.prototype`.
 */
function sane(state: NetState | undefined): NetState | undefined {
  if (!isRecord(state)) return undefined
  if (!isRecord(state.hosts)) return undefined
  return {
    hosts: state.hosts as Record<string, HostState>,
    firewall: isRecord(state.firewall) ? state.firewall : {},
    subnets: isRecord(state.subnets) ? state.subnets : {},
    routes: Array.isArray(state.routes) ? state.routes : [],
    scopedFirewall: Array.isArray(state.scopedFirewall) ? state.scopedFirewall : [],
  }
}

function firewallVerdict(state: NetState, host: HostState): HostFirewall {
  const scoped = winningScopedRule(state, host.port, host.protocol)
  if (scoped) {
    const scope = [
      scoped.fromSubnet !== undefined ? `desde ${scoped.fromSubnet}` : null,
      scoped.protocol !== undefined ? scoped.protocol : null,
    ].filter((part): part is string => part !== null)
    const detail = scope.length > 0 ? ` (${scope.join(', ')})` : ' (cualquier origen)'
    return { action: scoped.action, source: 'scoped', label: `regla de alcance :${scoped.port}${detail}` }
  }

  const flat = toMap(state.firewall).get(String(host.port))
  if (flat !== undefined) {
    return { action: flat, source: 'flat', label: `regla plana :${host.port}` }
  }

  return { action: 'deny', source: 'default', label: `default-deny :${host.port}` }
}

/** Sigue la cadena de `cname` con la misma semántica que `net dig`: resuelve
 *  contra la clave del record y corta al primer nombre repetido. */
function resolveAlias(hosts: Map<string, HostState>, startKey: string, target: string): AliasInfo {
  const chain: string[] = [startKey]
  const seen = new Set<string>([startKey])
  let current = target

  for (;;) {
    chain.push(current)
    if (seen.has(current)) return { target, status: 'cycle', chain }
    seen.add(current)

    const next = hosts.get(current)
    if (!next) return { target, status: 'dangling', chain }
    if (next.cname === undefined) return { target, status: 'ok', chain, resolvesTo: next.ip }
    current = next.cname
  }
}

function reachOf(state: NetState, host: HostState, hop: number | undefined): HostReach {
  if (host.subnet === undefined || host.subnet === OPERATOR_SUBNET) return 'local'
  if (isRouteReachable(state, host)) return 'routed'
  return hop !== undefined ? 'indirect' : 'no-route'
}

function detailOf(host: HostState, reach: HostReach, fw: HostFirewall, hop: number | undefined): string {
  if (reach === 'no-route') return `sin ruta a ${host.subnet}`
  if (reach === 'indirect') return `ruta indirecta (${hop} saltos): traceroute llega, ping no`
  if (fw.action === 'deny') return `puerto ${host.port} cerrado por ${fw.label}`
  return 'alcanzable'
}

interface ZoneDraft {
  name: string
  kind: ZoneKind
  declared: boolean
  hop?: number
  directRoute: boolean
  path?: string[]
  hostKeys: string[]
}

export function buildTopology(rawState: NetState | undefined): Topology {
  const state = sane(rawState)
  if (!state) return EMPTY

  const hosts = usableHosts(state.hosts)
  const subnets = toMap(state.subnets)

  // ── Rutas: pares únicos, sin bucles sobre sí mismas ──────────────────────
  // `net route add` no deduplica ni valida, así que el estado puede traer la
  // misma ruta dos veces o una ruta de una subred a sí misma (que el motor ya
  // considera alcanzable sin ruta alguna).
  const routePairs = new Map<string, { from: string; to: string }>()
  for (const route of state.routes) {
    if (!isRecord(route) || typeof route.from !== 'string' || typeof route.to !== 'string') continue
    if (route.from === route.to) continue
    routePairs.set(`${route.from}|${route.to}`, { from: route.from, to: route.to })
  }

  // ── Zonas: el operador, las declaradas, y todo nombre referenciado ────────
  const drafts = new Map<string, ZoneDraft>()
  const zoneFor = (name: string): ZoneDraft => {
    const existing = drafts.get(name)
    if (existing) return existing
    const declared = name === OPERATOR_SUBNET || subnets.has(name)
    const draft: ZoneDraft = {
      name,
      kind: name === OPERATOR_SUBNET ? 'operator' : declared ? 'subnet' : 'undeclared',
      declared,
      directRoute: false,
      hostKeys: [],
    }
    drafts.set(name, draft)
    return draft
  }

  zoneFor(OPERATOR_SUBNET)
  for (const name of [...subnets.keys()].sort(byName)) zoneFor(name)
  for (const { from, to } of routePairs.values()) {
    zoneFor(from)
    zoneFor(to)
  }

  // Un host sin subred no necesita ruta, que es exactamente lo que significa
  // estar en el mismo segmento que el operador: va en su contenedor.
  for (const key of [...hosts.keys()].sort(byName)) {
    zoneFor(hosts.get(key)!.subnet ?? OPERATOR_SUBNET).hostKeys.push(key)
  }

  // ── Saltos y ruta directa, con el mismo BFS que traceroute ───────────────
  for (const draft of drafts.values()) {
    const path = shortestSubnetPath(state, OPERATOR_SUBNET, draft.name)
    if (path) {
      draft.path = path
      draft.hop = path.length - 1
    }
    draft.directRoute = hasRoute(state, OPERATOR_SUBNET, draft.name)
  }

  return layout(state, hosts, drafts, routePairs)
}

// ── Layout ───────────────────────────────────────────────────────────────────

/** Filas por distancia en saltos desde el operador: bajar en el diagrama es
 *  alejarse de vos. Las subredes sin camino van a la última fila. */
function rowOf(draft: ZoneDraft, unreachableRow: number): number {
  return draft.hop ?? unreachableRow
}

function zoneSize(hostCount: number): { w: number; h: number } {
  const cols = Math.min(Math.max(hostCount, 1), HOSTS_PER_ROW)
  const rows = Math.ceil(hostCount / HOSTS_PER_ROW)
  const inner = rows > 0 ? rows * HOST_H + (rows - 1) * HOST_GAP : ZONE_EMPTY_H
  return {
    w: Math.max(ZONE_MIN_W, ZONE_PAD * 2 + cols * HOST_W + (cols - 1) * HOST_GAP),
    h: ZONE_HEADER_H + ZONE_PAD * 2 + inner,
  }
}

function layout(
  state: NetState,
  hostRecords: Map<string, HostState>,
  drafts: Map<string, ZoneDraft>,
  routePairs: Map<string, { from: string; to: string }>,
): Topology {
  const all = [...drafts.values()]
  const maxHop = all.reduce((max, d) => (d.hop !== undefined && d.hop > max ? d.hop : max), 0)
  const unreachableRow = all.some((d) => d.hop === undefined) ? maxHop + 1 : maxHop

  const rowsUsed = [...new Set(all.map((d) => rowOf(d, unreachableRow)))].sort((a, b) => a - b)

  // Medir cada fila antes de ubicar nada: las filas se centran, así el diagrama
  // se lee como un diagrama y no como una tabla alineada a la izquierda.
  const perRow = rowsUsed.map((row) =>
    all
      .filter((d) => rowOf(d, unreachableRow) === row)
      .sort((a, b) => byName(a.name, b.name))
      .map((d) => ({ draft: d, ...zoneSize(d.hostKeys.length) })),
  )

  const rowWidths = perRow.map((zones) =>
    zones.reduce((sum, z) => sum + z.w, 0) + Math.max(0, zones.length - 1) * ZONE_GAP_X,
  )
  const contentW = Math.max(0, ...rowWidths)
  const width = contentW === 0 ? 0 : contentW + CANVAS_PAD * 2

  const zones: TopologyZone[] = []
  const hosts: TopologyHost[] = []
  let cursorY = CANVAS_PAD

  perRow.forEach((rowZones, rowIndex) => {
    const rowH = rowZones.reduce((max, z) => Math.max(max, z.h), 0)
    let cursorX = CANVAS_PAD + (contentW - rowWidths[rowIndex]!) / 2

    for (const { draft, w, h } of rowZones) {
      const zoneId = `zone/${draft.name}`
      const hostIds = draft.hostKeys.map((key) => `host/${key}`)

      zones.push({
        id: zoneId,
        name: draft.name,
        kind: draft.kind,
        declared: draft.declared,
        hop: draft.hop,
        directRoute: draft.directRoute,
        hostIds,
        row: rowsUsed[rowIndex]!,
        x: cursorX,
        y: cursorY,
        w,
        h,
      })

      draft.hostKeys.forEach((key, i) => {
        const host = hostRecords.get(key)!
        const col = i % HOSTS_PER_ROW
        const row = Math.floor(i / HOSTS_PER_ROW)
        const fw = firewallVerdict(state, host)
        const reach = reachOf(state, host, draft.hop)
        const alias =
          host.cname !== undefined ? resolveAlias(hostRecords, key, host.cname) : undefined

        hosts.push({
          id: `host/${key}`,
          key,
          ip: host.ip,
          port: host.port,
          protocol: host.protocol,
          zoneId,
          reach,
          reachable: isHostReachable(state, host),
          broken: !draft.declared || (alias !== undefined && alias.status !== 'ok'),
          detail: detailOf(host, reach, fw, draft.hop),
          alias,
          firewall: fw,
          path: draft.path ?? [],
          pathEdgeIds: [],
          x: cursorX + ZONE_PAD + col * (HOST_W + HOST_GAP),
          y: cursorY + ZONE_HEADER_H + ZONE_PAD + row * (HOST_H + HOST_GAP),
          w: HOST_W,
          h: HOST_H,
        })
      })

      cursorX += w + ZONE_GAP_X
    }

    cursorY += rowH + ROW_GAP_Y
  })

  const height = zones.length === 0 ? 0 : cursorY - ROW_GAP_Y + CANVAS_PAD
  const zoneById = new Map(zones.map((z) => [z.id, z]))

  const routes = layoutRoutes(routePairs, zoneById)
  const edgeIdByPair = new Map<string, string>()
  for (const edge of routes) {
    edgeIdByPair.set(`${edge.from}|${edge.to}`, edge.id)
    if (edge.bidirectional) edgeIdByPair.set(`${edge.to}|${edge.from}`, edge.id)
  }

  const withPaths: TopologyHost[] = hosts.map((host) => ({
    ...host,
    pathEdgeIds: host.path
      .slice(0, -1)
      .map((from, i) => edgeIdByPair.get(`zone/${from}|zone/${host.path[i + 1]}`))
      .filter((id): id is string => id !== undefined),
  }))

  return {
    zones,
    hosts: withPaths,
    routes,
    aliases: layoutAliases(withPaths),
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
  }
}

type Side = 'top' | 'bottom' | 'left' | 'right'

/**
 * Rutas: una arista por par de subredes. Si existen las dos direcciones se
 * dibuja una sola arista bidireccional; si existe una sola, la flecha en un
 * único extremo es la que enseña `advanced-03`.
 */
function layoutRoutes(
  routePairs: Map<string, { from: string; to: string }>,
  zoneById: Map<string, TopologyZone>,
): RouteEdge[] {
  const drafts: { id: string; from: string; to: string; bidirectional: boolean }[] = []
  const done = new Set<string>()

  for (const { from, to } of routePairs.values()) {
    if (done.has(`${from}|${to}`)) continue
    const bidirectional = routePairs.has(`${to}|${from}`)
    done.add(`${from}|${to}`)
    if (bidirectional) done.add(`${to}|${from}`)

    const fromId = `zone/${from}`
    const toId = `zone/${to}`
    if (!zoneById.has(fromId) || !zoneById.has(toId)) continue

    drafts.push({
      id: bidirectional ? `route/${from}<->${to}` : `route/${from}->${to}`,
      from: fromId,
      to: toId,
      bidirectional,
    })
  }

  drafts.sort((a, b) => byName(a.id, b.id))

  // Un par de anclas por lado y por zona, repartidas para que dos rutas que
  // salen de la misma subred no se superpongan.
  const slots = new Map<string, string[]>()
  const sideOf = (a: TopologyZone, b: TopologyZone): Side =>
    a.y === b.y ? (a.x < b.x ? 'right' : 'left') : a.y < b.y ? 'bottom' : 'top'

  for (const d of drafts) {
    const from = zoneById.get(d.from)!
    const to = zoneById.get(d.to)!
    for (const [zone, side] of [
      [from, sideOf(from, to)],
      [to, sideOf(to, from)],
    ] as [TopologyZone, Side][]) {
      const key = `${zone.id}|${side}`
      const list = slots.get(key) ?? []
      list.push(d.id)
      slots.set(key, list)
    }
  }

  const anchor = (zone: TopologyZone, side: Side, edgeId: string): { x: number; y: number } => {
    const list = slots.get(`${zone.id}|${side}`)!
    const frac = (list.indexOf(edgeId) + 1) / (list.length + 1)
    if (side === 'top') return { x: zone.x + zone.w * frac, y: zone.y }
    if (side === 'bottom') return { x: zone.x + zone.w * frac, y: zone.y + zone.h }
    if (side === 'left') return { x: zone.x, y: zone.y + zone.h * frac }
    return { x: zone.x + zone.w, y: zone.y + zone.h * frac }
  }

  return drafts.map((d) => {
    const from = zoneById.get(d.from)!
    const to = zoneById.get(d.to)!
    const a = anchor(from, sideOf(from, to), d.id)
    const b = anchor(to, sideOf(to, from), d.id)
    return { id: d.id, from: d.from, to: d.to, bidirectional: d.bidirectional, x1: a.x, y1: a.y, x2: b.x, y2: b.y }
  })
}

/** Alias: host → host, siempre desde el campo `cname`. Un `cname` que apunta a
 *  un host inexistente no genera arista — el host queda marcado y se ve el hueco. */
function layoutAliases(hosts: TopologyHost[]): AliasEdge[] {
  const byId = new Map(hosts.map((h) => [h.id, h]))
  const edges: AliasEdge[] = []

  for (const host of hosts) {
    if (!host.alias || host.alias.status === 'dangling') continue
    const to = byId.get(`host/${host.alias.target}`)
    if (!to) continue

    const dx = to.x - host.x
    const dy = to.y - host.y
    const vertical = Math.abs(dy) > Math.abs(dx)

    edges.push({
      id: `alias/${host.key}->${host.alias.target}`,
      from: host.id,
      to: to.id,
      broken: host.alias.status === 'cycle',
      x1: vertical ? host.x + host.w / 2 : dx >= 0 ? host.x + host.w : host.x,
      y1: vertical ? (dy >= 0 ? host.y + host.h : host.y) : host.y + host.h / 2,
      x2: vertical ? to.x + to.w / 2 : dx >= 0 ? to.x : to.x + to.w,
      y2: vertical ? (dy >= 0 ? to.y : to.y + to.h) : to.y + to.h / 2,
    })
  }

  return edges.sort((a, b) => byName(a.id, b.id))
}
