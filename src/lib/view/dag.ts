/**
 * Deriva el DAG de commits del repositorio: nodos, aristas y layout.
 *
 * Git *es* un grafo, y una terminal no lo puede mostrar. Este módulo existe para
 * que se vea, y tiene una regla que no se negocia: **la única arista estructural
 * sale del mecanismo real de git, el puntero `parent` de cada commit**. Nunca de
 * heurísticas de nombre, nunca del orden en que aparecen en `commits`, y nunca de
 * "esta rama tiene estos commits" — porque una rama no tiene commits (ver
 * `refs.ts`).
 *
 * Las refs se anclan como etiquetas al costado del commit al que apuntan. La
 * segunda arista, `replay`, no es historia: marca que un commit es la réplica de
 * otro (`rebase`, `cherry-pick`), que es la lección central de esos dos verbos —
 * "es el mismo cambio, pero es otro commit".
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { GitState } from '../engine/repo'
import { ancestorsOf, commitOrder, computeDepths, entriesOf, readCommits } from './commits'
import { buildRefs, KIND_ORDER, type DanglingRef, type RefDraft, type RefKind } from './refs'

export type { RefKind, DanglingRef } from './refs'

// ── Geometría ────────────────────────────────────────────────────────────────
const NODE_W = 116
const NODE_H = 40
/** Separación horizontal entre carriles, además del ancho de las etiquetas. */
const LANE_GAP = 26
/** Separación vertical entre generaciones. */
const DEPTH_GAP = 36
const PAD = 16
const REF_H = 17
const REF_GAP = 4
/** Separación entre el borde derecho del commit y sus etiquetas. */
const REF_OFFSET = 9
const REF_CHAR_W = 6.3
const REF_PAD_X = 9
/** Cuánto se arquea hacia abajo la arista de réplica. */
export const REPLAY_BOW = 26

export interface DagRef extends RefDraft {
  id: string
  x: number
  y: number
  w: number
  h: number
}

export interface DagNode {
  id: string
  message: string
  parent: string | null
  /** Commit original del que este es una réplica (`rebase` / `cherry-pick`). */
  replayedFrom?: string
  /** Generación: cantidad de aristas hasta la raíz. Define la fila. */
  depth: number
  /** Carril asignado. Define la columna. */
  lane: number
  /** Alguna ref lo alcanza siguiendo punteros `parent`. Si no, es basura. */
  reachable: boolean
  /** HEAD (vía `currentBranch`) resuelve a este commit. */
  head: boolean
  /** Su `parent` apunta a un commit inexistente, o la cadena tiene un ciclo. */
  broken: boolean
  x: number
  y: number
  w: number
  h: number
}

/** `parent`: el puntero real de git. `replay`: mismo cambio, otro commit. */
export type DagRelation = 'parent' | 'replay'

