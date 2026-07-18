import type { DaemonSet, StatefulSet } from './resources'
import { formatAge } from './formatter'

/**
 * DESIRED/CURRENT/READY/UP-TO-DATE/AVAILABLE are always 1: this engine
 * doesn't model multi-node topology, so a DaemonSet is a single conceptual
 * object rather than one-pod-per-node — see Wave 2a spec's "explicitly out
 * of scope". NODE SELECTOR is always <none> since node-level targeting
 * isn't modeled at all.
 */
export function formatDaemonSetRow(ds: DaemonSet, clusterTime: number): Record<string, string> {
  return {
    NAME: ds.name,
    DESIRED: '1',
    CURRENT: '1',
    READY: '1',
    'UP-TO-DATE': '1',
    AVAILABLE: '1',
    'NODE SELECTOR': '<none>',
    AGE: formatAge(clusterTime - ds.createdAt),
  }
}

/**
 * READY is always replicas/replicas: this engine's StatefulSets, unlike
 * Deployments, have no linked Pod objects to count real readiness from.
 */
export function formatStatefulSetRow(sts: StatefulSet, clusterTime: number): Record<string, string> {
  return {
    NAME: sts.name,
    READY: `${sts.replicas}/${sts.replicas}`,
    AGE: formatAge(clusterTime - sts.createdAt),
  }
}
