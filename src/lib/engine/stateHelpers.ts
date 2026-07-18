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

// ---------------------------------------------------------------------------
// Resource alias normalization — covers kubectl conventions
// ---------------------------------------------------------------------------

export const RESOURCE_ALIASES: Record<string, string> = {
  pod: 'pods',
  pods: 'pods',
  deployment: 'deployments',
  deployments: 'deployments',
  deploy: 'deployments',
  service: 'services',
  services: 'services',
  svc: 'services',
  configmap: 'configmaps',
  configmaps: 'configmaps',
  cm: 'configmaps',
  secret: 'secrets',
  secrets: 'secrets',
  ingress: 'ingresses',
  ingresses: 'ingresses',
  ing: 'ingresses',
  namespace: 'namespaces',
  namespaces: 'namespaces',
  ns: 'namespaces',
  replicaset: 'replicasets',
  replicasets: 'replicasets',
  rs: 'replicasets',
  job: 'jobs',
  jobs: 'jobs',
  cronjob: 'cronjobs',
  cronjobs: 'cronjobs',
  cj: 'cronjobs',
  daemonset: 'daemonsets',
  daemonsets: 'daemonsets',
  ds: 'daemonsets',
  statefulset: 'statefulsets',
  statefulsets: 'statefulsets',
  sts: 'statefulsets',
  hpa: 'hpas',
  hpas: 'hpas',
  horizontalpodautoscaler: 'hpas',
  horizontalpodautoscalers: 'hpas',
  role: 'roles',
  roles: 'roles',
  rolebinding: 'rolebindings',
  rolebindings: 'rolebindings',
  networkpolicy: 'networkpolicies',
  networkpolicies: 'networkpolicies',
  netpol: 'networkpolicies',
}

export function normalizeResource(resource: string): string | undefined {
  return RESOURCE_ALIASES[resource.toLowerCase()]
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
