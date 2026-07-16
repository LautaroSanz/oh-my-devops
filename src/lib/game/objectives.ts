import type { CloudState, CloudVerb, InstanceStatus } from '../engine/cloud'

export type ObjectiveCheck =
  | { type: 'instanceStatus'; name: string; status: InstanceStatus }
  | { type: 'iamGrantExists'; principal: string; role: string }
  | { type: 'autoscaleConfig'; min: number; max: number }
  | { type: 'commandRan'; verb: CloudVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: CloudState
  objectives: Objective[]
  hints: string[]
}
