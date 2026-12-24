/**
 * Lectura defensiva del pool de commits y las dos consultas que el DAG necesita
 * sobre él: ancestría y generación.
 *
 * Puro y sin dependencias de Svelte, igual que el resto de `lib/view`.
 */
import type { Commit } from '../engine/repo'

/**
 * `Object.entries` sobre cualquier cosa que no sea un objeto explota, y un
 * record indexado con `'constructor'` devuelve un miembro heredado de
 * `Object.prototype` — truthy y sin ninguna de las claves esperadas. Todo lo que
 * entra a `lib/view` viene de un JSON de nivel o de un save, así que pasa por acá.
 */
export function entriesOf<T>(value: unknown): [string, T][] {
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value as Record<string, T>)
}

/** Orden determinístico de commits: por sufijo numérico (`c1` < `c2` < `c10`). */
export function commitOrder(id: string): number {
  const n = Number(id.slice(1))
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY
}

/** Normaliza el record de commits: descarta basura y toma la clave como id. */
export function readCommits(raw: unknown): Map<string, Commit> {
  const out = new Map<string, Commit>()
  for (const [id, value] of entriesOf<unknown>(raw)) {
    if (value === null || typeof value !== 'object') continue
    const c = value as Partial<Commit>
    out.set(id, {
      id,
      message: typeof c.message === 'string' ? c.message : '',
      parent: typeof c.parent === 'string' ? c.parent : null,
      ...(typeof c.replayedFrom === 'string' ? { replayedFrom: c.replayedFrom } : {}),
    })
  }
  return out
}

/**
 * Todos los commits alcanzables desde `id` siguiendo punteros `parent`, incluido
 * `id`. El `has` del set corta ciclos: un estado con `c1.parent = c2` y
 * `c2.parent = c1` no puede colgar la vista.
 */
export function ancestorsOf(
  id: string | undefined | null,
  commits: Map<string, Commit>,
): Set<string> {
  const out = new Set<string>()
  let cursor: string | null = id ?? null
  while (cursor !== null && commits.has(cursor) && !out.has(cursor)) {
    out.add(cursor)
    cursor = commits.get(cursor)!.parent
  }
  return out
}

/** Cuántos commits tiene cada lado que el otro no tiene. El mecanismo es ancestría. */
export function aheadBehind(
  local: string | undefined,
  remote: string | undefined,
  commits: Map<string, Commit>,
): { ahead: number; behind: number } {
  const localSet = ancestorsOf(local, commits)
  const remoteSet = ancestorsOf(remote, commits)
  let ahead = 0
  let behind = 0
  for (const id of localSet) if (!remoteSet.has(id)) ahead++
  for (const id of remoteSet) if (!localSet.has(id)) behind++
  return { ahead, behind }
}

/**
 * Generación de cada commit: cantidad de aristas hasta la raíz.
 *
 * Como toda arista `parent` une exactamente dos generaciones consecutivas, usar
 * la generación como fila garantiza que ninguna arista atraviese filas
 * intermedias — que es la mitad del trabajo de un layout de DAG legible.
 *
 * Un padre inexistente o un ciclo marcan el commit como roto y lo tratan como
 * raíz, en vez de hacer explotar la recursión.
 */
export function computeDepths(commits: Map<string, Commit>): {
  depth: Map<string, number>
  broken: Set<string>
} {
  const depth = new Map<string, number>()
  const broken = new Set<string>()
  const inProgress = new Set<string>()

  function depthOf(id: string): number {
    const memo = depth.get(id)
    if (memo !== undefined) return memo
    if (inProgress.has(id)) {
      broken.add(id)
      depth.set(id, 0)
      return 0
    }
    const commit = commits.get(id)
    if (!commit) return 0

    inProgress.add(id)
    let d = 0
    if (commit.parent !== null) {
      if (commits.has(commit.parent)) d = depthOf(commit.parent) + 1
      else broken.add(id)
    }
    inProgress.delete(id)
    depth.set(id, d)
    return d
  }

  for (const id of commits.keys()) depthOf(id)
  return { depth, broken }
}
