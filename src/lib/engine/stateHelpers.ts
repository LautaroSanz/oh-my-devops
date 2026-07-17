import type { ClusterState, NamespaceState } from './resources'

// ---------------------------------------------------------------------------
// Immutable helpers
// ---------------------------------------------------------------------------

export function updateNamespace(
  state: ClusterState,
  ns: string,
  updater: (nsState: NamespaceState) => NamespaceState,
): ClusterState {
  return {
    ...state,
    namespaces: {
      ...state.namespaces,
      [ns]: updater(state.namespaces[ns]),
    },
  }
}

// ---------------------------------------------------------------------------
// Deployment helpers
// ---------------------------------------------------------------------------

let suffixCounter = 0

function nextPodSuffix(): string {
  suffixCounter++
  return suffixCounter.toString(36).padStart(5, '0').slice(-5)
}

export function resolveNs(state: ClusterState, flags: Record<string, string>): string {
  return flags['n'] ?? flags['namespace'] ?? state.currentNamespace
}

export function reconcilePods(
  state: ClusterState,
  ns: string,
  deployName: string,
  desired: number,
  image: string,
  labels: Record<string, string>,
): ClusterState {
  const nsState = state.namespaces[ns]
  const existing = Object.values(nsState.pods).filter(
    (p) => p.labels['app'] === deployName,
  )
  const currentCount = existing.length

  let pods = { ...nsState.pods }

  if (currentCount < desired) {
    for (let i = currentCount; i < desired; i++) {
      const podName = `${deployName}-${nextPodSuffix()}`
      pods[podName] = {
        name: podName,
        namespace: ns,
        image,
        status: 'Running',
        labels: { ...labels },
        restarts: 0,
        ready: true,
        createdAt: state.time,
      }
    }
  } else if (currentCount > desired) {
    let toRemove = currentCount - desired
    for (const pod of existing) {
      if (toRemove <= 0) break
      const { [pod.name]: _, ...rest } = pods
      pods = rest
      toRemove--
    }
  }

  return updateNamespace(state, ns, (nsState) => ({ ...nsState, pods }))
}
