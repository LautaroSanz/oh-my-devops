import type { DockerState, DockerVerb, ComposeService } from '../engine/resources'

export type LevelCategory = 'basics' | 'challenges' | 'advanced'

export type ObjectiveCheck =
  | { type: 'containerRunning'; name: string }
  | { type: 'containerNotExists'; name: string }
  | { type: 'containerCount'; status?: 'running' | 'exited'; count: number }
  | { type: 'imageExists'; name: string }
  | { type: 'commandRan'; verb: DockerVerb; name?: string }
  | { type: 'volumeExists'; name: string }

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
  initialState: DockerState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number
  composeServices?: ComposeService[]
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestCommands?: number
  hintsUsed: number
}
