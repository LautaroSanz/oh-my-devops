import type { Role, RoleBinding, NetworkPolicy } from './resources'
import { formatAge } from './formatter'

/**
 * Real kubectl labels the timestamp column "CREATED AT" for RBAC resources
 * specifically, not "AGE" — a genuine, verifiable kubectl quirk matched
 * here exactly. The value itself still uses formatAge's relative-duration
 * rendering (this engine has no real date/wall-clock system to produce a
 * genuine ISO timestamp, which is what real kubectl actually puts in this
 * column) — real column name, simplified value.
 */
export function formatRoleRow(role: Role, clusterTime: number): Record<string, string> {
  return { NAME: role.name, 'CREATED AT': formatAge(clusterTime - role.createdAt) }
}

export function formatRoleBindingRow(rb: RoleBinding, clusterTime: number): Record<string, string> {
  return { NAME: rb.name, ROLE: `Role/${rb.roleName}`, 'CREATED AT': formatAge(clusterTime - rb.createdAt) }
}

function formatSelector(selector: Record<string, string>): string {
  const entries = Object.entries(selector)
  if (entries.length === 0) return '<none>'
  return entries.map(([k, v]) => `${k}=${v}`).join(',')
}

export function formatNetworkPolicyRow(np: NetworkPolicy, clusterTime: number): Record<string, string> {
  return {
    NAME: np.name,
    'POD-SELECTOR': formatSelector(np.podSelector),
    AGE: formatAge(clusterTime - np.createdAt),
  }
}
