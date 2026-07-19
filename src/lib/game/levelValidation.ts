import type { Level, Objective, ObjectiveCheck } from './objectives'
import type {
  NetState,
  HostState,
  FirewallAction,
  NetVerb,
  SubnetState,
  Route,
  ScopedFirewallRule,
} from '../engine/network'

const VALID_FIREWALL_ACTIONS: ReadonlySet<string> = new Set(['allow', 'deny'])
const VALID_NET_VERBS: ReadonlySet<string> = new Set([
  'dig',
  'ping',
  'fwAllow',
  'fwDeny',
  'fwList',
  'routeAdd',
  'traceroute',
])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'firewallRule',
  'firewallExact',
  'commandRan',
  'scopedFirewallRule',
  'hostReachable',
])

export class LevelValidationError extends Error {
  constructor(levelId: string, field: string, reason: string) {
    super(`Invalid level "${levelId}": field "${field}" ${reason}`)
    this.name = 'LevelValidationError'
  }
}

function fail(levelId: string, field: string, reason: string): never {
  throw new LevelValidationError(levelId, field, reason)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFirewallAction(value: unknown): value is FirewallAction {
  return typeof value === 'string' && VALID_FIREWALL_ACTIONS.has(value)
}

const MIN_PORT = 1
const MAX_PORT = 65535

function isValidPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_PORT && value <= MAX_PORT
}

function isValidPortKey(key: string): boolean {
  return /^\d+$/.test(key) && isValidPort(Number(key))
}

function validateHostState(levelId: string, name: string, value: unknown): HostState {
  if (!isRecord(value)) fail(levelId, `initialState.hosts.${name}`, 'must be an object')
  if (typeof value.name !== 'string') fail(levelId, `initialState.hosts.${name}.name`, 'must be a string')
  if (typeof value.ip !== 'string') fail(levelId, `initialState.hosts.${name}.ip`, 'must be a string')
  if (!isValidPort(value.port)) fail(levelId, `initialState.hosts.${name}.port`, 'must be an integer between 1 and 65535')
  if (typeof value.protocol !== 'string') fail(levelId, `initialState.hosts.${name}.protocol`, 'must be a string')

  const host: HostState = { name: value.name, ip: value.ip, port: value.port, protocol: value.protocol }

  if (value.subnet !== undefined) {
    if (typeof value.subnet !== 'string') fail(levelId, `initialState.hosts.${name}.subnet`, 'must be a string when present')
    host.subnet = value.subnet
  }
  if (value.cname !== undefined) {
    if (typeof value.cname !== 'string') fail(levelId, `initialState.hosts.${name}.cname`, 'must be a string when present')
    host.cname = value.cname
  }

  return host
}

function validateSubnets(levelId: string, field: string, value: unknown): Record<string, SubnetState> {
  if (value === undefined) return {}
  if (!isRecord(value)) fail(levelId, field, 'must be an object when present')
  const subnets: Record<string, SubnetState> = {}
  for (const [name, entry] of Object.entries(value)) {
    if (!isRecord(entry) || typeof entry.name !== 'string') {
      fail(levelId, `${field}.${name}`, 'must be an object with a string "name"')
    }
    subnets[name] = { name: entry.name }
  }
  return subnets
}

function validateRoutes(levelId: string, field: string, value: unknown): Route[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array when present')
  return value.map((entry, i) => {
    if (!isRecord(entry) || typeof entry.from !== 'string' || typeof entry.to !== 'string') {
      fail(levelId, `${field}[${i}]`, 'must be an object with string "from" and "to"')
    }
    return { from: entry.from, to: entry.to }
  })
}

function validateScopedFirewall(levelId: string, field: string, value: unknown): ScopedFirewallRule[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array when present')
  return value.map((entry, i) => {
    const entryField = `${field}[${i}]`
    if (!isRecord(entry)) fail(levelId, entryField, 'must be an object')
    if (!isValidPort(entry.port)) fail(levelId, `${entryField}.port`, 'must be an integer between 1 and 65535')
    if (!isFirewallAction(entry.action)) fail(levelId, `${entryField}.action`, 'must be "allow" or "deny"')
    const rule: ScopedFirewallRule = { port: entry.port, action: entry.action }
    if (entry.fromSubnet !== undefined) {
      if (typeof entry.fromSubnet !== 'string') fail(levelId, `${entryField}.fromSubnet`, 'must be a string when present')
      rule.fromSubnet = entry.fromSubnet
    }
    if (entry.protocol !== undefined) {
      if (typeof entry.protocol !== 'string') fail(levelId, `${entryField}.protocol`, 'must be a string when present')
      rule.protocol = entry.protocol
    }
    return rule
  })
}

function validateFirewall(
  levelId: string,
  field: string,
  value: unknown,
): Record<string, FirewallAction> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  const result: Record<string, FirewallAction> = {}
  for (const [port, action] of Object.entries(value)) {
    if (!isValidPortKey(port)) {
      fail(levelId, `${field}.${port}`, `key must be a valid port number (1-65535), got "${port}"`)
    }
    if (!isFirewallAction(action)) {
      fail(levelId, `${field}.${port}`, `must be "allow" or "deny", got "${String(action)}"`)
    }
    result[port] = action
  }
  return result
}

