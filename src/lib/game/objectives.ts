import type { LinuxState, LinuxVerb, ProcessStatus } from '../engine/filesystem'

export type ObjectiveCheck =
  | { type: 'cwdEquals'; path: string }
  | { type: 'commandRan'; verb: LinuxVerb }
  | { type: 'processStatus'; pid: number; status: ProcessStatus }
  | { type: 'envVar'; name: string; value: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: LinuxState
  objectives: Objective[]
  hints: string[]
}
