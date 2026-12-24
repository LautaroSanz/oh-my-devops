/**
 * Deriva el DAG de dependencias del estado: nodos, aristas, contenedores de
 * módulo, variables y layout.
 *
 * Por qué un DAG y no una jerarquía de capas: en IaC no hay "niveles" fijos de
 * recursos. Lo único que ordena la infraestructura es la dependencia declarada,
 * y es exactamente lo que `terraform graph` dibuja. El eje Y es la profundidad
 * topológica, o sea el **orden de apply**: nada aparece arriba de algo que
 * necesita.
 *
 * La regla de oro: las aristas salen de `dependsOn`, el mecanismo real. Nunca
 * de nombres parecidos ni del orden en el archivo. Un `dependsOn` que apunta a
 * un recurso inexistente es un error de configuración: se marca el nodo roto y
 * **no** se dibuja la arista — dibujarla enseñaría que la dependencia existe.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { IacState, ResourceState, ResourceStatus } from '../engine/resources'

// ── Geometría ────────────────────────────────────────────────────────────────
const NODE_W = 176
/** Alto sin líneas de drift: nombre + detalle. */
const NODE_BASE_H = 40
const DRIFT_LINE_H = 12
const COL_GAP = 14
const ROW_GAP = 46
const PAD = 16
/** Aire entre el borde de un módulo y sus recursos. */
const BOX_PAD = 10
const BOX_LABEL_H = 17
const BAND_GAP = 24

/** Cuántas diferencias de atributos se muestran dentro del nodo antes de resumir. */
export const MAX_DRIFT_LINES = 3

/** Banda sin módulo. Cadena vacía porque `module` es siempre no vacío si está. */
const NO_MODULE = ''

/** Mismo formato de token que `resolveAttributes` en el simulador. Se duplica a
 *  propósito: acá hace falta resolver clave por clave y **sin** cortar en el
 *  primer faltante, porque la vista tiene que poder mostrar el token sin
 *  resolver — eso es justo lo que el jugador necesita ver. */
const VAR_TOKEN = /^\$\{var\.([a-zA-Z0-9_-]+)\}$/

/** Marcadores para atributos que existen en un lado y no en el otro. */
export const ABSENT_REAL = '(sin valor)'
export const ABSENT_DESIRED = '(no declarado)'

export interface DriftDetail {
  key: string
  /** Lo que hay en la infraestructura real (`attributes`). */
  real: string
  /** Lo que declara la configuración (`desiredAttributes`, ya interpolado). */
  desired: string
}

/** Por qué un nodo pide atención. Sólo errores estructurales del grafo: el
 *  `status` ya cuenta la historia del drift por su lado. */
export type NodeProblem = 'missing-dep' | 'cycle'

export interface GraphNode {
  /** La clave del estado — lo que el jugador escribe en `iac destroy <id>`. */
  id: string
  type: string
  name: string
  status: ResourceStatus
  module?: string
  /** Profundidad topológica = turno de apply. 0 = no depende de nada. */
  depth: number
  /** `dependsOn` que apuntan a recursos que no existen en el estado. */
  missingDeps: string[]
  /** Dependencias que existen pero están `unmanaged`: el apply se va a plantar. */
  blockedBy: string[]
  /** El nodo participa de un ciclo de dependencias. */
  inCycle: boolean
  /** Diferencias entre `attributes` y `desiredAttributes`. */
  drift: DriftDetail[]
  problems: NodeProblem[]
  /** Hay un error estructural que impide aplicar (no incluye el drift). */
  broken: boolean
  detail: string
  row: number
  col: number
  x: number
  y: number
  w: number
  h: number
}

export type EdgeState = 'ok' | 'blocking' | 'cycle'

