/**
 * Deriva el grafo de topología de un namespace: nodos, aristas y layout.
 *
 * El punto de este módulo es que las aristas salgan del *mecanismo real* de
 * Kubernetes — label selectors — y no de heurísticas de nombre. Si un selector
 * tiene un typo, la arista desaparece y el nodo queda marcado como roto: esa es
 * la lección. La vista anterior (`ClusterViewSketch`) enlazaba deployment→pod
 * por prefijo de nombre, que dibujaba la flecha incluso con el selector mal.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type {
  NamespaceState,
  Pod,
  PodStatus,
} from '../engine/resources'

export type TopologyKind =
  | 'hpa'
  | 'deployment'
  | 'statefulset'
  | 'daemonset'
  | 'job'
  | 'cronjob'
  | 'pod'
  | 'service'
  | 'ingress'
  | 'configmap'
  | 'secret'
  | 'networkpolicy'

/** Fila lógica de cada kind. El flujo vertical es: quién escala → quién controla
 *  → los pods → quién los expone → por dónde entra el tráfico. */
export const ROW = {
  hpa: 0,
  controller: 1,
  pod: 2,
  service: 3,
  ingress: 4,
  detached: 5,
} as const

const NODE_W = 132
const NODE_H = 44
const COL_GAP = 18
const ROW_GAP = 48
const PAD = 16

const FAILED_POD_STATUSES: readonly PodStatus[] = [
  'CrashLoopBackOff',
  'ImagePullBackOff',
  'OOMKilled',
  'Error',
  'Failed',
]

export interface TopologyNode {
  id: string
  kind: TopologyKind
  name: string
  /** Texto secundario: réplicas listas, tipo de service, schedule, estado. */
  detail: string
  status?: PodStatus
  /** El recurso está en un estado que el jugador debería mirar. */
  broken: boolean
  row: number
  col: number
  x: number
  y: number
  w: number
  h: number
}

export type TopologyRelation = 'owns' | 'selects' | 'routes' | 'scales' | 'covers'

export interface TopologyEdge {
  id: string
  from: string
  to: string
  relation: TopologyRelation
  broken: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface Topology {
  nodes: TopologyNode[]
  edges: TopologyEdge[]
  viewBox: string
  width: number
  height: number
}

/**
 * Un selector matchea si *todas* sus claves están presentes con el mismo valor.
 * Un selector vacío no matchea nada: en k8s es un caso especial (endpoints
 * manuales), pero para enseñar "no matchea nada" es la señal honesta y evita
 * la sorpresa de que un selector vacío parezca matchear todo.
 */
export function selectorMatches(
  selector: Record<string, string> | undefined,
  labels: Record<string, string> | undefined,
): boolean {
  if (!selector || !labels) return false
  const entries = Object.entries(selector)
  if (entries.length === 0) return false
  return entries.every(([k, v]) => labels[k] === v)
}

// ponytail: Map en vez de indexar el record directo — un serviceName como
// "constructor" resolvería a Object.prototype con `ns.services[name]`.
function toMap<T>(record: Record<string, T>): Map<string, T> {
  return new Map(Object.entries(record))
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name)
}

interface Draft {
  id: string
  kind: TopologyKind
  name: string
  detail: string
  status?: PodStatus
  broken: boolean
  row: number
}

