import type { ClusterState, NamespaceState, CommandResult } from './resources'
import { updateNamespace } from './stateHelpers'
import { formatGetTable, formatAge } from './formatter'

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

// ---------------------------------------------------------------------------
// Generic get/delete for resource kinds without bespoke handlers.
// Wave 2a scope: correctness of state, not kubectl output fidelity — see
// spec's "explicitly out of scope" section. Wave 2b owns per-kind formatting.
// ---------------------------------------------------------------------------

export function handleGenericGet(
  state: ClusterState,
  ns: string,
  collectionKey: keyof NamespaceState,
  name?: string,
): CommandResult {
  const collection = state.namespaces[ns][collectionKey] as unknown as Record<string, NamedItem>

  if (name) {
    const item = collection[name]
    if (!item) {
      return { state, output: `Error from server (NotFound): ${apiGroupSuffix(collectionKey)} "${name}" not found`, error: true }
    }
    return { state, output: formatGetTable([{ NAME: item.name, AGE: formatAge(state.time - item.createdAt) }], ['NAME', 'AGE']) }
  }

  const list = Object.values(collection)
  if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  return {
    state,
    output: formatGetTable(list.map((item) => ({ NAME: item.name, AGE: formatAge(state.time - item.createdAt) })), ['NAME', 'AGE']),
  }
}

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

  return { state: newState, output: `${collectionKey} "${name}" deleted` }
}
