/**
 * Deriva las refs del repositorio: ramas, tags, HEAD y remotos.
 *
 * La idea que sostiene este módulo — y el malentendido más común de git — es que
 * **una ref no es un nodo del grafo, es una etiqueta pegada a un commit**. Una
 * rama no "contiene" commits: es un puntero móvil a UNO. Mover una rama no mueve
 * ningún commit; mueve la etiqueta. Eso es literalmente todo lo que hacen
 * `reset`, `merge --ff` y `checkout`.
 *
 * Puro y sin dependencias de Svelte.
 */
import type { Commit, GitState } from '../engine/repo'
import { aheadBehind, entriesOf } from './commits'

export type RefKind = 'branch' | 'tag' | 'remote' | 'tracking'

/** Orden estable de las etiquetas dentro de un mismo commit. */
export const KIND_ORDER: Record<RefKind, number> = {
  branch: 0,
  tag: 1,
  remote: 2,
  tracking: 3,
}

export interface RefDraft {
  kind: RefKind
  /** Nombre crudo de la ref: `main`, `v1.0`, `origin/main`. */
  name: string
  /** Texto que se dibuja, con el prefijo `HEAD →` y el badge de adelanto/atraso. */
  label: string
  commitId: string
  /** HEAD resuelve a esta rama. Sólo puede ser true para `kind: 'branch'`. */
  head: boolean
  /** Frase larga para el tooltip: qué es esta ref y qué le pasa. */
  detail: string
  /** El jugador debería mirar esto (atrasada respecto del remoto, caché vieja). */
  attention: boolean
}

/** Ref que no se puede anclar a ningún commit: no hay dónde dibujarla. */
export interface DanglingRef {
  kind: RefKind | 'head'
  name: string
  /** Lo que la ref dice apuntar: un commit id, o una rama en el caso de HEAD. */
  target: string
  reason: string
}

/** `origin/main` es una ref de tracking sólo si `origin` es un remoto conocido. */
function trackingRemote(name: string, remotes: string[]): string | null {
  for (const remote of remotes) {
    if (name.startsWith(`${remote}/`) && name.length > remote.length + 1) return remote
  }
  return null
}

function byKey([a]: [string, unknown], [b]: [string, unknown]): number {
  return a.localeCompare(b)
}

export function buildRefs(
  state: GitState,
  commits: Map<string, Commit>,
): { drafts: RefDraft[]; dangling: DanglingRef[] } {
  const drafts: RefDraft[] = []
  const dangling: DanglingRef[] = []

  const branches = entriesOf<string>(state.branches).sort(byKey)
  const remoteHeads = new Map<string, Map<string, string>>()
  for (const [remote, table] of entriesOf<unknown>(state.remotes)) {
    remoteHeads.set(remote, new Map(entriesOf<string>(table)))
  }
  const remoteNames = [...remoteHeads.keys()].sort()

  for (const [name, commitId] of branches) {
    const remote = trackingRemote(name, remoteNames)
    if (remote !== null) {
      pushTracking(drafts, dangling, commits, remoteHeads, remote, name, commitId)
    } else {
      pushBranch(drafts, dangling, commits, remoteHeads, remoteNames, state, name, commitId)
    }
  }

  // HEAD apuntando a una rama que no existe. Con `branches` vacío no es un error:
  // es un repo recién inicializado, HEAD todavía no nació.
  const hasHead = branches.some(([name]) => name === state.currentBranch)
  if (!hasHead && branches.length > 0) {
    dangling.push({
      kind: 'head',
      name: 'HEAD',
      target: state.currentBranch,
      reason: 'HEAD apunta a una rama que no existe',
    })
  }

  pushTags(drafts, dangling, commits, state)
  pushRemotes(drafts, dangling, commits, remoteHeads, remoteNames)

  return { drafts, dangling }
}

/**
 * Una ref de tracking es la *caché local* de dónde estaba el remoto en el último
 * fetch. Si coincide con el remoto no aporta nada — la etiqueta del remoto ya
 * cubre ese commit — así que sólo se dibuja cuando quedó vieja.
 */