export interface DagEdge {
  id: string
  from: string
  to: string
  relation: DagRelation
  /** Alguno de los dos extremos quedó sin refs que lo alcancen. */
  dim: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface CommitDag {
  nodes: DagNode[]
  edges: DagEdge[]
  refs: DagRef[]
  dangling: DanglingRef[]
  /** Rama a la que apunta HEAD (`currentBranch`), exista o no. */
  headBranch: string
  /** Commit al que resuelve HEAD; null si la rama todavía no tiene commits. */
  headCommitId: string | null
  viewBox: string
  width: number
  height: number
}

const EMPTY: CommitDag = {
  nodes: [],
  edges: [],
  refs: [],
  dangling: [],
  headBranch: '',
  headCommitId: null,
  viewBox: '0 0 0 0',
  width: 0,
  height: 0,
}

function refWidth(label: string): number {
  return Math.round(label.length * REF_CHAR_W) + REF_PAD_X * 2
}

/**
 * Asigna un carril a cada commit.
 *
 * Recorrido determinístico: por generación y después por id. El primer hijo que
 * se procesa hereda el carril de su padre, así una cadena lineal se mantiene en
 * la misma columna y sólo las ramas divergentes abren carriles nuevos. Como toda
 * arista `parent` une generaciones consecutivas, basta con no repetir carril
 * dentro de una misma generación para que ninguna arista pise un nodo.
 */
function assignLanes(
  ordered: string[],
  parentOf: Map<string, string | null>,
  depth: Map<string, number>,
): Map<string, number> {
  const laneOf = new Map<string, number>()
  const usedByDepth = new Map<number, Set<number>>()

  for (const id of ordered) {
    const d = depth.get(id) ?? 0
    let used = usedByDepth.get(d)
    if (!used) {
      used = new Set<number>()
      usedByDepth.set(d, used)
    }

    const parent = parentOf.get(id) ?? null
    const preferred = parent !== null ? laneOf.get(parent) : undefined
    let lane = 0
    if (preferred !== undefined && !used.has(preferred)) {
      lane = preferred
    } else {
      while (used.has(lane)) lane++
    }

    used.add(lane)
    laneOf.set(id, lane)
  }

  return laneOf
}

export function buildDag(state: GitState | undefined): CommitDag {
  // No basta con `!state`: indexar un record con `'constructor'` devuelve un
  // miembro heredado de Object.prototype, que es truthy y no tiene `.commits`.
  if (!state || typeof state !== 'object') return EMPTY

  const commits = readCommits(state.commits)
  const currentBranch = typeof state.currentBranch === 'string' ? state.currentBranch : ''
  const { drafts, dangling } = buildRefs({ ...state, currentBranch }, commits)

  const headTarget = new Map(entriesOf<string>(state.branches)).get(currentBranch)
  const headCommitId =
    headTarget !== undefined && commits.has(headTarget) ? headTarget : null

  if (commits.size === 0) {
    return { ...EMPTY, dangling, headBranch: currentBranch }
  }

  // Alcanzabilidad: un commit al que ninguna ref llega es basura — es la misma
  // definición que usa el garbage collector de git de verdad. Después de un
  // `rebase` o un `reset`, los commits viejos quedan justo así.
  const reachable = new Set<string>()
  for (const ref of drafts) {
    for (const id of ancestorsOf(ref.commitId, commits)) reachable.add(id)
  }

  const { depth, broken } = computeDepths(commits)
  const ordered = [...commits.keys()].sort(
    (a, b) =>
      depth.get(a)! - depth.get(b)! || commitOrder(a) - commitOrder(b) || a.localeCompare(b),
  )
  const parentOf = new Map([...commits].map(([id, c]) => [id, c.parent]))
  const laneOf = assignLanes(ordered, parentOf, depth)

  // ── Etiquetas agrupadas por commit ────────────────────────────────────────
  const refsByCommit = new Map<string, RefDraft[]>()
  for (const ref of drafts) {
    const list = refsByCommit.get(ref.commitId)
    if (list) list.push(ref)
    else refsByCommit.set(ref.commitId, [ref])
  }
  for (const list of refsByCommit.values()) {
    list.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name))
  }

  // El ancho de cada carril depende de las etiquetas que cuelgan de sus commits:
  // sin reservar ese espacio, las refs de un carril pisan el commit del carril
  // de al lado.
  const laneExtra = new Map<number, number>()
  for (const id of ordered) {
    const lane = laneOf.get(id)!
    const widest = (refsByCommit.get(id) ?? []).reduce(
      (max, r) => Math.max(max, REF_OFFSET + refWidth(r.label)),
      0,
    )
    laneExtra.set(lane, Math.max(laneExtra.get(lane) ?? 0, widest))
  }

  const laneX = new Map<number, number>()
  const maxLane = Math.max(...laneOf.values())
  let cursorX = PAD
  for (let lane = 0; lane <= maxLane; lane++) {
    laneX.set(lane, cursorX)
    cursorX += NODE_W + (laneExtra.get(lane) ?? 0) + LANE_GAP
  }

  const nodes: DagNode[] = ordered.map((id) => {
    const commit = commits.get(id)!
    const d = depth.get(id)!
    const lane = laneOf.get(id)!
    return {
      id,
      message: commit.message,
      parent: commit.parent,
      ...(commit.replayedFrom !== undefined ? { replayedFrom: commit.replayedFrom } : {}),
      depth: d,
      lane,
      reachable: reachable.has(id),
      head: id === headCommitId,
      broken: broken.has(id),
      x: laneX.get(lane)!,
      y: PAD + d * (NODE_H + DEPTH_GAP),
      w: NODE_W,
      h: NODE_H,
    }
  })

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const refs = layoutRefs(nodes, refsByCommit)
  const edges = buildEdges(nodes, byId)

  const width = extent(nodes.map((n) => n.x + n.w).concat(refs.map((r) => r.x + r.w)))
  const height = extent(
    nodes
      .map((n) => n.y + n.h)
      .concat(refs.map((r) => r.y + r.h))
      // La arista de réplica se arquea por debajo del nodo más bajo que toca.
      .concat(
        edges
          .filter((e) => e.relation === 'replay')
          .map((e) => Math.max(e.y1, e.y2) + REPLAY_BOW),
      ),
  )

  return {
    nodes,
    edges,
    refs,
    dangling,
    headBranch: currentBranch,
    headCommitId,
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
  }
}

