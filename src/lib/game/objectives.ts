import type { IacState, IacVerb, ResourceStatus } from '../engine/resources'

export type ObjectiveCheck =
  | { type: 'resourceStatus'; name: string; status: ResourceStatus }
  | { type: 'allSynced' }
  | { type: 'resourceNotExists'; name: string }
  | { type: 'commandRan'; verb: IacVerb; name?: string }
  | { type: 'variableEquals'; name: string; value: string }
  | { type: 'moduleSynced'; module: string }
  | { type: 'workspaceIs'; name: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: IacState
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
