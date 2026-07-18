import type { ClusterState, NamespaceState, CommandResult } from './resources'
import { updateNamespace } from './stateHelpers'

type NamedItem = { name: string; createdAt: number }

const API_GROUP_SUFFIX: Record<string, string> = {
  jobs: 'jobs.batch',
  cronjobs: 'cronjobs.batch',
  daemonsets: 'daemonsets.apps',
  statefulsets: 'statefulsets.apps',
  hpas: 'horizontalpodautoscalers.autoscaling',
  roles: 'roles.rbac.authorization.k8s.io',
  rolebindings: 'rolebindings.rbac.authorization.k8s.io',
  networkpolicies: 'networkpolicies.networking.k8s.io',
  replicasets: 'replicasets.apps',
}

export function apiGroupSuffix(kind: string): string {
  return API_GROUP_SUFFIX[kind] ?? kind
}

const SINGULAR_API_GROUP_SUFFIX: Record<string, string> = {
  jobs: 'job.batch',
  cronjobs: 'cronjob.batch',
  daemonsets: 'daemonset.apps',
  statefulsets: 'statefulset.apps',
  hpas: 'horizontalpodautoscaler.autoscaling',
  roles: 'role.rbac.authorization.k8s.io',
  rolebindings: 'rolebinding.rbac.authorization.k8s.io',
  networkpolicies: 'networkpolicy.networking.k8s.io',
  replicasets: 'replicaset.apps',
}

function singularApiGroupSuffix(kind: string): string {
  return SINGULAR_API_GROUP_SUFFIX[kind] ?? kind
}

// ---------------------------------------------------------------------------
// Generic delete for resource kinds without bespoke handlers.
// Wave 2a scope: correctness of state, not kubectl output fidelity — see
// spec's "explicitly out of scope" section. Wave 2b owns per-kind formatting.
// ---------------------------------------------------------------------------

export function handleGenericDelete(
  state: ClusterState,
  ns: string,
  collectionKey: keyof NamespaceState,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const collection = state.namespaces[ns][collectionKey] as unknown as Record<string, NamedItem>
  if (!collection[name]) {
    return { state, output: `Error from server (NotFound): ${apiGroupSuffix(collectionKey)} "${name}" not found`, error: true }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const current = nsState[collectionKey] as unknown as Record<string, NamedItem>
    const { [name]: _removed, ...rest } = current
    return { ...nsState, [collectionKey]: rest }
  })

  return { state: newState, output: `${singularApiGroupSuffix(collectionKey)} "${name}" deleted` }
}
