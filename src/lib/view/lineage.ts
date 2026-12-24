/**
 * Deriva la cadena de procedencia de un estado de Helm: repositorio → chart → release,
 * más las dependencias entre charts y el agrupamiento por namespace.
 *
 * La regla del módulo: **cada arista sale de una referencia real del motor**, nunca de
 * parecidos de nombre.
 *
 *  - repo → chart:    el nombre del chart está calificado (`bitnami/nginx`), y el repo es
 *                     lo que `repoOf` recorta — el mismo dato que el simulador exige tener
 *                     agregado antes de instalar.
 *  - chart → chart:   `state.chartDependencies`, que es lo que el simulador consulta para
 *                     bloquear un install.
 *  - chart → release: `chartNameOf(revision.chart)`, resolución exacta por
 *                     `nombre-version`. Si no resuelve, NO hay arista y el release queda
 *                     colgado de una referencia muerta.
 *
 * Ese último punto es el que importa. `challenges-02` arranca con el release `cache`
 * fijado a `redis-6.0.0` mientras el catálogo sólo ofrece `redis` `6.2.0`/`7.0.0`.
 * Cortar el string en el último `-` diría "es el chart redis" y dibujaría la flecha,
 * escondiendo justo lo que el nivel enseña: que el release apunta a una versión que ya
 * no está publicada. El motor no la resuelve, así que la vista tampoco.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { HelmState } from '../engine/releases'
import { chartNameOf, repoOf, pinnedRevision, deployedChartNames } from '../engine/charts'

export type LineageKind = 'repo' | 'chart' | 'dangling' | 'release'

/** Filas del flujo de procedencia: de dónde sale el paquete hacia qué está corriendo. */
export const ROW = {
  repo: 0,
  chart: 1,
  release: 2,
} as const

const NODE_W = 158
const NODE_H = 48
const COL_GAP = 20
const ROW_GAP = 62
const PAD = 18
const GROUP_PAD = 10
const GROUP_LABEL_H = 16

export interface LineageNode {
  id: string
  kind: LineageKind
  name: string
  /** Texto secundario: URL del repo, versiones del chart, revisión activa del release. */
  detail: string
  /** El nodo está en un estado que el jugador debería mirar. */
  broken: boolean
  /** Un release desinstalado: distinto de roto y distinto de no haber existido nunca. */
  retired: boolean
  /** Namespace del release. `undefined` en repos y charts, que no son namespaced. */
  namespace?: string
  row: number
  col: number
  x: number
  y: number
  w: number
  h: number
}

export type LineageRelation = 'publishes' | 'requires' | 'deploys'

