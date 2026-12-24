/**
 * Agrupa los archivos del working tree por estado.
 *
 * Esto **no es parte del DAG** a propósito: el staging area no está en el grafo
 * de commits, es el paso previo. Un archivo modificado y un archivo stageado son
 * el mismo archivo en dos zonas distintas, y ninguna de las dos existe todavía
 * en la historia. Por eso se dibuja en un panel aparte y no como nodos.
 *
 * Puro y sin dependencias de Svelte.
 */
import type { FileStatus } from '../engine/repo'
import { entriesOf } from './commits'

export interface StagingGroup {
  status: FileStatus
  label: string
  /** Qué significa estar en esta zona, en una línea. */
  hint: string
  paths: string[]
}

/**
 * Orden fijo: es el camino que recorre un archivo hasta entrar en un commit.
 * Sin trackear → modificado → en staging → commiteado.
 */
const GROUPS: readonly { status: FileStatus; label: string; hint: string }[] = [
  { status: 'untracked', label: 'Sin trackear', hint: 'git todavía no los conoce' },
  { status: 'modified', label: 'Modificados', hint: 'cambiados y fuera del staging' },
  { status: 'staged', label: 'En staging', hint: 'entran en el próximo commit' },
  { status: 'committed', label: 'Limpios', hint: 'ya en la historia, sin cambios' },
]

/**
 * Devuelve siempre los cuatro grupos, incluso vacíos: ver las zonas que existen
 * es parte de lo que enseña el panel. El orden de los paths es alfabético para
 * que la vista no baile entre comandos.
 */
export function groupFiles(files: unknown): StagingGroup[] {
  const byStatus = new Map<string, string[]>()
  for (const [path, status] of entriesOf<unknown>(files)) {
    if (typeof status !== 'string') continue
    const list = byStatus.get(status)
    if (list) list.push(path)
    else byStatus.set(status, [path])
  }

  return GROUPS.map((group) => ({
    ...group,
    paths: (byStatus.get(group.status) ?? []).sort((a, b) => a.localeCompare(b)),
  }))
}

/** Cuántos archivos hay en total, para saber si el panel tiene algo que mostrar. */
export function countFiles(groups: StagingGroup[]): number {
  return groups.reduce((total, g) => total + g.paths.length, 0)
}
