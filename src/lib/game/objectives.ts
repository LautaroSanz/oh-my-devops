import type { MonitoringState, MonVerb, AlertStatus } from '../engine/monitoring'

export type ObjectiveCheck =
  | { type: 'commandRan'; verb: MonVerb; name?: string }
  | { type: 'alertStatus'; name: string; status: AlertStatus }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: MonitoringState
  objectives: Objective[]
  hints: string[]
}
