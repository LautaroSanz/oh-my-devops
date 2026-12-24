/**
 * Deriva el DAG del pipeline: nodos, aristas y layout por olas de ejecución.
 *
 * Un pipeline de CI/CD **no es una lista**, es un grafo dirigido acíclico. La
 * vista anterior (`StagePanel`) dibujaba los stages como tarjetas en fila, y en
 * una fila el paralelismo es invisible: `advanced-01` tiene dos ramas de test
 * que corren al mismo tiempo y se veían igual que dos pasos secuenciales.
 *
 * La regla que sostiene este módulo: **las aristas salen del mecanismo real del
 * motor, no de `stage.dependsOn`.** El orden de ejecución lo decide
 * `effectiveDependencies()` (en `lib/engine/simulator.ts`), que cuando un stage
 * no declara `dependsOn` cae al stage anterior del array. Leer `dependsOn` a
 * secas dibujaría `basics-01` (`build`, `test`, `deploy`, ninguno con
 * `dependsOn`) como tres stages independientes y en paralelo — el modelo mental
 * exactamente al revés del que el motor implementa. Por eso importamos la
 * función del motor en lugar de reimplementar la regla: si el motor cambia, el
 * grafo cambia con él.
 *
 * El segundo tipo de relación son los **artefactos**: `producesArtifact` →
 * `requiresArtifacts`. No es lo mismo que una dependencia: el motor ordena por
 * dependencias y nada más, así que un stage puede necesitar un artefacto de otro
 * al que *no* espera. Eso es `advanced-04`: `package` depende de `build` pero
 * requiere el `changelog` de `generate-changelog`, que es su hermano, no su
 * ancestro. La arista existe, pero el orden no está garantizado — y se dibuja
 * distinto justamente por eso.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { PipelineState, Stage, StageStatus } from '../engine/resources'
import { effectiveDependencies, formatStageDuration } from '../engine/simulator'

// ── Geometría ────────────────────────────────────────────────────────────────
// Flujo horizontal (izquierda → derecha) porque es el eje del tiempo en toda
// UI de CI/CD real; el eje vertical queda libre para apilar lo que corre en
// paralelo, que es lo que la vista vino a hacer visible.
const NODE_W = 176
const NODE_H = 46
const COL_GAP = 66
const ROW_GAP = 16
const PAD_X = 16
/** Espacio arriba para los rótulos de columna ("paso 1", "paso 2", …). */
const PAD_TOP = 30
const PAD_BOTTOM = 16

const VALID_STATUSES: ReadonlySet<string> = new Set<StageStatus>([
  'pending',
  'running',
  'success',
  'failed',
  'waiting-approval',
  'cancelled',
])

const DEFAULT_REQUIRED_APPROVALS = 1

/** Por qué existe una arista de dependencia. */
export type DependencyOrigin = 'declared' | 'implicit'

export type DagEdgeKind = 'depends' | 'artifact'

export type DagIssueKind =
  /** `dependsOn` nombra un stage que no existe: nunca va a poder correr. */
  | 'missing-dependency'
  /** El stage se alcanza a sí mismo siguiendo dependencias. */
  | 'dependency-cycle'
  /** Depende (transitivamente) de algo que nunca puede correr. */
  | 'blocked-upstream'
  /** Requiere un artefacto que ningún stage produce y que no viene dado. */
  | 'artifact-never-produced'
  /** Requiere un artefacto de un stage que no es su ancestro: orden no garantizado. */
  | 'artifact-unordered'
  | 'failed'
  | 'awaiting-approval'

/** Un issue estructural condena al stage: no hay comando que lo desbloquee. */
const STRUCTURAL: ReadonlySet<DagIssueKind> = new Set<DagIssueKind>([
  'missing-dependency',
  'dependency-cycle',
  'blocked-upstream',
  'artifact-never-produced',
])

export interface DagIssue {
  kind: DagIssueKind
  /** Texto corto en castellano, listo para mostrar. */
  text: string
}

