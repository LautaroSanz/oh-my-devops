/**
 * Deriva el grafo de dependencias de la observabilidad: qué métrica alimenta a
 * qué regla, y en qué estado está cada una.
 *
 * El punto del módulo es que las aristas salgan del *mecanismo real* del motor y
 * no de heurísticas de nombre. En este dominio el mecanismo es literal: una
 * regla referencia una métrica **por nombre**, y `conditionHolds()` en
 * `../engine/simulator.ts` resuelve ese nombre contra `state.metrics` — el
 * registro escalar, y sólo ese. Si el nombre no está ahí, la regla nunca dispara
 * y nadie se entera. Ese es el fallo silencioso más peligroso de la
 * observabilidad real, y acá se marca rojo y **sin arista**: dibujar la flecha
 * enseñaría que la dependencia existe cuando en realidad está cortada.
 *
 * El caso hermano, más sutil: una métrica que sólo existe como serie con labels
 * (`labeledMetrics`) es invisible para las alertas, porque `conditionHolds` no
 * mira ese array. Una alerta que la referencie está igual de muerta, y el grafo
 * lo dice con esas palabras.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type {
  AlertRule,
  AlertStatus,
  LabeledMetric,
  MetricType,
  MonitoringState,
  SloRule,
} from '../engine/monitoring'
import { computeSloBudgetRemaining } from '../engine/simulator'

/**
 * Columna lógica. El grafo es bipartito y fluye de izquierda a derecha:
 * las fuentes (métricas y series) alimentan a los consumidores (alertas y SLOs).
 *
 * A propósito no son filas: los nombres de métrica son largos y varias reglas
 * convergen sobre la misma métrica. Un layout horizontal mantiene el ancho fijo
 * en dos columnas y deja el *fan-in* — varias entradas cayendo en una regla —
 * como el gesto visual más obvio del panel.
 */
export const COL = {
  source: 0,
  rule: 1,
} as const

const NODE_W = 250
const NODE_H = 56
const COL_GAP = 96
const ROW_GAP = 16
const PAD = 16

export type GraphNodeKind = 'metric' | 'series' | 'alert' | 'slo'

/**
 * `watches`  — la condición principal de la alerta (campo `metric` de la regla).
 * `gates`    — una `additionalCondition`: un AND. La alerta no dispara si esta
 *              no se cumple, aunque la principal sí.
 * `targets`  — el SLO mide esta métrica contra su target.
 */
export type GraphRelation = 'watches' | 'gates' | 'targets'

/**
 * Cómo resuelve el nombre de métrica que una regla referencia:
 * - `scalar`      — está en `state.metrics`: el motor la ve, la regla funciona.
 * - `series-only` — sólo existe en `labeledMetrics`: la regla está muerta.
 * - `missing`     — no existe en ningún lado: la regla está muerta.
 */
export type MetricResolution = 'scalar' | 'series-only' | 'missing'

export interface GraphNode {
  id: string
  kind: GraphNodeKind
  /** Nombre a mostrar; en una serie incluye sus labels. */
  label: string
  /** Línea cuantitativa: el valor, el umbral, la comparación del SLO. */
  detail: string
  /** Línea semántica: qué está pasando y por qué habría que mirarlo. */
  note: string
  /** El recurso está en un estado que el jugador debería mirar. */
  broken: boolean
  /** Sólo en nodos `alert`. Es lo que manda en el color. */
  status?: AlertStatus
  col: number
  row: number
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
  /** La condición de esta dependencia se está cumpliendo *ahora mismo*. */
  holds: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface DependencyGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  viewBox: string
  width: number
  height: number
}

export type LogLevel = 'error' | 'warn' | 'info' | 'plain'

export interface LogEntry {
  level: LogLevel
  message: string
}

export interface LogGroup {
  service: string
  entries: LogEntry[]
}

const EMPTY_GRAPH: DependencyGraph = {
  nodes: [],
  edges: [],
  viewBox: '0 0 0 0',
  width: 0,
  height: 0,
}

