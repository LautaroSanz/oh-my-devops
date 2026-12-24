/**
 * Deriva la vista del filesystem: un árbol indentado, las aristas de symlink que
 * lo atraviesan, y los dos paneles laterales (procesos y variables de entorno).
 *
 * El punto de este módulo es que las relaciones salgan del *mecanismo real* del
 * filesystem y no de heurísticas sobre el texto del path:
 *
 * - **Contención**: el estado guarda paths planos (`/var/log/app.log`), así que la
 *   jerarquía se deriva cortando el path por su último `/` — el mismo `parentOf`
 *   que usa el simulador. La heurística tentadora sería `path.startsWith(dir)`,
 *   que haría de `/var/logs` un hijo de `/var/log` porque comparten prefijo de
 *   texto. Acá `/var/logs` cuelga de `/var`, como en un filesystem de verdad.
 *
 * - **Symlinks**: la arista sale de `linkTarget` buscado en el filesystem, y la
 *   cadena se sigue con la misma lógica y el mismo tope de saltos que
 *   `resolveEntry` en el simulador. Si el target no existe, la flecha **no se
 *   dibuja** y el link queda marcado como roto: eso es exactamente lo que se ve
 *   en una terminal real cuando `cd` contra un link colgado tira
 *   "No such file or directory" aunque el link esté ahí, listado por `ls`.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { EntryType, FileSystemEntry, LinuxState } from '../engine/filesystem'
import { MAX_SYMLINK_DEPTH } from '../engine/simulator'

/** Cómo termina la resolución de un symlink siguiendo la cadena completa. */
export type LinkState = 'ok' | 'dangling' | 'chain-broken' | 'cycle' | 'too-deep'

export type TreeRelation = 'contains' | 'symlink'

export interface TreeNode {
  /** El path absoluto: identidad única de la entrada en el estado. */
  id: string
  path: string
  /** Último segmento del path. `/` para la raíz. */
  name: string
  type: EntryType
  /** El carácter que `ls` imprime delante de los permisos. */
  typeChar: 'd' | '-' | 'l'
  /** El string `rwxr-xr-x` tal como está en el estado, sin normalizar. */
  permissions: string
  /**
   * Falta el bit de lectura del dueño: `cat` y `grep` van a rebotar con
   * "Permission denied". Es el único permiso que el simulador chequea de verdad.
   */
  denied: boolean
  /**
   * Bit de ejecución del dueño. El simulador no tiene verbo para ejecutar nada,
   * así que es informativo — pero es lo que separa un script usable de un
   * archivo de texto con nombre de script.
   */
  executable: boolean
  linkTarget?: string
  linkState?: LinkState
  /** Path final al que resuelve la cadena de symlinks, sólo si resuelve. */
  resolvedPath?: string
  /** Texto secundario: tamaño, cantidad de hijos, target del link. */
  detail: string
  /** La entrada está en un estado que el jugador debería mirar. */
  broken: boolean
  /** Su directorio padre no existe en el estado (nivel mal formado). */
  orphan: boolean
  /** Es el directorio de trabajo actual. */
  isCwd: boolean
  /** Es un ancestro del cwd: el camino desde la raíz hasta donde estás parado. */
  onCwdPath: boolean
  depth: number
  row: number
  x: number
  y: number
  w: number
  h: number
}

export interface TreeEdge {
  id: string
  from: string
  to: string
  relation: TreeRelation
  broken: boolean
  x1: number
  y1: number
  x2: number
  y2: number
  /**
   * Carril vertical por el que pasa el arco de un symlink, para que dos arcos no
   * se pisen. Sólo en aristas `symlink`.
   */
  gutterX?: number
}

export interface ProcessRow {
  pid: string
  name: string
  status: 'running' | 'killed'
  alive: boolean
}

export interface EnvRow {
  name: string
  value: string
}

export interface FileTree {
  nodes: TreeNode[]
  edges: TreeEdge[]
  /** El cwd existe en el filesystem. Si no, el árbol no lo puede resaltar. */
  cwd: string
  cwdExists: boolean
  viewBox: string
  width: number
  height: number
}

