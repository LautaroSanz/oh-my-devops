import type { HelmState, HelmVerb, ReleaseStatus } from '../engine/releases'

export type ObjectiveCheck =
  | { type: 'releaseStatus'; name: string; status: ReleaseStatus }
  | { type: 'releaseRevision'; name: string; revision: number }
  | { type: 'commandRan'; verb: HelmVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: HelmState
  objectives: Objective[]
  hints: string[]
}
