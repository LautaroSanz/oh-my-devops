import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import { createNetState } from '../engine/simulator'
import type { NetState, ParsedCommand } from '../engine/network'
import type { Level } from './objectives'
import type { ObjectiveCheck } from './objectives'

describe('checkObjective', () => {
  it('firewallRule matches an explicit rule for the given port', () => {
    const state: NetState = { hosts: {}, firewall: { '80': 'allow' }, subnets: {}, routes: [], scopedFirewall: [] }
    expect(checkObjective({ type: 'firewallRule', port: 80, action: 'allow' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'firewallRule', port: 80, action: 'deny' }, state, [])).toBe(false)
  })

  it('firewallRule is false when there is no explicit rule for the port', () => {
    const state: NetState = { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] }
    expect(checkObjective({ type: 'firewallRule', port: 80, action: 'deny' }, state, [])).toBe(false)
  })

  it('firewallExact matches only when the ruleset has exactly the expected entries', () => {
    const state: NetState = { hosts: {}, firewall: { '80': 'allow', '5432': 'deny' }, subnets: {}, routes: [], scopedFirewall: [] }
    expect(checkObjective({ type: 'firewallExact', rules: { '80': 'allow', '5432': 'deny' } }, state, [])).toBe(true)
    expect(checkObjective({ type: 'firewallExact', rules: { '80': 'allow' } }, state, [])).toBe(false)
    expect(checkObjective({ type: 'firewallExact', rules: { '80': 'allow', '5432': 'allow' } }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by host or port', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'ping', host: 'web' }]
    const state: NetState = { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] }
    expect(checkObjective({ type: 'commandRan', verb: 'ping' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'ping', host: 'web' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'ping', host: 'db' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'dig' }, state, ranCommands)).toBe(false)
  })

  it('commandRan optionally scopes by from/to for routeAdd', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'routeAdd', from: 'operator', to: 'dmz' }]
    const state: NetState = { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] }
    expect(checkObjective({ type: 'commandRan', verb: 'routeAdd' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'routeAdd', from: 'operator', to: 'dmz' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'routeAdd', from: 'operator', to: 'datos' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'routeAdd', from: 'dmz', to: 'operator' }, state, ranCommands)).toBe(false)
  })

  it('scopedFirewallRule objective is satisfied when a matching rule with that action exists', () => {
    const state = { ...createNetState(), scopedFirewall: [{ port: 80, fromSubnet: 'operator', action: 'allow' as const }] }
    const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('scopedFirewallRule objective is not satisfied when the action differs', () => {
    const state = { ...createNetState(), scopedFirewall: [{ port: 80, fromSubnet: 'operator', action: 'deny' as const }] }
    const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('scopedFirewallRule objective matches protocol case-insensitively against the rule', () => {
    const state = { ...createNetState(), scopedFirewall: [{ port: 80, protocol: 'HTTPS', action: 'allow' as const }] }
    const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: 80, protocol: 'https', action: 'allow' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('hostReachable objective is satisfied when the host is currently reachable', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' as const },
    }
    const check: ObjectiveCheck = { type: 'hostReachable', host: 'web', reachable: true }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('hostReachable objective can assert a negative (still unreachable)', () => {
    const state = {
      ...createNetState(),
      hosts: { db: { name: 'db', ip: '10.0.0.20', port: 5432, protocol: 'TCP', subnet: 'data' } },
    }
    const check: ObjectiveCheck = { type: 'hostReachable', host: 'db', reachable: false }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('hostReachable is false for an unknown host regardless of the expected value', () => {
    const state = createNetState()
    expect(checkObjective({ type: 'hostReachable', host: 'ghost', reachable: true }, state, [])).toBe(false)
    expect(checkObjective({ type: 'hostReachable', host: 'ghost', reachable: false }, state, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] },
      objectives: [
        { description: 'a', check: { type: 'firewallRule', port: 80, action: 'allow' } },
        { description: 'b', check: { type: 'firewallRule', port: 80, action: 'deny' } },
      ],
      hints: [],
    }
    const state: NetState = { hosts: {}, firewall: { '80': 'allow' }, subnets: {}, routes: [], scopedFirewall: [] }
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
