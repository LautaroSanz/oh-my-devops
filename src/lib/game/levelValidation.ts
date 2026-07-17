import type { Level, Objective, ObjectiveCheck } from './objectives'
import type { NetState, HostState, FirewallAction, NetVerb } from '../engine/network'

const VALID_FIREWALL_ACTIONS: ReadonlySet<string> = new Set(['allow', 'deny'])
const VALID_NET_VERBS: ReadonlySet<string> = new Set(['dig', 'ping', 'fwAllow', 'fwDeny', 'fwList'])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set(['firewallRule', 'firewallExact', 'commandRan'])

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

function validateHostState(levelId: string, name: string, value: unknown): HostState {
  if (!isRecord(value)) fail(levelId, `initialState.hosts.${name}`, 'must be an object')
  if (typeof value.name !== 'string') fail(levelId, `initialState.hosts.${name}.name`, 'must be a string')
  if (typeof value.ip !== 'string') fail(levelId, `initialState.hosts.${name}.ip`, 'must be a string')
  if (typeof value.port !== 'number') fail(levelId, `initialState.hosts.${name}.port`, 'must be a number')
  if (typeof value.protocol !== 'string') fail(levelId, `initialState.hosts.${name}.protocol`, 'must be a string')
  return { name: value.name, ip: value.ip, port: value.port, protocol: value.protocol }
}

function validateFirewall(
  levelId: string,
  field: string,
  value: unknown,
): Record<string, FirewallAction> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  const result: Record<string, FirewallAction> = {}
  for (const [port, action] of Object.entries(value)) {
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
  return { hosts, firewall }
}

function validateObjectiveCheck(levelId: string, index: number, value: unknown): ObjectiveCheck {
  const field = `objectives[${index}].check`
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  const type = value.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be one of ${[...VALID_CHECK_TYPES].join('/')}, got "${String(type)}"`)
  }

  if (type === 'firewallRule') {
    if (typeof value.port !== 'number') fail(levelId, `${field}.port`, 'must be a number')
    if (!isFirewallAction(value.action)) fail(levelId, `${field}.action`, 'must be "allow" or "deny"')
    return { type: 'firewallRule', port: value.port, action: value.action }
  }

  if (type === 'firewallExact') {
    const rules = validateFirewall(levelId, `${field}.rules`, value.rules)
    return { type: 'firewallExact', rules }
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
  return {
    type: 'commandRan',
    verb: value.verb as NetVerb,
    host: value.host as string | undefined,
    port: value.port as number | undefined,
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
