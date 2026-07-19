import type { HelmState, HelmVerb, ReleaseStatus } from '../engine/releases'

export type LevelCategory = 'basics' | 'challenges' | 'advanced'

export type ObjectiveCheck =
  | { type: 'releaseStatus'; name: string; status: ReleaseStatus; namespace?: string }
  | { type: 'releaseRevision'; name: string; revision: number; namespace?: string }
  | { type: 'commandRan'; verb: HelmVerb; name?: string }
  | { type: 'releaseValue'; name: string; key: string; value: string; namespace?: string }
  | { type: 'hookRan'; name: string; hook: 'pre-install' | 'post-upgrade'; namespace?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  category: LevelCategory
  initialState: HelmState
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
