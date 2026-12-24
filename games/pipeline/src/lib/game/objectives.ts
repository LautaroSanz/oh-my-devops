import type { PipelineState, PipelineVerb, StageStatus } from '../engine/resources'

export type LevelCategory = 'basics' | 'challenges' | 'advanced'

export type ObjectiveCheck =
  | { type: 'stageStatus'; stage: string; status: StageStatus }
  | { type: 'pipelineSucceeded' }
  | { type: 'commandRan'; verb: PipelineVerb; stage?: string }
  | { type: 'artifactExists'; artifact: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: PipelineState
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