// ── Lectura defensiva del estado ──────────────────────────────────────────────
// El estado puede llegar de un nivel JSON o de un save, así que nada se asume.
// Y todo lookup por nombre pasa por un Map: indexar un record con un nombre como
// "constructor" resolvería a un miembro heredado de Object.prototype.

function entriesOf(value: unknown): [string, unknown][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return []
  return Object.entries(value as Record<string, unknown>)
}

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function metricMap(value: unknown): Map<string, number> {
  const map = new Map<string, number>()
  for (const [name, raw] of entriesOf(value)) {
    if (typeof raw === 'number') map.set(name, raw)
  }
  return map
}

function isAlertRule(value: unknown): value is AlertRule {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as AlertRule).metric === 'string' &&
    typeof (value as AlertRule).status === 'string'
  )
}

function isSloRule(value: unknown): value is SloRule {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as SloRule).metric === 'string' &&
    typeof (value as SloRule).target === 'number'
  )
}

function isLabeledMetric(value: unknown): value is LabeledMetric {
  const m = value as LabeledMetric
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof m.name === 'string' &&
    typeof m.value === 'number' &&
    typeof m.labels === 'object' &&
    m.labels !== null
  )
}

// ── Formateo ──────────────────────────────────────────────────────────────────

/** Recorta la cola de flotante que sale de `mon record` (0.05, no 0.05000001). */
export function formatValue(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  return String(Number(value.toFixed(4)))
}

/**
 * `nombre{clave="valor"}` con las claves ordenadas: la misma serie tiene que
 * rendirse igual sin importar el orden de las claves en el JSON del nivel.
 */
export function seriesLabel(name: string, labels: Record<string, string>): string {
  const pairs = Object.entries(labels)
    .filter(([, v]) => typeof v === 'string')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}="${v}"`)
  return pairs.length === 0 ? name : `${name}{${pairs.join(',')}}`
}

// ── Resolución de métricas ────────────────────────────────────────────────────

/**
 * Resuelve un nombre de métrica igual que lo hace el motor: primero el registro
 * escalar (`state.metrics`), que es el único que `conditionHolds` mira. Las
 * series con labels se reportan aparte justamente porque el motor no las ve.
 */
export function resolveMetric(
  metrics: Map<string, number>,
  seriesNames: ReadonlySet<string>,
  name: string,
): MetricResolution {
  if (metrics.has(name)) return 'scalar'
  if (seriesNames.has(name)) return 'series-only'
  return 'missing'
}

function deadMetricNote(resolution: MetricResolution, name: string): string {
  return resolution === 'series-only'
    ? `"${name}" sólo existe con labels — nunca dispara`
    : `métrica inexistente: "${name}" — nunca dispara`
}

/**
 * Espeja `conditionHolds()` de `../engine/simulator.ts`: una condición se cumple
 * sólo si la métrica está en el registro escalar y su valor supera *estrictamente*
 * el umbral. Se replica en vez de importarse porque el motor evalúa la regla
 * entera (todas las condiciones a la vez) y acá hace falta condición por
 * condición, que es lo que explica *cuál* le está faltando a la alerta.
 * `dependencies.test.ts` cruza las dos implementaciones para que no se separen.
 */
function conditionMet(metrics: Map<string, number>, metric: string, threshold: unknown): boolean {
  const value = metrics.get(metric)
  return value !== undefined && typeof threshold === 'number' && value > threshold
}

// ── Estado de las alertas ─────────────────────────────────────────────────────

interface SilenceInfo {
  /** Ciclos que le quedan al silencio. Negativo o cero: ya venció. */
  remaining: number
  expired: boolean
}

function silenceInfo(rule: AlertRule, tick: number): SilenceInfo | null {
  if (typeof rule.silencedUntil !== 'number') return null
  const remaining = rule.silencedUntil - tick
  return { remaining, expired: remaining <= 0 }
}

/**
 * El período de gracia (`--for`) es la diferencia entre una alerta útil y una
 * ruidosa, así que el progreso se muestra explícito: cuántos ciclos van de los
 * que necesita antes de confirmarse.
 */
function pendingProgress(rule: AlertRule, tick: number): string {
  const needed = typeof rule.forCycles === 'number' ? rule.forCycles : 0
  const since = typeof rule.pendingSince === 'number' ? rule.pendingSince : tick
  const elapsed = Math.min(Math.max(tick - since, 0), needed)
  return `${elapsed}/${needed} ciclos de gracia`
}

function alertNote(rule: AlertRule, tick: number): string {
  switch (rule.status) {
    case 'pending':
      return `pending · ${pendingProgress(rule, tick)}`
    case 'firing':
      return 'firing · nadie la reconoció todavía'
    case 'acked':
      return 'acked · alguien se está ocupando'
    case 'resolved':
      return 'resolved · la condición dejó de cumplirse'
    case 'silenced': {
      const silence = silenceInfo(rule, tick)
      if (!silence) return 'silenciada · sin vencimiento'
      return silence.expired
        ? 'silencio vencido · vuelve a sonar al próximo tick'
        : `silenciada · vence en ${silence.remaining} (tick ${rule.silencedUntil})`
    }
    default:
      return 'ok · la condición no se cumple'
  }
}

// ── Construcción del grafo ────────────────────────────────────────────────────

interface Draft {
  id: string
  kind: GraphNodeKind
  label: string
  detail: string
  note: string
  broken: boolean
  status?: AlertStatus
  col: number
}

interface Link {
  from: string
  to: string
  relation: GraphRelation
  holds: boolean
}

interface SeriesDraft {
  id: string
  /** Nombre pelado, sin labels: es el que una regla podría referenciar. */
  name: string
  label: string
  type: MetricType | 'sin tipo'
  value: number
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name)
}

function collectSeries(raw: unknown): SeriesDraft[] {
  const drafts: SeriesDraft[] = []
  const seen = new Map<string, number>()

  for (const entry of arrayOf(raw)) {
    if (!isLabeledMetric(entry)) continue
    const label = seriesLabel(entry.name, entry.labels)
    // Dos entradas con el mismo nombre y las mismas labels son un error de
    // contenido, pero el id igual tiene que ser único o el `{#each}` colapsa.
    const count = seen.get(label) ?? 0
    seen.set(label, count + 1)
    drafts.push({
      id: count === 0 ? `series/${label}` : `series/${label}#${count}`,
      name: entry.name,
      label,
      type: typeof entry.type === 'string' ? entry.type : 'sin tipo',
      value: entry.value,
    })
  }

  return drafts.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
}