export interface LineageEdge {
  id: string
  from: string
  to: string
  relation: LineageRelation
  broken: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

/** Caja de namespace alrededor de sus releases. Sólo se emite si hay más de uno. */
export interface LineageGroup {
  namespace: string
  x: number
  y: number
  w: number
  h: number
}

export interface Lineage {
  nodes: LineageNode[]
  edges: LineageEdge[]
  groups: LineageGroup[]
  viewBox: string
  width: number
  height: number
}

const EMPTY: Lineage = {
  nodes: [],
  edges: [],
  groups: [],
  viewBox: '0 0 0 0',
  width: 0,
  height: 0,
}

// ponytail: Map en vez de indexar el record directo — un repo llamado "constructor"
// resolvería a Object.prototype con `state.repositories[name]`.
function toMap<T>(record: Record<string, T> | undefined): Map<string, T> {
  return new Map(Object.entries(record ?? {}))
}

interface Draft {
  id: string
  kind: LineageKind
  name: string
  detail: string
  broken: boolean
  retired: boolean
  namespace?: string
  row: number
  /** Orden dentro de la fila. Empate → alfabético por nombre. */
  rank: number
}

interface Link {
  from: string
  to: string
  relation: LineageRelation
}

/**
 * Profundidad de un chart en el grafo de dependencias: 0 si no depende de nadie.
 * Ordena la fila de charts para que las dependencias queden a la izquierda de quien
 * las necesita. Tolera ciclos (un chart que se alcanza a sí mismo cuenta como 0).
 */
function dependencyDepth(
  chart: string,
  deps: Map<string, string[]>,
  seen: Set<string> = new Set(),
): number {
  if (seen.has(chart)) return 0
  const direct = deps.get(chart)
  if (!direct || direct.length === 0) return 0
  const next = new Set(seen).add(chart)
  return 1 + Math.max(...direct.map((d) => dependencyDepth(d, deps, next)))
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export function buildLineage(state: HelmState | undefined): Lineage {
  // No basta con `!state`: un estado a medio hidratar (o heredado de Object.prototype)
  // es truthy y no tiene `.releases`.
  if (
    !state ||
    typeof state !== 'object' ||
    typeof state.releases !== 'object' ||
    state.releases === null ||
    typeof state.availableCharts !== 'object' ||
    state.availableCharts === null
  ) {
    return EMPTY
  }

  const repositories = toMap(state.repositories)
  const charts = toMap(state.availableCharts)
  const dependencies = toMap(state.chartDependencies)
  const hooks = toMap(state.chartHooks)
  const deployed = deployedChartNames(state)

  const drafts: Draft[] = []
  const links: Link[] = []

  // ── Charts publicados ─────────────────────────────────────────────────────
  const chartNames = [...charts.keys()].sort()
  for (const name of chartNames) {
    const versions = charts.get(name) ?? []
    const declared = hooks.get(name)
    const hookNames = [
      ...(declared?.preInstall ? ['pre-install'] : []),
      ...(declared?.postUpgrade ? ['post-upgrade'] : []),
    ]
    const detail = hookNames.length > 0
      ? `${versions.join(', ')} · hooks: ${hookNames.join('/')}`
      : versions.join(', ')

    drafts.push({
      id: `chart/${name}`,
      kind: 'chart',
      name,
      detail: detail || 'sin versiones',
      broken: versions.length === 0,
      retired: false,
      row: ROW.chart,
      rank: dependencyDepth(name, dependencies),
    })
  }

  // ── Repositorios ─────────────────────────────────────────────────────────
  // El conjunto de repos que importan es la unión de los agregados y los que algún
  // chart calificado nombra. Un repo nombrado pero no agregado es un install que va a
  // fallar (`advanced-02`), así que se dibuja igual y se marca roto.
  const referencedRepos = new Set(
    chartNames.map(repoOf).filter((r): r is string => r !== undefined),
  )
  const repoNames = [...new Set([...repositories.keys(), ...referencedRepos])].sort()
  for (const repo of repoNames) {
    const url = repositories.get(repo)
    const published = chartNames.filter((c) => repoOf(c) === repo)
    drafts.push({
      id: `repo/${repo}`,
      kind: 'repo',
      name: repo,
      detail: url ?? 'no agregado — helm repo add',
      broken: url === undefined,
      retired: false,
      row: ROW.repo,
      rank: 0,
    })
    for (const chart of published) {
      links.push({ from: `repo/${repo}`, to: `chart/${chart}`, relation: 'publishes' })
    }
  }

  // ── Dependencias entre charts ────────────────────────────────────────────
  // Se dibujan sólo hacia charts que existen. Una dependencia colgada no genera arista:
  // marca roto al chart que la declara, que es quien no se va a poder instalar nunca.
  for (const chart of chartNames) {
    const deps = dependencies.get(chart) ?? []
    const dangling = deps.filter((d) => !charts.has(d))
    if (dangling.length > 0) {
      const node = drafts.find((d) => d.id === `chart/${chart}`)
      if (node) {
        node.broken = true
        node.detail = `dependencia inexistente: ${dangling.join(', ')}`
      }
    }
    for (const dep of deps) {
      if (!charts.has(dep)) continue
      links.push({ from: `chart/${chart}`, to: `chart/${dep}`, relation: 'requires' })
    }
  }

  // ── Releases ─────────────────────────────────────────────────────────────
  // Orden por (namespace, nombre) para que las cajas de namespace salgan contiguas.
  const releaseEntries = [...toMap(state.releases).entries()].sort(([, a], [, b]) => {
    const nsA = a.namespace ?? 'default'
    const nsB = b.namespace ?? 'default'
    return nsA.localeCompare(nsB) || a.name.localeCompare(b.name)
  })

  const namespaceRank = new Map<string, number>()
  for (const [, release] of releaseEntries) {
    const ns = release.namespace ?? 'default'
    if (!namespaceRank.has(ns)) namespaceRank.set(ns, namespaceRank.size)
  }

  for (const [key, release] of releaseEntries) {
    const namespace = release.namespace ?? 'default'
    const revision = pinnedRevision(release)
    const retired = release.status === 'uninstalled'

    if (!revision) {
      drafts.push({
        id: `release/${key}`,
        kind: 'release',
        name: release.name,
        detail: 'sin ninguna revisión',
        broken: true,
        retired,
        namespace,
        row: ROW.release,
        rank: namespaceRank.get(namespace) ?? 0,
      })
      continue
    }

    const chartName = chartNameOf(revision.chart, state.availableCharts)
    const noActive = !retired && !release.revisions.some((r) => r.status === 'deployed')

    const detail = retired
      ? `uninstalled · ${plural(release.revisions.length, 'revisión', 'revisiones')} en el historial`
      : noActive
        ? `rev ${revision.number} · ninguna revisión deployed`
        : `rev ${revision.number} · ${revision.chart}`

    drafts.push({
      id: `release/${key}`,
      kind: 'release',
      name: release.name,
      detail,
      broken: chartName === undefined || noActive,
      retired,
      namespace,
      row: ROW.release,
      rank: namespaceRank.get(namespace) ?? 0,
    })

    if (chartName !== undefined) {
      links.push({ from: `chart/${chartName}`, to: `release/${key}`, relation: 'deploys' })
      continue
    }

    // Referencia muerta: el motor no sabe de qué chart salió, así que se dibuja el ref
    // crudo como su propio nodo en lugar de adivinarle un nombre.
    const danglingId = `dangling/${revision.chart}`
    if (!drafts.some((d) => d.id === danglingId)) {
      drafts.push({
        id: danglingId,
        kind: 'dangling',
        name: revision.chart,
        detail: 'no está en el catálogo',
        broken: true,
        retired: false,
        row: ROW.chart,
        rank: Number.MAX_SAFE_INTEGER,
      })
    }
    links.push({ from: danglingId, to: `release/${key}`, relation: 'deploys' })
  }

  // Un chart cuyo release está desplegado se anota como tal: es el dato que el simulador
  // usa para dejar pasar (o no) un install con dependencias.
  for (const draft of drafts) {
    if (draft.kind !== 'chart' || draft.broken) continue
    if (deployed.has(draft.name)) draft.detail = `${draft.detail} · desplegado`
  }

  return layout(drafts, links)
}

/** Asigna columnas y coordenadas, compactando las filas vacías. */
function layout(drafts: Draft[], links: Link[]): Lineage {
  const rowsUsed = [...new Set(drafts.map((d) => d.row))].sort((a, b) => a - b)
  const yIndexOf = new Map(rowsUsed.map((row, i) => [row, i]))

  const nodes: LineageNode[] = []
  let maxCols = 0

  for (const row of rowsUsed) {
    const inRow = drafts
      .filter((d) => d.row === row)
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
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
  const edges: LineageEdge[] = []
  for (const link of links) {
    const from = byId.get(link.from)
    const to = byId.get(link.to)
    if (!from || !to) continue

    if (from.y === to.y) {
      // Dependencia entre charts: los dos nodos comparten fila, así que la arista sale
      // y entra por los costados. El componente la dibuja como un arco por encima.
      const leftToRight = from.x < to.x
      edges.push({
        id: `${link.from}->${link.to}`,
        from: link.from,
        to: link.to,
        relation: link.relation,
        broken: from.broken || to.broken,
        x1: leftToRight ? from.x + from.w : from.x,
        y1: from.y + from.h / 2,
        x2: leftToRight ? to.x : to.x + to.w,
        y2: to.y + to.h / 2,
      })
      continue
    }

    const downward = from.y < to.y
    edges.push({
      id: `${link.from}->${link.to}`,
      from: link.from,
      to: link.to,
      relation: link.relation,
      broken: from.broken || to.broken,
      x1: from.x + from.w / 2,
      y1: downward ? from.y + from.h : from.y,
      x2: to.x + to.w / 2,
      y2: downward ? to.y : to.y + to.h,
    })
  }

  const groups = buildGroups(nodes)

  const width = maxCols === 0 ? 0 : PAD * 2 + maxCols * NODE_W + (maxCols - 1) * COL_GAP
  const height =
    rowsUsed.length === 0
      ? 0
      : PAD * 2 +
        rowsUsed.length * NODE_H +
        (rowsUsed.length - 1) * ROW_GAP +
        (groups.length > 0 ? GROUP_PAD : 0)

  return { nodes, edges, groups, viewBox: `0 0 ${width} ${height}`, width, height }
}

/**
 * Cajas por namespace alrededor de los releases. Sólo se emiten con más de un namespace
 * en juego: con uno solo la caja no informa nada y agrega ruido. Con dos, es el aislamiento
 * que enseñan `advanced-06`/`advanced-07` — dos releases que se llaman igual y no se pisan.
 */
function buildGroups(nodes: LineageNode[]): LineageGroup[] {
  const releases = nodes.filter((n) => n.kind === 'release')
  const namespaces = [...new Set(releases.map((n) => n.namespace ?? 'default'))]
  if (namespaces.length < 2) return []

  return namespaces.map((namespace) => {
    const members = releases.filter((n) => (n.namespace ?? 'default') === namespace)
    const x = Math.min(...members.map((n) => n.x))
    const y = Math.min(...members.map((n) => n.y))
    return {
      namespace,
      x: x - GROUP_PAD,
      y: y - GROUP_PAD - GROUP_LABEL_H,
      w: Math.max(...members.map((n) => n.x + n.w)) - x + GROUP_PAD * 2,
      h: Math.max(...members.map((n) => n.y + n.h)) - y + GROUP_PAD * 2 + GROUP_LABEL_H,
    }
  })
}
