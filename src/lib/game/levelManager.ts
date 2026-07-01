import type { ClusterState, NamespaceState } from '../engine/resources'
import type { Level, LevelProgress, ObjectiveCheck } from './objectives'

// ---------------------------------------------------------------------------
// Objective checker
// ---------------------------------------------------------------------------

export function checkObjective(check: ObjectiveCheck, state: ClusterState): boolean {
  switch (check.type) {
    case 'podStatus': {
      const pod = state.namespaces[check.namespace]?.pods[check.name]
      if (!pod) return false
      if (pod.status !== check.status) return false
      if (check.image && pod.image !== check.image) return false
      return true
    }
    case 'resourceCount': {
      const ns = state.namespaces[check.namespace]
      if (!ns) return false
      const collection = ns[check.resource as keyof NamespaceState]
      if (!collection || typeof collection !== 'object') return false
      let items = Object.values(collection) as Array<{ labels?: Record<string, string> }>
      if (check.labelSelector) {
        items = items.filter((item) =>
          Object.entries(check.labelSelector!).every(
            ([k, v]) => item.labels?.[k] === v,
          ),
        )
      }
      return items.length === check.count
    }
    case 'namespaceExists':
      return check.name in state.namespaces
    case 'serviceExists': {
      const svc = state.namespaces[check.namespace]?.services[check.name]
      if (!svc) return false
      if (check.serviceType && svc.type !== check.serviceType) return false
      return true
    }
    case 'deploymentReplicas': {
      const deploy = state.namespaces[check.namespace]?.deployments[check.name]
      if (!deploy) return false
      return deploy.replicas === check.replicas
    }
    case 'resourceExists': {
      const ns = state.namespaces[check.namespace]
      if (!ns) return false
      const collection = ns[check.resource as keyof NamespaceState] as Record<string, unknown> | undefined
      return collection ? check.name in collection : false
    }
    case 'resourceNotExists': {
      const ns = state.namespaces[check.namespace]
      if (!ns) return true
      const collection = ns[check.resource as keyof NamespaceState] as Record<string, unknown> | undefined
      return collection ? !(check.name in collection) : true
    }
    case 'currentNamespace':
      return state.currentNamespace === check.name
    case 'configMapData': {
      const cm = state.namespaces[check.namespace]?.configmaps[check.name]
      if (!cm) return false
      return cm.data[check.key] === check.value
    }
  }
}

export function checkAllObjectives(level: Level, state: ClusterState): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state))
}

// ---------------------------------------------------------------------------
// Level registry
// ---------------------------------------------------------------------------

const LEVEL_REGISTRY: Record<string, Level> = {}
const FIRST_LEVEL = 'basics-01'

export function registerLevel(level: Level): void {
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}

export function getUnlockedLevels(progress: Record<string, LevelProgress>): string[] {
  const unlocked = new Set<string>([FIRST_LEVEL])

  for (const [id, p] of Object.entries(progress)) {
    if (p.completed) {
      unlocked.add(id)
      const level = LEVEL_REGISTRY[id]
      if (level) {
        for (const next of level.unlocks) unlocked.add(next)
      }
    }
  }

  return [...unlocked]
}

