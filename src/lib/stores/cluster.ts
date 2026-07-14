import { writable, derived } from 'svelte/store'
import type { ClusterState } from '../engine/resources'
import { createClusterState } from '../engine/simulator'

export const clusterState = writable<ClusterState>(createClusterState())

export const currentNamespace = derived(clusterState, ($s) => $s.currentNamespace)

export const currentPods = derived(clusterState, ($s) => {
  const ns = $s.namespaces[$s.currentNamespace]
  return ns ? Object.values(ns.pods) : []
})

export const currentDeployments = derived(clusterState, ($s) => {
  const ns = $s.namespaces[$s.currentNamespace]
  return ns ? Object.values(ns.deployments) : []
})

export const currentServices = derived(clusterState, ($s) => {
  const ns = $s.namespaces[$s.currentNamespace]
  return ns ? Object.values(ns.services) : []
})

export const currentConfigMaps = derived(clusterState, ($s) => {
  const ns = $s.namespaces[$s.currentNamespace]
  return ns ? Object.values(ns.configmaps) : []
})

export const currentSecrets = derived(clusterState, ($s) => {
  const ns = $s.namespaces[$s.currentNamespace]
  return ns ? Object.values(ns.secrets) : []
})

export function resetCluster(initial?: ClusterState): void {
  clusterState.set(initial ?? createClusterState())
}
