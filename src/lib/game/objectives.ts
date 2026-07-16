import type { PipelineState, PipelineVerb, StageStatus } from '../engine/resources'

export type ObjectiveCheck =
  | { type: 'stageStatus'; stage: string; status: StageStatus }
  | { type: 'pipelineSucceeded' }
  | { type: 'commandRan'; verb: PipelineVerb; stage?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: PipelineState
  objectives: Objective[]
  hints: string[]
}
