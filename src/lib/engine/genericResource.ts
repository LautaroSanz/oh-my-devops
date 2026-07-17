import type { ClusterState, NamespaceState, CommandResult } from './resources'
import { updateNamespace } from './stateHelpers'
import { formatGetTable } from './formatter'

type NamedItem = { name: string }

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
      return { state, output: `Error from server (NotFound): ${collectionKey} "${name}" not found`, error: true }
    }
    return { state, output: formatGetTable([{ NAME: item.name, AGE: '0s' }], ['NAME', 'AGE']) }
  }

  const list = Object.values(collection)
  if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  return {
    state,
    output: formatGetTable(list.map((item) => ({ NAME: item.name, AGE: '0s' })), ['NAME', 'AGE']),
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
    return { state, output: `Error from server (NotFound): ${collectionKey} "${name}" not found`, error: true }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const current = nsState[collectionKey] as unknown as Record<string, NamedItem>
    const { [name]: _removed, ...rest } = current
    return { ...nsState, [collectionKey]: rest }
  })

  return { state: newState, output: `${collectionKey} "${name}" deleted` }
}