export function buildDependencyGraph(state: MonitoringState | undefined): DependencyGraph {
  // No basta con `!state`: un lookup como `algo['constructor']` devuelve un
  // miembro heredado de Object.prototype, que es truthy y no tiene `.metrics`.
  if (!state || typeof state !== 'object' || typeof state.metrics !== 'object') {
    return EMPTY_GRAPH
  }

  const metrics = metricMap(state.metrics)
  const series = collectSeries(state.labeledMetrics)
  const seriesNames = new Set(series.map((s) => s.name))
  const tick = typeof state.tick === 'number' ? state.tick : 0

  const alerts = entriesOf(state.alerts)
    .map(([key, value]) => ({ key, value }))
    .filter((e): e is { key: string; value: AlertRule } => isAlertRule(e.value))
    .map((e) => ({ name: typeof e.value.name === 'string' ? e.value.name : e.key, rule: e.value }))
    .sort(byName)

  const slos = entriesOf(state.slos)
    .map(([key, value]) => ({ key, value }))
    .filter((e): e is { key: string; value: SloRule } => isSloRule(e.value))
    .map((e) => ({ name: typeof e.value.name === 'string' ? e.value.name : e.key, rule: e.value }))
    .sort(byName)

  const drafts: Draft[] = []
  const links: Link[] = []
  /** Métricas escalares en el orden en que las reglas las mencionan. */
  const referenced: string[] = []

  const noteReference = (name: string): void => {
    if (!referenced.includes(name)) referenced.push(name)
  }

  // ── Alertas ─────────────────────────────────────────────────────────────────
  for (const { name, rule } of alerts) {
    const id = `alert/${name}`
    const conditions = [
      { metric: rule.metric, threshold: rule.threshold, relation: 'watches' as GraphRelation },
      ...arrayOf(rule.additionalConditions)
        .filter((c): c is { metric: string; threshold: number } =>
          typeof c === 'object' && c !== null && typeof (c as { metric: unknown }).metric === 'string',
        )
        .map((c) => ({ metric: c.metric, threshold: c.threshold, relation: 'gates' as GraphRelation })),
    ]

    let held = 0
    let deadOn: string | null = null
    let deadResolution: MetricResolution = 'missing'

    for (const cond of conditions) {
      const resolution = resolveMetric(metrics, seriesNames, cond.metric)
      if (resolution !== 'scalar') {
        // Primera condición muerta manda el mensaje: es la más urgente de todas.
        if (deadOn === null) {
          deadOn = cond.metric
          deadResolution = resolution
        }
        continue
      }
      noteReference(cond.metric)
      const holds = conditionMet(metrics, cond.metric, cond.threshold)
      if (holds) held += 1
      links.push({ from: `metric/${cond.metric}`, to: id, relation: cond.relation, holds })
    }

    const silence = rule.status === 'silenced' ? silenceInfo(rule, tick) : null
    const threshold = typeof rule.threshold === 'number' ? rule.threshold : NaN
    const detail =
      conditions.length === 1
        ? `> ${formatValue(threshold)}`
        : `> ${formatValue(threshold)} · ${held}/${conditions.length} condiciones`

    drafts.push({
      id,
      kind: 'alert',
      label: name,
      detail,
      note: deadOn !== null ? deadMetricNote(deadResolution, deadOn) : alertNote(rule, tick),
      broken:
        deadOn !== null || rule.status === 'firing' || (silence?.expired ?? false),
      status: rule.status,
      col: COL.rule,
    })
  }

  // ── SLOs ────────────────────────────────────────────────────────────────────
  for (const { name, rule } of slos) {
    const id = `slo/${name}`
    const resolution = resolveMetric(metrics, seriesNames, rule.metric)

    if (resolution !== 'scalar') {
      drafts.push({
        id,
        kind: 'slo',
        label: name,
        detail: `target ${formatValue(rule.target)}%`,
        note: deadMetricNote(resolution, rule.metric),
        broken: true,
        col: COL.rule,
      })
      continue
    }

    noteReference(rule.metric)
    const current = metrics.get(rule.metric)!
    // Del motor, no recalculado acá: el presupuesto de error es su fórmula.
    const budget = computeSloBudgetRemaining(rule, state)
    const withinTarget = budget >= 0

    drafts.push({
      id,
      kind: 'slo',
      label: name,
      // Un SLO es la comparación, no el número suelto.
      detail: `${formatValue(current)}% vs target ${formatValue(rule.target)}%`,
      note: `presupuesto ${formatValue(budget)} · ${withinTarget ? 'dentro del target' : 'fuera del target'}`,
      broken: !withinTarget,
      col: COL.rule,
    })
    links.push({ from: `metric/${rule.metric}`, to: id, relation: 'targets', holds: withinTarget })
  }

  // ── Fuentes ─────────────────────────────────────────────────────────────────
  const watchers = new Map<string, number>()
  for (const link of links) {
    watchers.set(link.from, (watchers.get(link.from) ?? 0) + 1)
  }

  // Las métricas referenciadas van primero y en el orden de las reglas que las
  // consumen, para que el fan-in de una regla multi-condición quede junto. El
  // resto, alfabético. El orden es determinístico en los dos tramos.
  const scalarOrder = [
    ...referenced,
    ...[...metrics.keys()].filter((n) => !referenced.includes(n)).sort((a, b) => a.localeCompare(b)),
  ]

  const sourceDrafts: Draft[] = []
  for (const name of scalarOrder) {
    const count = watchers.get(`metric/${name}`) ?? 0
    sourceDrafts.push({
      id: `metric/${name}`,
      kind: 'metric',
      label: name,
      // El registro escalar no guarda el tipo: `MetricType` sólo existe en
      // `labeledMetrics`. Decirlo es más honesto que inferirlo del nombre.
      detail: `escalar = ${formatValue(metrics.get(name)!)}`,
      note: count === 0 ? 'sin vigilancia · ninguna regla la mira' : `${count} regla${count === 1 ? '' : 's'}`,
      broken: false,
      col: COL.source,
    })
  }

  for (const s of series) {
    sourceDrafts.push({
      id: s.id,
      kind: 'series',
      label: s.label,
      detail: `${s.type} = ${formatValue(s.value)}`,
      // Que las alertas no vean las series es el mecanismo, no un detalle:
      // la misma métrica con labels distintas son series distintas, y
      // `conditionHolds` sólo mira el registro escalar.
      note: 'serie con labels · invisible para las reglas',
      broken: false,
      col: COL.source,
    })
  }

  return layout([...sourceDrafts, ...drafts], links)
}

