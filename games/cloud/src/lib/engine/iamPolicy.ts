import type { CloudState } from './cloud'

export const ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  viewer: ['read'],
  editor: ['read', 'write'],
  admin: ['read', 'write', 'admin'],
}

function roleHasPermission(role: string, action: string): boolean {
  return (ROLE_PERMISSIONS[role] ?? []).includes(action)
}

export function evaluateIamAccess(state: CloudState, principal: string, action: string): boolean {
  const grants = state.iamGrants.filter((g) => g.principal === principal)
  const deniedRoles = new Set(grants.filter((g) => g.effect === 'deny').map((g) => g.role))

  // A deny grant cancels that exact role's own contribution for this principal — it does not
  // reach across to cancel a DIFFERENT role separately granted to the same principal. This lets a
  // narrower role (e.g. 'viewer') keep working after an over-broad role (e.g. 'editor') is denied,
  // without needing to delete the original allow grant.
  return grants.some(
    (g) => (g.effect ?? 'allow') === 'allow' && !deniedRoles.has(g.role) && roleHasPermission(g.role, action),
  )
}
