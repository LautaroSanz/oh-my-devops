import type { CloudState, CloudVerb, InstanceStatus, StorageClass } from '../engine/cloud'

export type ObjectiveCheck =
  | { type: 'instanceStatus'; name: string; status: InstanceStatus }
  | { type: 'iamGrantExists'; principal: string; role: string }
  | { type: 'autoscaleConfig'; min: number; max: number }
  | { type: 'commandRan'; verb: CloudVerb; name?: string }
  | { type: 'bucketStorageClass'; name: string; storageClass: StorageClass }
  | { type: 'costUnderBudget'; maxHourlyCost: number }
  | { type: 'autoscaleCurrentInstances'; count: number }
  | { type: 'iamAccessCheck'; principal: string; action: string; expected: boolean }
  | { type: 'resourceTagged'; kind: 'instance' | 'bucket'; name: string; key: string; value: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export const LEVEL_CATEGORIES = ['basics', 'challenges', 'expert'] as const
export type LevelCategory = (typeof LEVEL_CATEGORIES)[number]

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: CloudState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestCommands?: number
  hintsUsed: number
}