function extent(values: number[]): number {
  return (values.length === 0 ? 0 : Math.max(...values)) + PAD
}

/** Las etiquetas cuelgan a la derecha de su commit, apiladas y centradas. */
function layoutRefs(nodes: DagNode[], refsByCommit: Map<string, RefDraft[]>): DagRef[] {
  const refs: DagRef[] = []
  for (const node of nodes) {
    const list = refsByCommit.get(node.id) ?? []
    if (list.length === 0) continue
    const totalH = list.length * REF_H + (list.length - 1) * REF_GAP
    const startY = node.y + Math.max(0, Math.round((NODE_H - totalH) / 2))
    list.forEach((ref, i) => {
      refs.push({
        ...ref,
        id: `${ref.kind}/${ref.name}`,
        x: node.x + NODE_W + REF_OFFSET,
        y: startY + i * (REF_H + REF_GAP),
        w: refWidth(ref.label),
        h: REF_H,
      })
    })
  }
  return refs
}

function buildEdges(nodes: DagNode[], byId: Map<string, DagNode>): DagEdge[] {
  const edges: DagEdge[] = []

  for (const node of nodes) {
    // La única arista estructural de git: el commit apunta a su padre. La flecha
    // va hacia arriba a propósito — es la dirección real del puntero.
    const parent = node.parent !== null ? byId.get(node.parent) : undefined
    if (parent) {
      edges.push({
        id: `parent:${node.id}->${parent.id}`,
        from: node.id,
        to: parent.id,
        relation: 'parent',
        dim: !node.reachable || !parent.reachable,
        x1: node.x + node.w / 2,
        y1: node.y,
        x2: parent.x + parent.w / 2,
        y2: parent.y + parent.h,
      })
    }

    // Réplica: mismo cambio, otro commit. No es historia, así que se dibuja
    // aparte y punteada, por debajo de los dos nodos que une.
    const original = node.replayedFrom !== undefined ? byId.get(node.replayedFrom) : undefined
    if (original) {
      edges.push({
        id: `replay:${node.id}->${original.id}`,
        from: node.id,
        to: original.id,
        relation: 'replay',
        dim: !node.reachable || !original.reachable,
        x1: node.x + node.w / 2,
        y1: node.y + node.h,
        x2: original.x + original.w / 2,
        y2: original.y + original.h,
      })
    }
  }

  return edges
}