/** Geometría del layout. Exportada para que los tests no la re-deriven a mano. */
export const LAYOUT = {
  /** Ancho de la columna fija de permisos, a la izquierda del árbol. */
  PERM_W: 86,
  /** Sangría por nivel de profundidad. */
  INDENT: 16,
  ROW_H: 22,
  /** Distancia vertical entre el tope de dos filas consecutivas. */
  ROW_PITCH: 26,
  PAD: 10,
  MIN_W: 60,
  /** Ancho aproximado de un carácter en la tipografía monoespaciada del SVG. */
  CHAR_W: 6.6,
  /** Espacio entre el nodo más ancho y el primer carril de arcos. */
  GUTTER_GAP: 16,
  LANE_W: 13,
  /** Inset del bastón vertical que baja de un directorio hacia sus hijos. */
  STEM: 9,
} as const

const EMPTY: FileTree = {
  nodes: [],
  edges: [],
  cwd: '/',
  cwdExists: false,
  viewBox: '0 0 0 0',
  width: 0,
  height: 0,
}

const LINK_NOTE: Record<LinkState, string> = {
  ok: '',
  dangling: 'target inexistente',
  'chain-broken': 'cadena rota',
  cycle: 'ciclo de symlinks',
  'too-deep': 'demasiados saltos',
}

/**
 * El padre de un path, cortando por el último `/`. Igual que `parentOf` en el
 * simulador: la jerarquía se deriva de los segmentos, nunca de comparar
 * prefijos de texto.
 */
export function parentOf(path: string): string {
  if (path === '/') return '/'
  const idx = path.lastIndexOf('/')
  return idx <= 0 ? '/' : path.slice(0, idx)
}

function nameOf(path: string): string {
  if (path === '/') return '/'
  return path.slice(path.lastIndexOf('/') + 1)
}

/**
 * Sigue la cadena de symlinks con la misma lógica y el mismo tope que
 * `resolveEntry` en el simulador, para que la vista y la terminal nunca
 * discrepen sobre si un link resuelve o no.
 */
export function resolveLink(
  fs: Map<string, FileSystemEntry>,
  start: string,
): { state: LinkState; finalPath?: string } {
  const seen = new Set<string>()
  let current = start

  for (let i = 0; i < MAX_SYMLINK_DEPTH; i++) {
    if (seen.has(current)) return { state: 'cycle' }
    seen.add(current)

    const entry = fs.get(current)
    // El primer salto que falla es un link colgado; más adentro, la cadena se
    // cortó en un eslabón que el jugador no ve desde el link que tiene en mano.
    if (!entry) return { state: seen.size <= 2 ? 'dangling' : 'chain-broken' }
    if (entry.type !== 'symlink') return { state: 'ok', finalPath: current }

    const next = entry.linkTarget
    if (next === undefined) return { state: seen.size <= 1 ? 'dangling' : 'chain-broken' }
    current = next
  }

  return { state: 'too-deep' }
}

