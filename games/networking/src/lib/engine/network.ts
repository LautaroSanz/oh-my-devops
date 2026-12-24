export type FirewallAction = 'allow' | 'deny'

export interface HostState {
  name: string
  ip: string
  port: number
  protocol: string
  subnet?: string
  cname?: string
}

export interface SubnetState {
  name: string
}

export interface Route {
  from: string
  to: string
}

export interface ScopedFirewallRule {
  port: number
  fromSubnet?: string
  protocol?: string
  action: FirewallAction
}

export interface NetState {
  hosts: Record<string, HostState>
  firewall: Record<string, FirewallAction>
  subnets: Record<string, SubnetState>
  routes: Route[]
  scopedFirewall: ScopedFirewallRule[]
}

export type NetVerb = 'dig' | 'ping' | 'fwAllow' | 'fwDeny' | 'fwList' | 'routeAdd' | 'traceroute'

export interface ParsedCommand {
  verb: NetVerb
  host?: string
  port?: number
  from?: string
  to?: string
}

export interface CommandResult {
  state: NetState
  output: string
  error?: boolean
  clear?: boolean
}