export interface GraphEdge {
  id: string
  /** El recurso que declara el `dependsOn`. Se crea **después**. */
  dependent: string
  /** El recurso del que depende. Se crea **antes**. */
  dependency: string
  state: EdgeState
  /** `dependsOn` que se apunta a sí mismo. */
  selfLoop: boolean
  /** Sale de la dependencia (arriba) y entra al dependiente (abajo): el trazo
   *  se lee como el orden de aplicación. */
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface ModuleBox {
  module: string
  count: number
  x: number
  y: number
  w: number
  h: number
}

export interface VariableRow {
  name: string
  value: string
  allowedValues?: string[]
  /** `false` sólo si hay `allowedValues` y el valor actual no está entre ellos. */
  valid: boolean
  /** Recursos que interpolan `${var.<name>}` en algún atributo declarado. */
  usedBy: string[]
}

export interface WorkspaceRow {
  name: string
  current: boolean
  resourceCount: number
  /** Quién tiene el lock de ese workspace, si hay alguno. */
  lockedBy?: string
}

export interface DependencyGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  modules: ModuleBox[]
  variables: VariableRow[]
  workspaces: WorkspaceRow[]
  workspace: string
  /** Lock del workspace actual. Con lock, `apply`/`destroy`/`import` fallan. */
  lockedBy?: string
  /** Hay al menos un ciclo: Terraform de verdad falla acá. */
  hasCycle: boolean
  /** Profundidad máxima = cuántas rondas de apply hacen falta como mínimo. */
  maxDepth: number
  viewBox: string
  width: number
  height: number
}

export function formatDriftLine(d: DriftDetail): string {
  return `${d.key}: ${d.real} → ${d.desired}`
}