function validateInitialState(levelId: string, value: unknown): NetState {
  if (!isRecord(value)) fail(levelId, 'initialState', 'must be an object')
  if (!isRecord(value.hosts)) fail(levelId, 'initialState.hosts', 'must be an object')

  const hosts: Record<string, HostState> = {}
  for (const [name, hostValue] of Object.entries(value.hosts)) {
    hosts[name] = validateHostState(levelId, name, hostValue)
  }

  const firewall = validateFirewall(levelId, 'initialState.firewall', value.firewall)
  const subnets = validateSubnets(levelId, 'initialState.subnets', value.subnets)
  const routes = validateRoutes(levelId, 'initialState.routes', value.routes)
  const scopedFirewall = validateScopedFirewall(levelId, 'initialState.scopedFirewall', value.scopedFirewall)

  return { hosts, firewall, subnets, routes, scopedFirewall }
}

function validateObjectiveCheck(levelId: string, index: number, value: unknown): ObjectiveCheck {
  const field = `objectives[${index}].check`
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  const type = value.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be one of ${[...VALID_CHECK_TYPES].join('/')}, got "${String(type)}"`)
  }

  if (type === 'firewallRule') {
    if (!isValidPort(value.port)) fail(levelId, `${field}.port`, 'must be an integer between 1 and 65535')
    if (!isFirewallAction(value.action)) fail(levelId, `${field}.action`, 'must be "allow" or "deny"')
    return { type: 'firewallRule', port: value.port, action: value.action }
  }

  if (type === 'firewallExact') {
    const rules = validateFirewall(levelId, `${field}.rules`, value.rules)
    return { type: 'firewallExact', rules }
  }

  if (type === 'scopedFirewallRule') {
    if (!isValidPort(value.port)) fail(levelId, `${field}.port`, 'must be an integer between 1 and 65535')
    if (!isFirewallAction(value.action)) fail(levelId, `${field}.action`, 'must be "allow" or "deny"')
    const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: value.port, action: value.action }
    if (value.fromSubnet !== undefined) {
      if (typeof value.fromSubnet !== 'string') fail(levelId, `${field}.fromSubnet`, 'must be a string when present')
      check.fromSubnet = value.fromSubnet
    }
    if (value.protocol !== undefined) {
      if (typeof value.protocol !== 'string') fail(levelId, `${field}.protocol`, 'must be a string when present')
      check.protocol = value.protocol
    }
    return check
  }

  if (type === 'hostReachable') {
    if (typeof value.host !== 'string' || value.host.length === 0) fail(levelId, `${field}.host`, 'must be a non-empty string')
    if (typeof value.reachable !== 'boolean') fail(levelId, `${field}.reachable`, 'must be a boolean')
    return { type: 'hostReachable', host: value.host, reachable: value.reachable }
  }

  // type === 'commandRan'
  if (typeof value.verb !== 'string' || !VALID_NET_VERBS.has(value.verb)) {
    fail(levelId, `${field}.verb`, `must be one of ${[...VALID_NET_VERBS].join('/')}, got "${String(value.verb)}"`)
  }
  if (value.host !== undefined && typeof value.host !== 'string') {
    fail(levelId, `${field}.host`, 'must be a string when present')
  }
  if (value.port !== undefined && typeof value.port !== 'number') {
    fail(levelId, `${field}.port`, 'must be a number when present')
  }
  if (value.from !== undefined && typeof value.from !== 'string') {
    fail(levelId, `${field}.from`, 'must be a string when present')
  }
  if (value.to !== undefined && typeof value.to !== 'string') {
    fail(levelId, `${field}.to`, 'must be a string when present')
  }
  return {
    type: 'commandRan',
    verb: value.verb as NetVerb,
    host: value.host as string | undefined,
    port: value.port as number | undefined,
    from: value.from as string | undefined,
    to: value.to as string | undefined,
  }
}

function validateObjective(levelId: string, index: number, value: unknown): Objective {
  const field = `objectives[${index}]`
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  if (typeof value.description !== 'string') fail(levelId, `${field}.description`, 'must be a string')

  const check = validateObjectiveCheck(levelId, index, value.check)
  return { description: value.description, check }
}

export function validateLevel(data: unknown): Level {
  if (!isRecord(data)) throw new LevelValidationError('unknown', '(root)', 'must be an object')

  const levelId = typeof data.id === 'string' && data.id.length > 0 ? data.id : 'unknown'

  if (typeof data.id !== 'string' || data.id.length === 0) {
    fail(levelId, 'id', 'must be a non-empty string')
  }
  if (typeof data.title !== 'string' || data.title.length === 0) {
    fail(levelId, 'title', 'must be a non-empty string')
  }
  if (typeof data.description !== 'string') {
    fail(levelId, 'description', 'must be a string')
  }

  const initialState = validateInitialState(levelId, data.initialState)

  if (!Array.isArray(data.objectives) || data.objectives.length === 0) {
    fail(levelId, 'objectives', 'must be a non-empty array')
  }
  const objectives = data.objectives.map((obj, i) => validateObjective(levelId, i, obj))

  if (!Array.isArray(data.hints) || !data.hints.every((h) => typeof h === 'string')) {
    fail(levelId, 'hints', 'must be an array of strings')
  }

  if (data.maxCommands !== undefined && typeof data.maxCommands !== 'number') {
    fail(levelId, 'maxCommands', 'must be a number when present')
  }

  return {
    id: data.id,
    title: data.title,
    description: data.description,
    initialState,
    objectives,
    hints: data.hints as string[],
    maxCommands: data.maxCommands as number | undefined,
  }
}