export function buildTopology(ns: NamespaceState | undefined): Topology {
  // No basta con `!ns`: `namespaces['constructor']` resuelve a un miembro
  // heredado de Object.prototype, que es truthy y no tiene `.pods`.
  if (!ns || typeof ns !== 'object' || typeof ns.pods !== 'object') {
    return { nodes: [], edges: [], viewBox: '0 0 0 0', width: 0, height: 0 }
  }

  const pods = Object.values(ns.pods).sort(byName)
  const drafts: Draft[] = []
  /** Aristas pendientes de resolver coordenadas. */
  const links: { from: string; to: string; relation: TopologyRelation }[] = []

  const matching = (selector: Record<string, string> | undefined): Pod[] =>
    pods.filter((p) => selectorMatches(selector, p.labels))

  // ── Pods ────────────────────────────────────────────────────────────────
  for (const pod of pods) {
    drafts.push({
      id: `pod/${pod.name}`,
      kind: 'pod',
      name: pod.name,
      detail: pod.status,
      status: pod.status,
      broken: FAILED_POD_STATUSES.includes(pod.status),
      row: ROW.pod,
    })
  }

  // ── Controllers que dueñan pods vía selector ────────────────────────────
  for (const d of Object.values(ns.deployments).sort(byName)) {
    const matched = matching(d.selector)
    const ready = matched.filter((p) => p.ready).length
    drafts.push({
      id: `deployment/${d.name}`,
      kind: 'deployment',
      name: d.name,
      detail: `${ready}/${d.replicas}`,
      broken: ready < d.replicas,
      row: ROW.controller,
    })
    for (const p of matched) {
      links.push({ from: `deployment/${d.name}`, to: `pod/${p.name}`, relation: 'owns' })
    }
  }

  for (const s of Object.values(ns.statefulsets).sort(byName)) {
    const matched = matching(s.selector)
    const ready = matched.filter((p) => p.ready).length
    drafts.push({
      id: `statefulset/${s.name}`,
      kind: 'statefulset',
      name: s.name,
      detail: `${ready}/${s.replicas}`,
      broken: ready < s.replicas,
      row: ROW.controller,
    })
    for (const p of matched) {
      links.push({ from: `statefulset/${s.name}`, to: `pod/${p.name}`, relation: 'owns' })
    }
  }

  for (const ds of Object.values(ns.daemonsets).sort(byName)) {
    const matched = matching(ds.selector)
    drafts.push({
      id: `daemonset/${ds.name}`,
      kind: 'daemonset',
      name: ds.name,
      detail: `${matched.length} pod${matched.length === 1 ? '' : 's'}`,
      broken: matched.length === 0,
      row: ROW.controller,
    })
    for (const p of matched) {
      links.push({ from: `daemonset/${ds.name}`, to: `pod/${p.name}`, relation: 'owns' })
    }
  }

  // ── Jobs y CronJobs: el motor no los liga a pods, van sueltos en la fila ──
  for (const j of Object.values(ns.jobs).sort(byName)) {
    drafts.push({
      id: `job/${j.name}`,
      kind: 'job',
      name: j.name,
      detail: j.status,
      broken: j.status === 'Failed',
      row: ROW.controller,
    })
  }

  for (const cj of Object.values(ns.cronjobs).sort(byName)) {
    drafts.push({
      id: `cronjob/${cj.name}`,
      kind: 'cronjob',
      name: cj.name,
      detail: cj.schedule,
      broken: false,
      row: ROW.controller,
    })
  }

  // ── HPA: escala a un controller por nombre ───────────────────────────────
  const controllerIds = new Set(
    drafts.filter((d) => d.row === ROW.controller).map((d) => d.id),
  )
  for (const h of Object.values(ns.hpas).sort(byName)) {
    // El motor sólo autoescala deployments.
    const targetId = `deployment/${h.targetName}`
    const found = controllerIds.has(targetId)
    drafts.push({
      id: `hpa/${h.name}`,
      kind: 'hpa',
      name: h.name,
      detail: found
        ? `${h.minReplicas}-${h.maxReplicas} @ ${h.targetCPUPercent}% cpu`
        : `target '${h.targetName}' no existe`,
      broken: !found,
      row: ROW.hpa,
    })
    if (found) {
      links.push({ from: `hpa/${h.name}`, to: targetId, relation: 'scales' })
    }
  }

  // ── Services: endpoints por selector. Apuntan a pods, nunca a controllers ─
  for (const svc of Object.values(ns.services).sort(byName)) {
    const endpoints = matching(svc.selector)
    const base = `${svc.type} :${svc.port}`
    drafts.push({
      id: `service/${svc.name}`,
      kind: 'service',
      name: svc.name,
      detail:
        endpoints.length === 0
          ? `${base} · sin endpoints`
          : `${base} · ${endpoints.length} endpoint${endpoints.length === 1 ? '' : 's'}`,
      broken: endpoints.length === 0,
      row: ROW.service,
    })
    for (const p of endpoints) {
      links.push({ from: `service/${svc.name}`, to: `pod/${p.name}`, relation: 'selects' })
    }
  }

  // ── Ingress: rutea a services por nombre ─────────────────────────────────
  const serviceMap = toMap(ns.services)
  for (const ing of Object.values(ns.ingresses).sort(byName)) {
    const targets = new Set<string>()
    let dangling = false
    for (const rule of ing.rules) {
      for (const path of rule.paths) {
        if (serviceMap.has(path.serviceName)) targets.add(path.serviceName)
        else dangling = true
      }
    }
    const hosts = ing.rules.map((r) => r.host).join(', ')
    drafts.push({
      id: `ingress/${ing.name}`,
      kind: 'ingress',
      name: ing.name,
      detail: dangling ? `${hosts} · service inexistente` : hosts,
      broken: dangling,
      row: ROW.ingress,
    })
    for (const name of [...targets].sort()) {
      links.push({ from: `ingress/${ing.name}`, to: `service/${name}`, relation: 'routes' })
    }
  }

  // ── NetworkPolicies: qué pods cubre de verdad, por podSelector ───────────
  for (const np of Object.values(ns.networkpolicies).sort(byName)) {
    const covered = matching(np.podSelector)
    drafts.push({
      id: `networkpolicy/${np.name}`,
      kind: 'networkpolicy',
      name: np.name,
      detail:
        covered.length === 0
          ? `${np.policyTypes.join('/')} · no cubre ningún pod`
          : `${np.policyTypes.join('/')} · ${covered.length} pod${covered.length === 1 ? '' : 's'}`,
      broken: covered.length === 0,
      row: ROW.detached,
    })
    for (const p of covered) {
      links.push({
        from: `networkpolicy/${np.name}`,
        to: `pod/${p.name}`,
        relation: 'covers',
      })
    }
  }

  // ponytail: ConfigMaps y Secrets van sueltos — el motor no modela volumeMounts
  // ni envFrom, así que no hay una arista honesta que dibujar hacia los pods.
  for (const cm of Object.values(ns.configmaps).sort(byName)) {
    const keys = Object.keys(cm.data).length
    drafts.push({
      id: `configmap/${cm.name}`,
      kind: 'configmap',
      name: cm.name,
      detail: `${keys} clave${keys === 1 ? '' : 's'}`,
      broken: false,
      row: ROW.detached,
    })
  }
  for (const sec of Object.values(ns.secrets).sort(byName)) {
    const keys = Object.keys(sec.data).length
    drafts.push({
      id: `secret/${sec.name}`,
      kind: 'secret',
      name: sec.name,
      detail: `${keys} clave${keys === 1 ? '' : 's'}`,
      broken: false,
      row: ROW.detached,
    })
  }

  return layout(drafts, links)
}

