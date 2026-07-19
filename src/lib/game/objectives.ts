import type { LinuxState, LinuxVerb, ProcessStatus } from '../engine/filesystem'

export type ObjectiveCheck =
  | { type: 'cwdEquals'; path: string }
  | { type: 'commandRan'; verb: LinuxVerb }
  | { type: 'processStatus'; pid: number; status: ProcessStatus }
  | { type: 'envVar'; name: string; value: string }
  | { type: 'fileContentEquals'; path: string; content: string }
  | { type: 'symlinkTarget'; path: string; target: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export type LevelCategory = 'basics' | 'challenges' | 'advanced'

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: LinuxState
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
