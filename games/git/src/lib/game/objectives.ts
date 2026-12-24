import type { GitState, GitVerb, FileStatus } from '../engine/repo'

export type LevelCategory = 'basics' | 'challenges' | 'advanced'

export type ObjectiveCheck =
  | { type: 'fileStatus'; path: string; status: FileStatus }
  | { type: 'branchExists'; name: string }
  | { type: 'currentBranch'; name: string }
  | { type: 'branchHead'; name: string; commitId: string }
  | { type: 'commandRan'; verb: GitVerb; name?: string }
  | { type: 'tagExists'; name: string }
  | { type: 'tagPoints'; name: string; commitId: string }
  | { type: 'remoteBranchHead'; remote: string; branch: string; commitId: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: GitState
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
