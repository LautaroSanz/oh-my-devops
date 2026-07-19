import type { NetState, ParsedCommand } from '../engine/network'
import type { Level, ObjectiveCheck } from './objectives'
import { hasRoute, matchScopedFirewall, protocolsMatch, OPERATOR_SUBNET } from '../engine/simulator'

export function checkObjective(
  check: ObjectiveCheck,
  state: NetState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'firewallRule':
      return state.firewall[String(check.port)] === check.action
    case 'firewallExact': {
      const actualKeys = Object.keys(state.firewall)
      const expectedKeys = Object.keys(check.rules)
      if (actualKeys.length !== expectedKeys.length) return false
      return expectedKeys.every((port) => state.firewall[port] === check.rules[port])
    }
    case 'commandRan':
      return ranCommands.some(
        (cmd) =>
          cmd.verb === check.verb &&
          (check.host === undefined || cmd.host === check.host) &&
          (check.port === undefined || cmd.port === check.port) &&
          (check.from === undefined || cmd.from === check.from) &&
          (check.to === undefined || cmd.to === check.to),
      )
    case 'scopedFirewallRule':
      return state.scopedFirewall.some(
        (r) =>
          r.port === check.port &&
          r.fromSubnet === check.fromSubnet &&
          protocolsMatch(r.protocol, check.protocol) &&
          r.action === check.action,
      )
    case 'hostReachable': {
      const host = state.hosts[check.host]
      if (!host) return false
      const hasRouteToHost = host.subnet === undefined || hasRoute(state, OPERATOR_SUBNET, host.subnet)
      const scoped = matchScopedFirewall(state, host.port, host.protocol)
      const action = scoped ?? (state.firewall[String(host.port)] ?? 'deny')
      const reachable = hasRouteToHost && action === 'allow'
      return reachable === check.reachable
    }
  }
}

export function checkAllObjectives(
  level: Level,
  state: NetState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: Level): void {
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}
