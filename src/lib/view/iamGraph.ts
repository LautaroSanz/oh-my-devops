/**
 * Deriva el grafo de permisos IAM: `principal → rol → permisos efectivos`.
 *
 * El grafo existe porque el nombre del rol **esconde** lo que el principal puede
 * hacer de verdad. "editor" no dice nada; `[read, write]` sí. Y el `deny` no se
 * ve en un listado de grants: hay que mirar qué regla le gana a qué otra.
 *
 * La regla del motor (`engine/iamPolicy.ts`) es más fina que "deny gana sobre
 * allow": **un deny anula ese rol en particular para ese principal**, no todos
 * los permisos del principal. Por eso `deny temp editor` le saca `write` pero le
 * deja `read`, porque `read` le llega por el rol `viewer` que sigue vivo — que es
 * exactamente lo que pide `expert-05`. El grafo lo muestra tal cual: el nodo del
 * rol denegado queda cortado y sin aristas hacia los permisos, y el rol vecino
 * sigue conectado.
 *
 * `iamGraph.test.ts` verifica que los caminos del grafo coincidan con lo que
 * responde `evaluateIamAccess()` para todos los estados iniciales de los niveles.
 * Ese test es el que impide que el dibujo y el motor se separen.
 *
 * Puro y sin dependencias de Svelte a propósito, para poder testearlo.
 */
import type { CloudState, IamGrant } from '../engine/cloud'
import { ROLE_PERMISSIONS } from '../engine/iamPolicy'
import type { Finding } from './finding'

// El rol viene del estado, así que se indexa con un Map: `ROLE_PERMISSIONS['constructor']`
// resolvería a una función heredada de Object.prototype y el `.includes()` de más
// abajo explotaría. (El motor tiene ese mismo agujero, pero el parser sólo acepta
// roles válidos; un nivel JSON con un rol inventado sí llega hasta acá.)
const ROLE_MAP = new Map<string, readonly string[]>(Object.entries(ROLE_PERMISSIONS))

/**
 * Todos los permisos que algún rol otorga, en orden de privilegio creciente —
 * el orden en que están declarados los roles en el motor (viewer → editor → admin).
 */
export const ALL_ACTIONS: readonly string[] = [...new Set([...ROLE_MAP.values()].flat())]

/** El rol más amplio: tenerlo es un hallazgo de mínimo privilegio. */
const BROADEST_ROLE = 'admin'

const NODE_W = 148
const NODE_H = 32
const COL_GAP = 58
const ROW_GAP = 14
const PAD = 12

/**
 * Estado de un par (principal, rol). Es donde vive la regla del deny.
 * - `active`: hay un allow y ningún deny para ese mismo rol → otorga permisos.
 * - `denied`: hay allow **y** deny → el deny gana y el rol no otorga nada.
 * - `dangling-deny`: hay deny sin allow → no cancela nada, sólo da falsa seguridad.
 * - `unknown`: el rol no existe en el motor → no otorga nada.
 */
export type RoleState = 'active' | 'denied' | 'dangling-deny' | 'unknown'

export type IamNodeKind = 'principal' | 'role' | 'permission'

export interface IamNode {
  id: string
  kind: IamNodeKind
  label: string
  detail: string
  /** Sólo en nodos de rol. */
  roleState?: RoleState
  attention: boolean
  col: number
  x: number
  y: number
  w: number
  h: number
}

/** `has-role`: el grant existe. `grants`: el rol otorga ese permiso de verdad. */
export type IamRelation = 'has-role' | 'grants'

