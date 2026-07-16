export type FirewallAction = 'allow' | 'deny'

export interface HostState {
  name: string
  ip: string
  port: number
  protocol: string
}

export interface NetState {
  hosts: Record<string, HostState>
  firewall: Record<string, FirewallAction>
}

export type NetVerb = 'dig' | 'ping' | 'fwAllow' | 'fwDeny' | 'fwList'

export interface ParsedCommand {
  verb: NetVerb
  host?: string
  port?: number
}

export interface CommandResult {
  state: NetState
  output: string
  error?: boolean
  clear?: boolean
}