/** Orden de codepoint, el mismo que usa `Object.keys().sort()` en `ls`. */
function byPath(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function typeCharOf(type: EntryType): 'd' | '-' | 'l' {
  return type === 'dir' ? 'd' : type === 'symlink' ? 'l' : '-'
}

function formatTime(totalSeconds: number): string {
  const wrapped = totalSeconds % 86400
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(wrapped / 3600))}:${pad(Math.floor((wrapped % 3600) / 60))}:${pad(wrapped % 60)}`
}

interface Draft {
  path: string
  entry: FileSystemEntry
  depth: number
  orphan: boolean
}

export function buildFileTree(state: LinuxState | undefined): FileTree {
  // No basta con `!state`: un record indexado con una clave heredada de
  // Object.prototype devuelve algo truthy que no tiene `filesystem`.
  if (!state || typeof state !== 'object' || typeof state.filesystem !== 'object' || !state.filesystem) {
    return EMPTY
  }

  // ponytail: Map en vez de indexar el record directo — una clave como
  // "constructor" en un nivel mal formado resolvería a Object.prototype.
  const fs = new Map(Object.entries(state.filesystem))
  const cwd = typeof state.cwd === 'string' ? state.cwd : '/'
  if (fs.size === 0) return { ...EMPTY, cwd }

  // ── Contención: cada entrada cuelga de su padre por segmento de path ──────
  const childrenOf = new Map<string, string[]>()
  const orphans: string[] = []

  for (const path of [...fs.keys()].sort(byPath)) {
    if (path === '/') continue
    const parent = parentOf(path)
    const parentEntry = fs.get(parent)
    // Un archivo no puede contener nada, así que un hijo de un archivo es tan
    // huérfano como un hijo de un directorio que no existe.
    if (parentEntry && parentEntry.type === 'dir') {
      const bucket = childrenOf.get(parent)
      if (bucket) bucket.push(path)
      else childrenOf.set(parent, [path])
    } else {
      orphans.push(path)
    }
  }

  // ── Recorrido en preorden: raíz primero, después las entradas sin padre ───
  const drafts: Draft[] = []
  const visited = new Set<string>()

  const walk = (path: string, depth: number, orphan: boolean): void => {
    if (visited.has(path)) return
    visited.add(path)
    const entry = fs.get(path)
    if (!entry) return
    drafts.push({ path, entry, depth, orphan })
    for (const child of childrenOf.get(path) ?? []) walk(child, depth + 1, false)
  }

  if (fs.has('/')) walk('/', 0, false)
  // Los huérfanos que quedaron dentro de otro huérfano ya se visitaron al
  // recorrer su raíz; `visited` los descarta.
  for (const path of orphans) walk(path, 0, true)

  const cwdAncestors = new Set<string>()
  for (let p = cwd; ; p = parentOf(p)) {
    cwdAncestors.add(p)
    if (p === '/') break
  }

  return layout(drafts, fs, cwd, childrenOf, cwdAncestors)
}

function layout(
  drafts: Draft[],
  fs: Map<string, FileSystemEntry>,
  cwd: string,
  childrenOf: Map<string, string[]>,
  cwdAncestors: Set<string>,
): FileTree {
  const nodes: TreeNode[] = []
  const links: { from: string; to: string; broken: boolean }[] = []

  drafts.forEach((draft, row) => {
    const { path, entry, depth, orphan } = draft
    const permissions = typeof entry.permissions === 'string' ? entry.permissions : ''
    const name = nameOf(path)
    // El simulador sólo mira el bit de lectura del dueño (`permissions[0]`), y
    // sólo en archivos: `cd` no chequea permisos.
    const denied = entry.type !== 'dir' && permissions[0] !== 'r'
    const notes: string[] = []

    let detail = ''
    let linkState: LinkState | undefined
    let resolvedPath: string | undefined

    if (entry.type === 'dir') {
      const count = childrenOf.get(path)?.length ?? 0
      detail = `${count} entrada${count === 1 ? '' : 's'}`
    } else if (entry.type === 'symlink') {
      const resolution = resolveLink(fs, path)
      linkState = resolution.state
      resolvedPath = resolution.finalPath
      detail = `→ ${entry.linkTarget ?? '(sin target)'}`
      if (resolution.state !== 'ok') notes.push(LINK_NOTE[resolution.state])
      // La arista sale del target buscado en el filesystem. Si el target no
      // existe, no hay flecha que dibujar — el link queda solo y en rojo.
      if (entry.linkTarget !== undefined && fs.has(entry.linkTarget)) {
        links.push({ from: path, to: entry.linkTarget, broken: resolution.state !== 'ok' })
      }
    } else {
      const bytes = entry.content?.length ?? 0
      detail = `${bytes} B`
      // Sólo mostramos el mtime cuando algo lo tocó en esta partida: un 00:00:00
      // en todas las filas es ruido, un reloj distinto marca lo que cambiaste.
      if (entry.modifiedAt) detail += ` · ${formatTime(entry.modifiedAt)}`
    }

    if (denied) notes.push('sin lectura')
    if (orphan) notes.push('sin directorio padre')
    if (notes.length > 0) detail += ` · ${notes.join(' · ')}`

    const label = entry.type === 'dir' && path !== '/' ? `${name}/` : name
    const w = Math.max(
      LAYOUT.MIN_W,
      Math.round(LAYOUT.PAD * 2 + (label.length + detail.length + 3) * LAYOUT.CHAR_W),
    )

    nodes.push({
      id: path,
      path,
      name,
      type: entry.type,
      typeChar: typeCharOf(entry.type),
      permissions,
      denied,
      executable: permissions[2] === 'x',
      linkTarget: entry.linkTarget,
      linkState,
      resolvedPath,
      detail,
      broken: orphan || (linkState !== undefined && linkState !== 'ok'),
      orphan,
      isCwd: path === cwd,
      onCwdPath: path !== cwd && cwdAncestors.has(path),
      depth,
      row,
      x: LAYOUT.PERM_W + LAYOUT.PAD + depth * LAYOUT.INDENT,
      y: LAYOUT.PAD + row * LAYOUT.ROW_PITCH,
      w,
      h: LAYOUT.ROW_H,
    })
  })

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const maxRight = nodes.reduce((max, n) => Math.max(max, n.x + n.w), 0)
  const gutterBase = maxRight + LAYOUT.GUTTER_GAP

  const edges: TreeEdge[] = []

  // Guías del árbol: un codo desde el bastón del directorio hasta el hijo.
  for (const [parent, children] of [...childrenOf.entries()].sort((a, b) => byPath(a[0], b[0]))) {
    const from = byId.get(parent)
    if (!from) continue
    for (const child of children) {
      const to = byId.get(child)
      if (!to) continue
      edges.push({
        id: `contains:${parent}->${child}`,
        from: parent,
        to: child,
        relation: 'contains',
        broken: to.broken,
        x1: from.x + LAYOUT.STEM,
        y1: from.y + from.h,
        x2: to.x,
        y2: to.y + to.h / 2,
      })
    }
  }

  // Arcos de symlink: ordenados por el extremo más alto para que el reparto de
  // carriles sea determinístico y no se solapen dos arcos en el mismo carril.
  const arcs = links
    .map((link) => ({ link, from: byId.get(link.from), to: byId.get(link.to) }))
    .filter((a): a is { link: typeof links[number]; from: TreeNode; to: TreeNode } => !!a.from && !!a.to)
    .map((a) => ({
      ...a,
      minY: Math.min(a.from.y, a.to.y),
      maxY: Math.max(a.from.y + a.from.h, a.to.y + a.to.h),
    }))
    .sort((a, b) => a.minY - b.minY || byPath(a.link.from, b.link.from))

  const laneEnds: number[] = []
  for (const arc of arcs) {
    let lane = laneEnds.findIndex((end) => end < arc.minY)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(arc.maxY)
    } else {
      laneEnds[lane] = arc.maxY
    }

    edges.push({
      id: `symlink:${arc.link.from}->${arc.link.to}`,
      from: arc.link.from,
      to: arc.link.to,
      relation: 'symlink',
      broken: arc.link.broken,
      x1: arc.from.x + arc.from.w,
      y1: arc.from.y + arc.from.h / 2,
      x2: arc.to.x + arc.to.w,
      y2: arc.to.y + arc.to.h / 2,
      gutterX: gutterBase + lane * LAYOUT.LANE_W,
    })
  }

  const width = Math.round(
    Math.max(maxRight, gutterBase + Math.max(0, laneEnds.length - 1) * LAYOUT.LANE_W) + LAYOUT.PAD,
  )
  const height = LAYOUT.PAD * 2 + drafts.length * LAYOUT.ROW_PITCH - (LAYOUT.ROW_PITCH - LAYOUT.ROW_H)

  return {
    nodes,
    edges,
    cwd,
    cwdExists: fs.has(cwd),
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
  }
}

/** Procesos ordenados por PID numérico. Los no numéricos van al final, por texto. */
export function buildProcessList(state: LinuxState | undefined): ProcessRow[] {
  if (!state || typeof state !== 'object' || typeof state.processes !== 'object' || !state.processes) {
    return []
  }

  return Object.entries(state.processes)
    .map(([pid, proc]) => ({
      pid,
      name: proc?.name ?? '',
      status: proc?.status === 'killed' ? ('killed' as const) : ('running' as const),
      alive: proc?.status !== 'killed',
    }))
    .sort((a, b) => {
      const na = Number(a.pid)
      const nb = Number(b.pid)
      const aNum = Number.isFinite(na)
      const bNum = Number.isFinite(nb)
      if (aNum && bNum) return na - nb
      if (aNum) return -1
      if (bNum) return 1
      return byPath(a.pid, b.pid)
    })
}

/** Variables de entorno ordenadas por nombre. */
export function buildEnvList(state: LinuxState | undefined): EnvRow[] {
  if (!state || typeof state !== 'object' || typeof state.env !== 'object' || !state.env) return []
  return Object.entries(state.env)
    .map(([name, value]) => ({ name, value: String(value ?? '') }))
    .sort((a, b) => byPath(a.name, b.name))
}