export interface DagNode {
  id: string
  name: string
  status: StageStatus
  /** Línea secundaria: estado + cache + aprobaciones + opcional. */
  detail: string
  /** Duración formateada igual que la columna DURATION de `pipeline status`. */
  durationLabel: string
  cached: boolean
  optional: boolean
  producesArtifact?: string
  approvals?: { granted: number; required: number }
  issues: DagIssue[]
  /** Tiene al menos un issue estructural: el pipeline no puede terminar así. */
  broken: boolean
  /** Nunca va a poder ejecutarse (dependencia inexistente, ciclo, upstream muerto). */
  unreachable: boolean
  col: number
  row: number
  x: number
  y: number
  w: number
  h: number
}

export interface DagEdge {
  id: string
  from: string
  to: string
  kind: DagEdgeKind
  /** Sólo en aristas de dependencia. */
  origin?: DependencyOrigin
  /** Sólo en aristas de artefacto. */
  artifact?: string
  /** Arista de artefacto cuyo productor no es ancestro: el orden no está garantizado. */
  unordered: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface DagColumn {
  index: number
  label: string
  x: number
  count: number
  /** La columna de los stages que no se pueden ordenar. */
  unreachable: boolean
}

export interface DagProblem {
  nodeId: string
  stage: string
  kind: DagIssueKind
  text: string
  structural: boolean
}

export interface PipelineDag {
  nodes: DagNode[]
  edges: DagEdge[]
  columns: DagColumn[]
  /** Todos los issues, en orden de layout: alimenta la tira de diagnóstico. */
  problems: DagProblem[]
  viewBox: string
  width: number
  height: number
}

const EMPTY: PipelineDag = {
  nodes: [],
  edges: [],
  columns: [],
  problems: [],
  viewBox: '0 0 0 0',
  width: 0,
  height: 0,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyStrings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.filter((v): v is string => typeof v === 'string' && v.length > 0)
}

/**
 * Copia saneada de un stage. Una vista nunca debería explotar por contenido
 * malformado, y `effectiveDependencies` haría `.every` sobre un `dependsOn` que
 * no sea array. Los niveles reales ya pasan por `collectLevelErrors`, así que
 * esto sólo aplica a estado armado a mano o a un save viejo.
 *
 * Ojo con la divergencia deliberada: los stages sin `name` usable se descartan,
 * lo que corre los índices y por lo tanto el "stage anterior" implícito. Sobre
 * esa entrada el motor directamente crashea, así que no hay comportamiento
 * "correcto" que replicar — se elige no explotar.
 */
function sanitize(raw: unknown): Stage | null {
  if (!isRecord(raw)) return null
  const name = raw.name
  if (typeof name !== 'string' || name.length === 0) return null

  const status = typeof raw.status === 'string' && VALID_STATUSES.has(raw.status) ? (raw.status as StageStatus) : 'pending'

  const stage: Stage = {
    name,
    status,
    logs: nonEmptyStrings(raw.logs) ?? [],
    requiresApproval: raw.requiresApproval === true,
    willFailOnce: raw.willFailOnce === true,
  }

  // `dependsOn: []` explícito no es lo mismo que ausente: el primero declara
  // "sin prerrequisitos" (raíz paralela), el segundo cae al stage anterior. Un
  // `dependsOn` presente pero ilegible se lee como declaración vacía, no como
  // ausencia: inventar la arista implícita sería afirmar una relación que el
  // contenido no respalda.
  if (raw.dependsOn !== undefined) stage.dependsOn = nonEmptyStrings(raw.dependsOn) ?? []
  if (typeof raw.producesArtifact === 'string' && raw.producesArtifact.length > 0) {
    stage.producesArtifact = raw.producesArtifact
  }
  const requires = nonEmptyStrings(raw.requiresArtifacts)
  if (requires && requires.length > 0) stage.requiresArtifacts = requires
  if (typeof raw.requiredApprovals === 'number' && Number.isFinite(raw.requiredApprovals)) {
    stage.requiredApprovals = raw.requiredApprovals
  }
  if (typeof raw.approvalsGranted === 'number' && Number.isFinite(raw.approvalsGranted)) {
    stage.approvalsGranted = raw.approvalsGranted
  }
  if (raw.cached === true) stage.cached = true
  if (raw.optional === true) stage.optional = true
  if (typeof raw.startedAt === 'number' && Number.isFinite(raw.startedAt)) stage.startedAt = raw.startedAt
  if (typeof raw.duration === 'number' && Number.isFinite(raw.duration)) stage.duration = raw.duration

  return stage
}

/** Índice del primer stage con ese nombre, igual que el `.find()` del motor. */
function firstIndexByName(stages: Stage[]): Map<string, number> {
  const map = new Map<string, number>()
  stages.forEach((s, i) => {
    if (!map.has(s.name)) map.set(s.name, i)
  })
  return map
}

interface Prereq {
  name: string
  /** `undefined` cuando ningún stage se llama así. */
  index: number | undefined
}

export function buildPipelineDag(state: PipelineState | undefined): PipelineDag {
  // No basta con `!state`: un lookup tipo `levels['constructor']` resuelve a un
  // miembro heredado de Object.prototype, que es truthy y no tiene `.stages`.
  if (!isRecord(state) || !Array.isArray(state.stages)) return EMPTY

  const stages = state.stages.map(sanitize).filter((s): s is Stage => s !== null)
  if (stages.length === 0) return EMPTY

  const time = typeof state.time === 'number' && Number.isFinite(state.time) ? state.time : 0
  const indexByName = firstIndexByName(stages)

  // ponytail: Map en vez de indexar el record — un artefacto llamado
  // "constructor" resolvería a Object.prototype con `state.artifacts[name]`.
  const givenArtifacts = new Set(
    Object.entries(isRecord(state.artifacts) ? state.artifacts : {})
      .filter(([, present]) => present === true)
      .map(([name]) => name),
  )

  const producerOf = new Map<string, number>()
  stages.forEach((s, i) => {
    if (s.producesArtifact && !producerOf.has(s.producesArtifact)) producerOf.set(s.producesArtifact, i)
  })

  /** El mecanismo real de orden, tomado prestado del motor. */
  const prereqsOf = (i: number): Prereq[] =>
    effectiveDependencies(stages[i], i, stages).map((name) => ({ name, index: indexByName.get(name) }))

  const ancestorsOf = (i: number): Set<number> => {
    const seen = new Set<number>()
    const stack = prereqsOf(i)
      .map((p) => p.index)
      .filter((idx): idx is number => idx !== undefined)
    while (stack.length > 0) {
      const j = stack.pop()!
      if (seen.has(j)) continue
      seen.add(j)
      for (const p of prereqsOf(j)) if (p.index !== undefined) stack.push(p.index)
    }
    return seen
  }

  const depth = resolveDepths(stages.length, prereqsOf)
  const issuesByIndex = stages.map((stage, i) =>
    collectIssues(stage, i, prereqsOf(i), ancestorsOf(i), depth, stages, producerOf, givenArtifacts),
  )

  const { nodes, columns } = layout(stages, depth, issuesByIndex, time)
  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const edges = buildEdges(stages, nodeById, prereqsOf, ancestorsOf, producerOf)

  const problems: DagProblem[] = []
  for (const node of nodes) {
    for (const issue of node.issues) {
      problems.push({
        nodeId: node.id,
        stage: node.name,
        kind: issue.kind,
        text: issue.text,
        structural: STRUCTURAL.has(issue.kind),
      })
    }
  }

  const width = PAD_X * 2 + columns.length * NODE_W + Math.max(0, columns.length - 1) * COL_GAP
  const maxRows = columns.reduce((max, c) => Math.max(max, c.count), 0)
  const height = PAD_TOP + PAD_BOTTOM + maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP

  return { nodes, edges, columns, problems, viewBox: `0 0 ${width} ${height}`, width, height }
}

/**
 * Profundidad topológica por barrido hasta punto fijo — el mismo idioma que usa
 * `advance()` en el motor, no un DFS. Un stage queda resuelto cuando todos sus
 * prerrequisitos están resueltos. Lo que sobra al estabilizarse es lo que está
 * en un ciclo, o depende de un ciclo, o depende de un stage inexistente.
 */
function resolveDepths(count: number, prereqsOf: (i: number) => Prereq[]): Map<number, number> {
  const depth = new Map<number, number>()
  let progress = true
  while (progress) {
    progress = false
    for (let i = 0; i < count; i++) {
      if (depth.has(i)) continue
      const prereqs = prereqsOf(i)
      if (prereqs.some((p) => p.index === undefined)) continue
      if (!prereqs.every((p) => depth.has(p.index!))) continue
      const own = prereqs.length === 0 ? 0 : 1 + Math.max(...prereqs.map((p) => depth.get(p.index!)!))
      depth.set(i, own)
      progress = true
    }
  }
  return depth
}

function collectIssues(
  stage: Stage,
  index: number,
  prereqs: Prereq[],
  ancestors: Set<number>,
  depth: Map<number, number>,
  stages: Stage[],
  producerOf: Map<string, number>,
  givenArtifacts: Set<string>,
): DagIssue[] {
  const issues: DagIssue[] = []

  const missing = prereqs.filter((p) => p.index === undefined).map((p) => p.name)
  if (missing.length > 0) {
    issues.push({
      kind: 'missing-dependency',
      text: `depende de '${missing.join("', '")}', que no existe en este pipeline`,
    })
  } else if (!depth.has(index)) {
    if (ancestors.has(index)) {
      issues.push({ kind: 'dependency-cycle', text: 'está en un ciclo de dependencias: nunca arranca' })
    } else {
      const stuck = prereqs.filter((p) => !depth.has(p.index!)).map((p) => p.name)
      issues.push({
        kind: 'blocked-upstream',
        text: `espera a '${stuck.join("', '")}', que nunca puede correr`,
      })
    }
  }

  for (const artifact of stage.requiresArtifacts ?? []) {
    const producer = producerOf.get(artifact)
    if (producer === undefined || producer === index) {
      if (givenArtifacts.has(artifact)) continue
      issues.push({
        kind: 'artifact-never-produced',
        text: `requiere el artefacto '${artifact}', que ningún stage produce`,
      })
      continue
    }
    if (!ancestors.has(producer)) {
      issues.push({
        kind: 'artifact-unordered',
        text: `requiere '${artifact}' de '${stages[producer].name}', pero no lo espera: puede correr antes`,
      })
    }
  }

  if (stage.status === 'failed') {
    issues.push({ kind: 'failed', text: 'falló — mirá los logs y reintentá' })
  }
  if (stage.status === 'waiting-approval') {
    const required = stage.requiredApprovals ?? DEFAULT_REQUIRED_APPROVALS
    const granted = stage.approvalsGranted ?? 0
    issues.push({
      kind: 'awaiting-approval',
      text: `esperando aprobación (${granted}/${required})`,
    })
  }

  return issues
}

function buildDetail(stage: Stage, issues: DagIssue[]): string {
  const parts: string[] = [stage.status]
  if (stage.cached) parts.push('cache hit')
  if (stage.status === 'waiting-approval' || stage.requiredApprovals !== undefined) {
    parts.push(`${stage.approvalsGranted ?? 0}/${stage.requiredApprovals ?? DEFAULT_REQUIRED_APPROVALS}`)
  }
  if (stage.optional) parts.push('opcional')
  if (issues.some((i) => STRUCTURAL.has(i.kind))) parts.push('bloqueado')
  return parts.join(' · ')
}

/**
 * Columnas = olas de ejecución (todo lo que está en la misma columna puede
 * correr al mismo tiempo), filas = orden del array, igual que la tabla de
 * `pipeline status`. Las columnas vacías se compactan; los stages que no se
 * pueden ordenar van a una columna final aparte.
 */
function layout(
  stages: Stage[],
  depth: Map<number, number>,
  issuesByIndex: DagIssue[][],
  time: number,
): { nodes: DagNode[]; columns: DagColumn[] } {
  const usedDepths = [...new Set(depth.values())].sort((a, b) => a - b)
  const colOfDepth = new Map(usedDepths.map((d, i) => [d, i]))
  const unreachableCol = depth.size === stages.length ? -1 : usedDepths.length

  const colOf = (i: number): number => {
    const d = depth.get(i)
    return d === undefined ? unreachableCol : colOfDepth.get(d)!
  }

  const columnCount = unreachableCol === -1 ? usedDepths.length : usedDepths.length + 1
  const members: number[][] = Array.from({ length: columnCount }, () => [])
  stages.forEach((_, i) => members[colOf(i)].push(i))

  const maxRows = members.reduce((max, m) => Math.max(max, m.length), 0)

  const nodes: DagNode[] = []
  const columns: DagColumn[] = []

  members.forEach((indices, col) => {
    const x = PAD_X + col * (NODE_W + COL_GAP)
    const isUnreachable = col === unreachableCol
    columns.push({
      index: col,
      label: isUnreachable ? 'sin orden' : `paso ${col + 1}`,
      x,
      count: indices.length,
      unreachable: isUnreachable,
    })

    // Columnas centradas verticalmente: en un fan-out/fan-in deja el nodo
    // único alineado con el centro del abanico, que es como se lee el flujo.
    const offset = ((maxRows - indices.length) * (NODE_H + ROW_GAP)) / 2

    indices.forEach((i, row) => {
      const stage = stages[i]
      const issues = issuesByIndex[i]
      const structural = issues.some((issue) => STRUCTURAL.has(issue.kind))
      const node: DagNode = {
        id: nodeId(stages, i),
        name: stage.name,
        status: stage.status,
        detail: buildDetail(stage, issues),
        durationLabel: formatStageDuration(stage, time),
        cached: stage.cached === true,
        optional: stage.optional === true,
        issues,
        broken: structural,
        unreachable: isUnreachable,
        col,
        row,
        x,
        y: PAD_TOP + offset + row * (NODE_H + ROW_GAP),
        w: NODE_W,
        h: NODE_H,
      }
      if (stage.producesArtifact) node.producesArtifact = stage.producesArtifact
      if (stage.status === 'waiting-approval' || stage.requiredApprovals !== undefined) {
        node.approvals = {
          granted: stage.approvalsGranted ?? 0,
          required: stage.requiredApprovals ?? DEFAULT_REQUIRED_APPROVALS,
        }
      }
      nodes.push(node)
    })
  })

  return { nodes, columns }
}

/** Nombres duplicados son inválidos, pero los ids tienen que seguir siendo únicos. */
function nodeId(stages: Stage[], index: number): string {
  const first = stages.findIndex((s) => s.name === stages[index].name)
  return first === index ? `stage/${stages[index].name}` : `stage/${stages[index].name}#${index}`
}

function buildEdges(
  stages: Stage[],
  nodeById: Map<string, DagNode>,
  prereqsOf: (i: number) => Prereq[],
  ancestorsOf: (i: number) => Set<number>,
  producerOf: Map<string, number>,
): DagEdge[] {
  const nodeAt = (i: number): DagNode | undefined => nodeById.get(nodeId(stages, i))

  // Salida por el borde derecho, entrada por el izquierdo: cuando una arista va
  // "hacia atrás" (de una columna mayor a una menor) eso se nota, y tiene que
  // notarse.
  const geometry = (from: DagNode, to: DagNode) => ({
    x1: from.x + from.w,
    y1: from.y + from.h / 2,
    x2: to.x,
    y2: to.y + to.h / 2,
  })

  const edges: DagEdge[] = []

  stages.forEach((stage, i) => {
    const origin: DependencyOrigin = stage.dependsOn === undefined ? 'implicit' : 'declared'
    const to = nodeAt(i)
    if (!to) return
    for (const prereq of prereqsOf(i)) {
      // Un `dependsOn` colgado no dibuja arista: no hay a qué apuntar, y una
      // flecha al vacío enseñaría que la relación existe.
      if (prereq.index === undefined) continue
      const from = nodeAt(prereq.index)
      if (!from) continue
      edges.push({
        id: `depends:${from.id}->${to.id}`,
        from: from.id,
        to: to.id,
        kind: 'depends',
        origin,
        unordered: false,
        ...geometry(from, to),
      })
    }
  })

  stages.forEach((stage, i) => {
    const to = nodeAt(i)
    if (!to) return
    for (const artifact of stage.requiresArtifacts ?? []) {
      const producer = producerOf.get(artifact)
      if (producer === undefined || producer === i) continue
      const from = nodeAt(producer)
      if (!from) continue
      edges.push({
        id: `artifact:${artifact}:${from.id}->${to.id}`,
        from: from.id,
        to: to.id,
        kind: 'artifact',
        artifact,
        unordered: !ancestorsOf(i).has(producer),
        ...geometry(from, to),
      })
    }
  })

  return edges
}