/** Asigna columnas y coordenadas, compactando las filas vacías. */
function layout(
  drafts: Draft[],
  links: { from: string; to: string; relation: TopologyRelation }[],
): Topology {
  const rowsUsed = [...new Set(drafts.map((d) => d.row))].sort((a, b) => a - b)
  const yIndexOf = new Map(rowsUsed.map((row, i) => [row, i]))

  const nodes: TopologyNode[] = []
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
  const edges: TopologyEdge[] = []
  for (const link of links) {
    const from = byId.get(link.from)
    const to = byId.get(link.to)
    if (!from || !to) continue
    const downward = from.y < to.y
    edges.push({
      id: `${link.from}->${link.to}`,
      from: link.from,
      to: link.to,
      relation: link.relation,
      broken: to.broken,
      x1: from.x + from.w / 2,
      y1: downward ? from.y + from.h : from.y,
      x2: to.x + to.w / 2,
      y2: downward ? to.y : to.y + to.h,
    })
  }

  const width = maxCols === 0 ? 0 : PAD * 2 + maxCols * NODE_W + (maxCols - 1) * COL_GAP
  const height =
    rowsUsed.length === 0
      ? 0
      : PAD * 2 + rowsUsed.length * NODE_H + (rowsUsed.length - 1) * ROW_GAP

  return { nodes, edges, viewBox: `0 0 ${width} ${height}`, width, height }
}