export interface IamEdge {
  id: string
  from: string
  to: string
  relation: IamRelation
  /** La relación existe pero no transporta permisos (rol denegado o desconocido). */
  cut: boolean
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface IamGraph {
  nodes: IamNode[]
  edges: IamEdge[]
  findings: Finding[]
  /** Permisos efectivos por principal, para leer el resultado sin recorrer aristas.
   *  Un Map y no un record: el nombre del principal lo elige el jugador. */
  effective: Map<string, string[]>
  width: number
  height: number
  viewBox: string
}

const EMPTY: IamGraph = {
  nodes: [],
  edges: [],
  findings: [],
  effective: new Map(),
  width: 0,
  height: 0,
  viewBox: '0 0 0 0',
}

interface RoleDraft {
  role: string
  state: RoleState
  /** Permisos que este rol aporta de verdad. Vacío si no está activo. */
  permissions: readonly string[]
}

interface PrincipalDraft {
  principal: string
  roles: RoleDraft[]
  effective: string[]
}

function isGrant(value: unknown): value is IamGrant {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as IamGrant).principal === 'string' &&
    typeof (value as IamGrant).role === 'string'
  )
}

function draftPrincipal(principal: string, grants: readonly IamGrant[]): PrincipalDraft {
  const own = grants.filter((g) => g.principal === principal)
  const allowed = new Set(own.filter((g) => (g.effect ?? 'allow') === 'allow').map((g) => g.role))
  const denied = new Set(own.filter((g) => g.effect === 'deny').map((g) => g.role))

  // Dedupe por rol: dos grants iguales son un solo nodo, y el motor tampoco los
  // cuenta dos veces.
  const roles = [...new Set(own.map((g) => g.role))].sort((a, b) => a.localeCompare(b))

  const drafts: RoleDraft[] = roles.map((role) => {
    if (!ROLE_MAP.has(role)) return { role, state: 'unknown', permissions: [] }
    if (denied.has(role)) {
      return { role, state: allowed.has(role) ? 'denied' : 'dangling-deny', permissions: [] }
    }
    return { role, state: 'active', permissions: ROLE_MAP.get(role)! }
  })

  // Los permisos efectivos son la unión de lo que aportan los roles activos —
  // leídos del grafo, no de una segunda implementación de la regla del deny.
  const effectiveSet = new Set(drafts.flatMap((d) => d.permissions))

  return {
    principal,
    roles: drafts,
    effective: ALL_ACTIONS.filter((action) => effectiveSet.has(action)),
  }
}

function describeRole(draft: RoleDraft, principal: string): string {
  switch (draft.state) {
    case 'active':
      return draft.permissions.join(', ')
    case 'denied':
      return `denegado: ${(ROLE_MAP.get(draft.role) ?? []).join(', ')} cortados`
    case 'dangling-deny':
      return `deny sin allow: ${principal} nunca lo tuvo`
    case 'unknown':
      return 'rol desconocido: no otorga nada'
  }
}

function collectFindings(drafts: PrincipalDraft[]): Finding[] {
  const findings: Finding[] = []

  for (const { principal, roles, effective } of drafts) {
    for (const role of roles) {
      if (role.state === 'unknown') {
        findings.push({
          id: `unknown-role/${principal}:${role.role}`,
          severity: 'warn',
          text: `"${principal}" tiene el rol "${role.role}", que el motor no conoce: no otorga ningún permiso.`,
        })
      }
      if (role.state === 'dangling-deny') {
        findings.push({
          id: `dangling-deny/${principal}:${role.role}`,
          severity: 'warn',
          text: `El deny de "${role.role}" a "${principal}" no cancela nada: nunca se le otorgó ese rol.`,
        })
      }
      if (role.state === 'denied') {
        const kept = effective.length > 0 ? effective.join(', ') : 'ningún permiso'
        findings.push({
          id: `denied/${principal}:${role.role}`,
          severity: 'info',
          text: `El deny de "${role.role}" anula ese rol para "${principal}". Le queda: ${kept}.`,
        })
      }
      if (role.state === 'active' && role.role === BROADEST_ROLE) {
        findings.push({
          id: `broad-role/${principal}`,
          severity: 'warn',
          text: `"${principal}" tiene "${BROADEST_ROLE}": ${role.permissions.join(', ')} sobre toda la cuenta.`,
        })
      }
    }
  }

  return findings
}