function emptyGraph(): DependencyGraph {
  return {
    nodes: [],
    edges: [],
    modules: [],
    variables: [],
    workspaces: [],
    workspace: 'default',
    hasCycle: false,
    maxDepth: 0,
    viewBox: '0 0 0 0',
    width: 0,
    height: 0,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Sólo las claves cuyo valor es string: el resto se ignora en vez de romper. */
function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

/**
 * Map en vez de indexar el record: un recurso llamado `constructor` o un
 * `dependsOn: ["toString"]` resolverían a un miembro heredado de
 * `Object.prototype` con `state.resources[key]` — truthy y sin `.status`.
 */
function toMap<T>(record: unknown): Map<string, T> {
  return isRecord(record) ? new Map(Object.entries(record) as [string, T][]) : new Map()
}

interface Entry {
  id: string
  resource: ResourceState
  /** `dependsOn` declarado, deduplicado y ordenado. */
  declared: string[]
}

/** Descarta entradas que no son recursos y normaliza lo que sí. */
function collectEntries(resources: unknown): Entry[] {
  const entries: Entry[] = []
  for (const [id, raw] of toMap<unknown>(resources)) {
    if (!isRecord(raw)) continue
    const status = raw.status
    if (typeof status !== 'string') continue

    const declared = Array.isArray(raw.dependsOn)
      ? [...new Set(raw.dependsOn.filter((d): d is string => typeof d === 'string'))].sort()
      : []

    entries.push({
      id,
      declared,
      resource: {
        type: typeof raw.type === 'string' ? raw.type : '?',
        name: typeof raw.name === 'string' ? raw.name : id,
        attributes: stringRecord(raw.attributes),
        desiredAttributes: stringRecord(raw.desiredAttributes),
        status: status as ResourceStatus,
        module: typeof raw.module === 'string' && raw.module !== '' ? raw.module : undefined,
      },
    })
  }
  return entries.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * Un nodo está en un ciclo si, siguiendo dependencias, se llega a sí mismo.
 * Búsqueda directa por nodo en vez de Tarjan: los estados de un nivel tienen
 * un puñado de recursos y esto es imposible de leer mal.
 */
function findCycleNodes(ids: string[], depsOf: Map<string, string[]>): Set<string> {
  const inCycle = new Set<string>()
  for (const start of ids) {
    const seen = new Set<string>()
    const stack = [...(depsOf.get(start) ?? [])]
    while (stack.length > 0) {
      const cur = stack.pop()!
      if (cur === start) {
        inCycle.add(start)
        break
      }
      if (seen.has(cur)) continue
      seen.add(cur)
      stack.push(...(depsOf.get(cur) ?? []))
    }
  }
  return inCycle
}

/**
 * Profundidad = 1 + la mayor profundidad de sus dependencias. Es el turno de
 * apply del recurso. Si aparece un ciclo, la arista de retroceso se corta en 0
 * para poder dibujar algo; el nodo igual queda marcado como roto.
 */
function computeDepths(ids: string[], depsOf: Map<string, string[]>): Map<string, number> {
  const depth = new Map<string, number>()
  const visiting = new Set<string>()

  const go = (id: string): number => {
    const cached = depth.get(id)
    if (cached !== undefined) return cached
    if (visiting.has(id)) return 0

    visiting.add(id)
    let d = 0
    for (const dep of depsOf.get(id) ?? []) {
      d = Math.max(d, go(dep) + 1)
    }
    visiting.delete(id)
    depth.set(id, d)
    return d
  }

  for (const id of ids) go(id)
  return depth
}

/** Resuelve `${var.X}` para mostrar. Si la variable no está, devuelve el token
 *  crudo: eso es la información honesta (falta setearla). */
function resolveForDisplay(value: string, variables: Map<string, { value?: unknown }>): string {
  const match = VAR_TOKEN.exec(value)
  if (!match) return value
  const variable = variables.get(match[1]!)
  return typeof variable?.value === 'string' ? variable.value : value
}

function diffAttributes(
  resource: ResourceState,
  variables: Map<string, { value?: unknown }>,
): DriftDetail[] {
  const keys = [
    ...new Set([...Object.keys(resource.attributes), ...Object.keys(resource.desiredAttributes)]),
  ].sort()

  const out: DriftDetail[] = []
  for (const key of keys) {
    const real = resource.attributes[key]
    const rawDesired = resource.desiredAttributes[key]
    const desired = rawDesired === undefined ? undefined : resolveForDisplay(rawDesired, variables)
    if (real === desired) continue
    out.push({
      key,
      real: real ?? ABSENT_REAL,
      desired: desired ?? ABSENT_DESIRED,
    })
  }
  return out
}

function nodeDetail(
  resource: ResourceState,
  drift: DriftDetail[],
  missingDeps: string[],
  blockedBy: string[],
  inCycle: boolean,
): string {
  if (inCycle) return 'ciclo de dependencias'
  if (missingDeps.length > 0) return `depende de ${missingDeps[0]}, que no existe`
  switch (resource.status) {
    case 'planned':
      return blockedBy.length > 0 ? `bloqueado por ${blockedBy[0]}` : 'se va a crear'
    case 'applied':
      return 'en sync'
    case 'drifted':
      return `${drift.length} atributo${drift.length === 1 ? '' : 's'} fuera de sync`
    case 'unmanaged':
      return drift.length > 0 ? 'fuera del estado, con cambios' : 'fuera del estado'
  }
}

function nodeHeight(driftCount: number): number {
  const shown = Math.min(driftCount, MAX_DRIFT_LINES)
  const overflow = driftCount > MAX_DRIFT_LINES ? 1 : 0
  return NODE_BASE_H + (shown + overflow) * DRIFT_LINE_H
}

function variableRows(
  variables: Map<string, { value?: unknown; allowedValues?: unknown }>,
  entries: Entry[],
): VariableRow[] {
  const rows: VariableRow[] = []
  for (const [name, raw] of variables) {
    if (!isRecord(raw)) continue
    const value = typeof raw.value === 'string' ? raw.value : ''
    const allowedValues = Array.isArray(raw.allowedValues)
      ? raw.allowedValues.filter((v): v is string => typeof v === 'string')
      : undefined

    const usedBy = entries
      .filter((e) =>
        Object.values(e.resource.desiredAttributes).some((v) => VAR_TOKEN.exec(v)?.[1] === name),
      )
      .map((e) => e.id)

    rows.push({
      name,
      value,
      ...(allowedValues ? { allowedValues } : {}),
      valid: allowedValues ? allowedValues.includes(value) : true,
      usedBy,
    })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

function workspaceRows(state: IacState, currentCount: number): WorkspaceRow[] {
  const current = typeof state.currentWorkspace === 'string' ? state.currentWorkspace : 'default'
  const archived = toMap<unknown>(state.workspaces)
  const locks = toMap<unknown>(state.workspaceLocks)

  const rows: WorkspaceRow[] = [
    {
      name: current,
      current: true,
      resourceCount: currentCount,
      ...(holderOf(state.lock) ? { lockedBy: holderOf(state.lock)! } : {}),
    },
  ]

  for (const [name, resources] of archived) {
    if (name === current) continue
    const holder = holderOf(locks.get(name))
    rows.push({
      name,
      current: false,
      resourceCount: isRecord(resources) ? Object.keys(resources).length : 0,
      ...(holder ? { lockedBy: holder } : {}),
    })
  }

  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

function holderOf(lock: unknown): string | undefined {
  if (!isRecord(lock)) return undefined
  return typeof lock.holder === 'string' && lock.holder !== '' ? lock.holder : undefined
}

export function buildDependencyGraph(state: IacState | undefined | null): DependencyGraph {
  if (!isRecord(state)) return emptyGraph()

  const entries = collectEntries(state.resources)
  const variables = toMap<{ value?: unknown; allowedValues?: unknown }>(state.variables)

  const meta = {
    variables: variableRows(variables, entries),
    workspaces: workspaceRows(state as IacState, entries.length),
    workspace: typeof state.currentWorkspace === 'string' ? state.currentWorkspace : 'default',
    ...(holderOf(state.lock) ? { lockedBy: holderOf(state.lock)! } : {}),
  }

  if (entries.length === 0) return { ...emptyGraph(), ...meta }

  const ids = entries.map((e) => e.id)
  const known = new Set(ids)
  const byId = new Map(entries.map((e) => [e.id, e]))

  // Sólo las dependencias que existen de verdad forman el grafo. Las que no
  // existen no generan arista: son un error de configuración, no un enlace.
  const depsOf = new Map(entries.map((e) => [e.id, e.declared.filter((d) => known.has(d))]))

  const inCycle = findCycleNodes(ids, depsOf)
  const depthOf = computeDepths(ids, depsOf)

  // ── Nodos (sin coordenadas todavía) ───────────────────────────────────────
  const drafts = entries.map((e) => {
    const missingDeps = e.declared.filter((d) => !known.has(d))
    const blockedBy = (depsOf.get(e.id) ?? []).filter(
      (d) => byId.get(d)?.resource.status === 'unmanaged',
    )
    const drift =
      e.resource.status === 'drifted' || e.resource.status === 'unmanaged'
        ? diffAttributes(e.resource, variables)
        : []
    const cyclic = inCycle.has(e.id)

    const problems: NodeProblem[] = []
    if (missingDeps.length > 0) problems.push('missing-dep')
    if (cyclic) problems.push('cycle')

    return {
      id: e.id,
      type: e.resource.type,
      name: e.resource.name,
      status: e.resource.status,
      ...(e.resource.module ? { module: e.resource.module } : {}),
      depth: depthOf.get(e.id) ?? 0,
      missingDeps,
      blockedBy,
      inCycle: cyclic,
      drift,
      problems,
      broken: problems.length > 0,
      detail: nodeDetail(e.resource, drift, missingDeps, blockedBy, cyclic),
      h: nodeHeight(drift.length),
    }
  })

  const nodes = layout(drafts)
  const edges = buildEdges(entries, depsOf, byId, inCycle, nodes)

  const width = nodes.length === 0 ? 0 : Math.max(...nodes.map((n) => n.x + n.w)) + PAD
  const height = nodes.length === 0 ? 0 : Math.max(...nodes.map((n) => n.y + n.h)) + PAD
  const modules = moduleBoxes(nodes, height)
  const canvasW = modules.length === 0 ? width : Math.max(width, ...modules.map((m) => m.x + m.w + PAD))

  return {
    ...meta,
    nodes,
    edges,
    modules,
    hasCycle: inCycle.size > 0,
    maxDepth: Math.max(...drafts.map((d) => d.depth)),
    viewBox: `0 0 ${canvasW} ${height}`,
    width: canvasW,
    height,
  }
}

type Draft = Omit<GraphNode, 'row' | 'col' | 'x' | 'y' | 'w'>

/**
 * Eje X = banda por módulo, eje Y = profundidad topológica.
 *
 * Las bandas hacen que un módulo ocupe una franja de columnas contigua, así el
 * contenedor se dibuja sin superponerse con los recursos de otro módulo. La
 * profundidad sigue siendo global, para que el orden de apply se lea de arriba
 * hacia abajo sin importar el módulo.
 */
function layout(drafts: Draft[]): GraphNode[] {
  const rowsUsed = [...new Set(drafts.map((d) => d.depth))].sort((a, b) => a - b)
  const rowIndexOf = new Map(rowsUsed.map((depth, i) => [depth, i]))

  const rowHeights = rowsUsed.map((depth) =>
    Math.max(...drafts.filter((d) => d.depth === depth).map((d) => d.h)),
  )

  const bandNames = [...new Set(drafts.map((d) => d.module ?? NO_MODULE))].sort((a, b) => {
    // La banda sin módulo va al final: los módulos son el agrupamiento explícito.
    if (a === NO_MODULE) return 1
    if (b === NO_MODULE) return -1
    return a.localeCompare(b)
  })
  const hasModules = bandNames.some((b) => b !== NO_MODULE)

  const contentTop = PAD + (hasModules ? BOX_LABEL_H + BOX_PAD : 0)
  const rowY = rowHeights.map(
    (_, i) => contentTop + rowHeights.slice(0, i).reduce((sum, h) => sum + h + ROW_GAP, 0),
  )

  const nodes: GraphNode[] = []
  let x = PAD

  for (const band of bandNames) {
    const inBand = drafts.filter((d) => (d.module ?? NO_MODULE) === band)
    const cols = Math.max(
      ...rowsUsed.map((depth) => inBand.filter((d) => d.depth === depth).length),
    )
    const bandW = cols * NODE_W + (cols - 1) * COL_GAP
    const bandX = band === NO_MODULE ? x : x + BOX_PAD

    for (const [rowIdx, depth] of rowsUsed.entries()) {
      const inRow = inBand
        .filter((d) => d.depth === depth)
        .sort((a, b) => a.id.localeCompare(b.id))

      inRow.forEach((d, col) => {
        nodes.push({
          ...d,
          row: rowIdx,
          col,
          w: NODE_W,
          x: bandX + col * (NODE_W + COL_GAP),
          // Centrado vertical dentro de la fila: las filas tienen alto variable
          // según cuántas líneas de drift muestre el nodo más alto.
          y: rowY[rowIdx]! + (rowHeights[rowIdx]! - d.h) / 2,
        })
      })
    }

    x = bandX + bandW + (band === NO_MODULE ? 0 : BOX_PAD) + BAND_GAP
  }

  return nodes
}

/** Un contenedor por módulo, a lo alto de todo el canvas: la banda ya garantiza
 *  que sus columnas sean contiguas, así que la caja nunca encierra ajenos. */
function moduleBoxes(nodes: GraphNode[], height: number): ModuleBox[] {
  const names = [...new Set(nodes.map((n) => n.module).filter((m): m is string => !!m))].sort()
  return names.map((module) => {
    const inModule = nodes.filter((n) => n.module === module)
    const left = Math.min(...inModule.map((n) => n.x))
    const right = Math.max(...inModule.map((n) => n.x + n.w))
    return {
      module,
      count: inModule.length,
      x: left - BOX_PAD,
      y: PAD,
      w: right - left + BOX_PAD * 2,
      h: Math.max(0, height - PAD * 2),
    }
  })
}

function buildEdges(
  entries: Entry[],
  depsOf: Map<string, string[]>,
  byId: Map<string, Entry>,
  inCycle: Set<string>,
  nodes: GraphNode[],
): GraphEdge[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const edges: GraphEdge[] = []

  for (const entry of entries) {
    for (const dependency of depsOf.get(entry.id) ?? []) {
      const to = nodeById.get(entry.id)
      const from = nodeById.get(dependency)
      if (!to || !from) continue

      const cyclic = inCycle.has(entry.id) && inCycle.has(dependency)
      const state: EdgeState = cyclic
        ? 'cycle'
        : byId.get(dependency)?.resource.status === 'unmanaged'
          ? 'blocking'
          : 'ok'

      edges.push({
        id: `${dependency}->${entry.id}`,
        dependent: entry.id,
        dependency,
        state,
        selfLoop: dependency === entry.id,
        ...anchor(from, to),
      })
    }
  }

  return edges.sort((a, b) => a.id.localeCompare(b.id))
}

/** Puntos de salida/entrada: de la dependencia al dependiente. */
function anchor(
  from: GraphNode,
  to: GraphNode,
): { x1: number; y1: number; x2: number; y2: number } {
  if (from.id === to.id) {
    // Auto-dependencia: un rulo al costado derecho, no hay dos puntos que unir.
    return { x1: from.x + from.w, y1: from.y + 10, x2: from.x + from.w, y2: from.y + from.h - 10 }
  }
  const fromCx = from.x + from.w / 2
  const toCx = to.x + to.w / 2

  if (from.y + from.h <= to.y) {
    return { x1: fromCx, y1: from.y + from.h, x2: toCx, y2: to.y }
  }
  // Dependencia por debajo del dependiente: sólo pasa dentro de un ciclo.
  if (from.y >= to.y + to.h) {
    return { x1: fromCx, y1: from.y, x2: toCx, y2: to.y + to.h }
  }
  // Misma fila: se unen por los costados más cercanos.
  const fromRight = from.x < to.x
  return {
    x1: fromRight ? from.x + from.w : from.x,
    y1: from.y + from.h / 2,
    x2: fromRight ? to.x : to.x + to.w,
    y2: to.y + to.h / 2,
  }
}
