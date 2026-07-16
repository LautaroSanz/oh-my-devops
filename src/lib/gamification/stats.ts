import type { ClusterState, NamespaceState } from '../engine/resources'

function sumAcrossNamespaces(state: ClusterState, pick: (ns: NamespaceState) => number): number {
  return Object.values(state.namespaces).reduce((sum, ns) => sum + pick(ns), 0)
}

export function countPods(state: ClusterState): number {
  return sumAcrossNamespaces(state, (ns) => Object.keys(ns.pods).length)
}

export function countNamespaces(state: ClusterState): number {
  return Object.keys(state.namespaces).length
}

export function countSandboxResources(state: ClusterState): number {
  return sumAcrossNamespaces(
    state,
    (ns) =>
      Object.keys(ns.pods).length +
      Object.keys(ns.deployments).length +
      Object.keys(ns.services).length +
      Object.keys(ns.configmaps).length +
      Object.keys(ns.secrets).length,
  )
}

export function maxDeploymentReplicas(state: ClusterState): number {
  let max = 0
  for (const ns of Object.values(state.namespaces)) {
    for (const deploy of Object.values(ns.deployments)) {
      if (deploy.replicas > max) max = deploy.replicas
    }
  }
  return max
}
