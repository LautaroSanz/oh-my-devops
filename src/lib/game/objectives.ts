import type { ClusterState } from '../engine/resources'

export type LevelCategory = 'basics' | 'workloads' | 'config' | 'debugging' | 'challenges'

export type ObjectiveCheck =
  | { type: 'podStatus'; namespace: string; name: string; status: string; image?: string }
  | { type: 'resourceCount'; namespace: string; resource: string; labelSelector?: Record<string, string>; count: number }
  | { type: 'namespaceExists'; name: string }
  | { type: 'serviceExists'; namespace: string; name: string; serviceType?: string }
  | { type: 'deploymentReplicas'; namespace: string; name: string; replicas: number }
  | { type: 'resourceExists'; namespace: string; resource: string; name: string }
  | { type: 'resourceNotExists'; namespace: string; resource: string; name: string }
  | { type: 'currentNamespace'; name: string }
  | { type: 'configMapData'; namespace: string; name: string; key: string; value: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  difficulty: 1 | 2 | 3
  initialState: ClusterState
  objectives: Objective[]
  hints: string[]
  timeLimit?: number
  maxCommands?: number
  unlocks: string[]
  concepts: string[]
  manifests?: Record<string, string>
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestTime?: number
  bestCommands?: number
  hintsUsed: number
}