export function buildIamGraph(state: CloudState | undefined): IamGraph {
  if (!state || typeof state !== 'object' || !Array.isArray(state.iamGrants)) return EMPTY

  const grants = state.iamGrants.filter(isGrant)
  if (grants.length === 0) return EMPTY

  const principals = [...new Set(grants.map((g) => g.principal))].sort((a, b) => a.localeCompare(b))
  const drafts = principals.map((principal) => draftPrincipal(principal, grants))

  return { ...layout(drafts), findings: collectFindings(drafts) }
}

function rowY(index: number): number {
  return PAD + index * (NODE_H + ROW_GAP)
}

function colX(col: number): number {
  return PAD + col * (NODE_W + COL_GAP)
}

/** Tres columnas: principal | rol | permiso. Cada bloque centrado vertical. */
function layout(drafts: PrincipalDraft[]): Omit<IamGraph, 'findings'> {
  const roleRowCount = drafts.reduce((sum, d) => sum + d.roles.length, 0)
  /** Sólo se dibujan los permisos que algún rol activo alcanza. */
  const permissions = ALL_ACTIONS.filter((action) =>
    drafts.some((d) => d.effective.includes(action)),
  )

  const rows = Math.max(roleRowCount, permissions.length)
  const roleOffset = (rows - roleRowCount) / 2
  const permOffset = (rows - permissions.length) / 2

  const nodes: IamNode[] = []
  const edges: Omit<IamEdge, 'x1' | 'y1' | 'x2' | 'y2'>[] = []

  let roleRow = 0
  for (const draft of drafts) {
    const firstRow = roleRow
    for (const role of draft.roles) {
      const id = `role/${draft.principal}:${role.role}`
      nodes.push({
        id,
        kind: 'role',
        label: role.role,
        detail: describeRole(role, draft.principal),
        roleState: role.state,
        attention: role.state === 'dangling-deny' || role.state === 'unknown',
        col: 1,
        x: colX(1),
        y: rowY(roleOffset + roleRow),
        w: NODE_W,
        h: NODE_H,
      })

      edges.push({
        id: `principal/${draft.principal}->${id}`,
        from: `principal/${draft.principal}`,
        to: id,
        relation: 'has-role',
        cut: role.state !== 'active',
      })

      for (const action of role.permissions) {
        edges.push({
          id: `${id}->perm/${action}`,
          from: id,
          to: `perm/${action}`,
          relation: 'grants',
          cut: false,
        })
      }

      roleRow += 1
    }

    // El principal se centra contra sus propios roles.
    const center = roleOffset + (firstRow + roleRow - 1) / 2
    nodes.push({
      id: `principal/${draft.principal}`,
      kind: 'principal',
      label: draft.principal,
      detail: draft.effective.length > 0 ? `puede: ${draft.effective.join(', ')}` : 'sin permisos efectivos',
      attention: draft.effective.length === 0,
      col: 0,
      x: colX(0),
      y: rowY(center),
      w: NODE_W,
      h: NODE_H,
    })
  }

  permissions.forEach((action, index) => {
    nodes.push({
      id: `perm/${action}`,
      kind: 'permission',
      label: action,
      detail: '',
      attention: false,
      col: 2,
      x: colX(2),
      y: rowY(permOffset + index),
      w: NODE_W,
      h: NODE_H,
    })
  })

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const resolved: IamEdge[] = []
  for (const edge of edges) {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    if (!from || !to) continue
    resolved.push({
      ...edge,
      x1: from.x + from.w,
      y1: from.y + from.h / 2,
      x2: to.x,
      y2: to.y + to.h / 2,
    })
  }

  const width = PAD * 2 + 3 * NODE_W + 2 * COL_GAP
  const height = rows === 0 ? 0 : PAD * 2 + rows * NODE_H + (rows - 1) * ROW_GAP

  return {
    nodes,
    edges: resolved,
    effective: new Map(drafts.map((d) => [d.principal, d.effective])),
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
  }
}