/** Asigna fila y coordenadas. La fila es el índice dentro de su columna. */
function layout(drafts: Draft[], links: Link[]): DependencyGraph {
  const nodes: GraphNode[] = []
  const rowsPerCol = new Map<number, number>()

  for (const draft of drafts) {
    const row = rowsPerCol.get(draft.col) ?? 0
    rowsPerCol.set(draft.col, row + 1)
    nodes.push({
      ...draft,
      row,
      x: PAD + draft.col * (NODE_W + COL_GAP),
      y: PAD + row * (NODE_H + ROW_GAP),
      w: NODE_W,
      h: NODE_H,
    })
  }

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const edges: GraphEdge[] = []
  for (const link of links) {
    const from = byId.get(link.from)
    const to = byId.get(link.to)
    if (!from || !to) continue
    edges.push({
      id: `${link.from}->${link.to}`,
      from: link.from,
      to: link.to,
      relation: link.relation,
      holds: link.holds,
      x1: from.x + from.w,
      y1: from.y + from.h / 2,
      x2: to.x,
      y2: to.y + to.h / 2,
    })
  }

  const cols = rowsPerCol.size
  const maxRows = Math.max(0, ...rowsPerCol.values())
  const width = cols === 0 ? 0 : PAD * 2 + cols * NODE_W + (cols - 1) * COL_GAP
  const height = maxRows === 0 ? 0 : PAD * 2 + maxRows * NODE_H + (maxRows - 1) * ROW_GAP

  return { nodes, edges, viewBox: `0 0 ${width} ${height}`, width, height }
}

