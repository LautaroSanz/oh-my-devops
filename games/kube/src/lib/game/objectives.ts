import type { ClusterState } from '../engine/resources'

export type LevelCategory = 'basics' | 'workloads' | 'config' | 'debugging' | 'challenges' | 'advanced'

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
  | { type: 'jobStatus'; namespace: string; name: string; status: 'Complete' | 'Failed' | 'Running' }
  | { type: 'hpaConfigured'; namespace: string; name: string; targetName: string; minReplicas: number; maxReplicas: number }
  | { type: 'rbacCanI'; namespace: string; verb: string; resource: string; subject: string; expected: boolean }
  | { type: 'networkPolicyDefaultDeny'; namespace: string; name: string }
  | { type: 'networkPolicyAllowsFrom'; namespace: string; name: string; fromSelector: Record<string, string> }
  | { type: 'deploymentResourcesConfigured'; namespace: string; name: string; requests?: { cpu?: string; memory?: string }; limits?: { cpu?: string; memory?: string } }
  | { type: 'deploymentProbesConfigured'; namespace: string; name: string; hasLiveness: boolean; hasReadiness: boolean }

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
  /**
   * True once this level has been completed at least once within its
   * `timeLimit`. Always `undefined`/`false` for levels with no `timeLimit`.
   * Distinct from `bestTime`, which is recorded for every completion
   * regardless of any time limit.
   */
  underTimeLimit?: boolean
}
