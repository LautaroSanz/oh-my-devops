import type { NetState, NetVerb, FirewallAction } from '../engine/network'

export type ObjectiveCheck =
  | { type: 'firewallRule'; port: number; action: FirewallAction }
  | { type: 'firewallExact'; rules: Record<string, FirewallAction> }
  | { type: 'commandRan'; verb: NetVerb; host?: string; port?: number; from?: string; to?: string }
  | { type: 'scopedFirewallRule'; port: number; fromSubnet?: string; protocol?: string; action: FirewallAction }
  | { type: 'hostReachable'; host: string; reachable: boolean }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: NetState
  objectives: Objective[]
  hints: string[]
  maxCommands?: number
}

export interface LevelProgress {
  completed: boolean
  stars: number
  bestTime?: number
  bestCommands?: number
  hintsUsed: number
}