// ── Logs ──────────────────────────────────────────────────────────────────────

/**
 * Clasifica una línea por el prefijo que ella misma trae. No infiere nada: si no
 * arranca con uno de los tres prefijos convencionales, queda `plain`.
 */
function logLevelOf(message: string): LogLevel {
  if (message.startsWith('ERROR')) return 'error'
  if (message.startsWith('WARN')) return 'warn'
  if (message.startsWith('INFO')) return 'info'
  return 'plain'
}

/**
 * Agrupa los logs por servicio, en orden alfabético de servicio y preservando el
 * orden original dentro de cada grupo.
 *
 * Los logs van en un panel aparte y **no** son nodos del grafo: el motor no
 * guarda ninguna relación entre una línea de log y una métrica. Ligar
 * `checkout` con `checkout_latency_ms` sería una heurística de nombre, es decir
 * exactamente lo que este módulo existe para no hacer. La correlación la hace el
 * jugador, que es la habilidad que el tier `challenges` entrena.
 */
export function groupLogsByService(state: MonitoringState | undefined): LogGroup[] {
  if (!state || typeof state !== 'object') return []

  const groups = new Map<string, LogEntry[]>()
  for (const raw of arrayOf(state.logs)) {
    if (typeof raw !== 'object' || raw === null) continue
    const line = raw as { service?: unknown; message?: unknown }
    if (typeof line.service !== 'string' || typeof line.message !== 'string') continue
    const entries = groups.get(line.service) ?? []
    entries.push({ level: logLevelOf(line.message), message: line.message })
    groups.set(line.service, entries)
  }

  return [...groups.entries()]
    .map(([service, entries]) => ({ service, entries }))
    .sort((a, b) => a.service.localeCompare(b.service))
}