function pushTracking(
  drafts: RefDraft[],
  dangling: DanglingRef[],
  commits: Map<string, Commit>,
  remoteHeads: Map<string, Map<string, string>>,
  remote: string,
  name: string,
  commitId: string,
): void {
  const branchName = name.slice(remote.length + 1)
  const actual = remoteHeads.get(remote)?.get(branchName)
  if (actual === commitId) return

  if (!commits.has(commitId)) {
    dangling.push({
      kind: 'tracking',
      name,
      target: commitId,
      reason: 'la caché de tracking apunta a un commit que no existe',
    })
    return
  }

  drafts.push({
    kind: 'tracking',
    name,
    label: name,
    commitId,
    head: false,
    detail:
      actual === undefined
        ? `caché local de ${name}; esa rama ya no está en ${remote}`
        : `caché local de ${name}, desactualizada — el remoto está en ${actual} (falta git fetch)`,
    attention: true,
  })
}

function pushBranch(
  drafts: RefDraft[],
  dangling: DanglingRef[],
  commits: Map<string, Commit>,
  remoteHeads: Map<string, Map<string, string>>,
  remoteNames: string[],
  state: GitState,
  name: string,
  commitId: string,
): void {
  if (!commits.has(commitId)) {
    dangling.push({
      kind: 'branch',
      name,
      target: commitId,
      reason: 'la rama apunta a un commit que no existe',
    })
    return
  }

  // Adelanto/atraso contra el primer remoto que tenga una rama con este nombre.
  let badge = ''
  let detail = `rama local en ${commitId}`
  let attention = false
  for (const remoteName of remoteNames) {
    const remoteHead = remoteHeads.get(remoteName)!.get(name)
    if (remoteHead === undefined) continue
    const { ahead, behind } = aheadBehind(commitId, remoteHead, commits)
    if (ahead > 0 && behind > 0) {
      badge = ` ↑${ahead} ↓${behind}`
      detail = `divergió de ${remoteName}/${name}: ${ahead} commit(s) tuyos y ${behind} del remoto — hace falta un pull`
      attention = true
    } else if (behind > 0) {
      badge = ` ↓${behind}`
      detail = `atrasada ${behind} commit(s) respecto de ${remoteName}/${name} — hace falta un pull`
      attention = true
    } else if (ahead > 0) {
      badge = ` ↑${ahead}`
      detail = `adelantada ${ahead} commit(s) respecto de ${remoteName}/${name} — falta pushear`
    } else {
      detail = `al día con ${remoteName}/${name}`
    }
    break
  }

  const head = name === state.currentBranch
  drafts.push({
    kind: 'branch',
    name,
    label: `${head ? 'HEAD → ' : ''}${name}${badge}`,
    commitId,
    head,
    detail: head ? `${detail} · HEAD está acá` : detail,
    attention,
  })
}

function pushTags(
  drafts: RefDraft[],
  dangling: DanglingRef[],
  commits: Map<string, Commit>,
  state: GitState,
): void {
  for (const [name, tag] of entriesOf<unknown>(state.tags).sort(byKey)) {
    if (tag === null || typeof tag !== 'object') continue
    const commitId = (tag as { commitId?: unknown }).commitId
    const message = (tag as { message?: unknown }).message

    if (typeof commitId !== 'string' || !commits.has(commitId)) {
      dangling.push({
        kind: 'tag',
        name,
        target: typeof commitId === 'string' ? commitId : '(sin commit)',
        reason: 'el tag apunta a un commit que no existe',
      })
      continue
    }

    drafts.push({
      kind: 'tag',
      name,
      label: name,
      commitId,
      head: false,
      detail:
        typeof message === 'string'
          ? `tag anotado: ${message}`
          : 'tag liviano — sólo un nombre clavado a un commit',
      attention: false,
    })
  }
}

/** Dónde está cada rama del otro lado. No es una ref local: es el otro repo. */
function pushRemotes(
  drafts: RefDraft[],
  dangling: DanglingRef[],
  commits: Map<string, Commit>,
  remoteHeads: Map<string, Map<string, string>>,
  remoteNames: string[],
): void {
  for (const remote of remoteNames) {
    const table = [...remoteHeads.get(remote)!].sort(byKey)
    for (const [branchName, commitId] of table) {
      const name = `${remote}/${branchName}`
      if (!commits.has(commitId)) {
        dangling.push({
          kind: 'remote',
          name,
          target: commitId,
          reason: 'el remoto dice tener un commit que no existe',
        })
        continue
      }
      drafts.push({
        kind: 'remote',
        name,
        label: name,
        commitId,
        head: false,
        detail: `${branchName} en el remoto ${remote}`,
        attention: false,
      })
    }
  }
}
