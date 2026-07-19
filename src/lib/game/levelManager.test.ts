import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { NetState, ParsedCommand } from '../engine/network'
import type { Level } from './objectives'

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
