import { describe, it, expect } from 'vitest'
import { createNetState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { NetState, HostState } from './network'

function host(overrides: Partial<HostState> = {}): HostState {
  return { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP', ...overrides }
}

function stateWith(
  hosts: Record<string, HostState> = {},
  firewall: Record<string, 'allow' | 'deny'> = {},
): NetState {
  return { hosts, firewall, subnets: {}, routes: [], scopedFirewall: [] }
}

describe('applyCommand', () => {
  describe('dig', () => {
    it('resolves a known host to its IP', () => {
      const state = stateWith({ web: host() })
      const result = applyCommand(state, parseCommand('net dig web')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('10.0.0.5')
    })

    it('errors with "unknown host" when the host does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('net dig ghost')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('unknown host')
    })

    it('never mutates state', () => {
      const state = stateWith({ web: host() })
      applyCommand(state, parseCommand('net dig web')!)
      expect(state.hosts['web']).toEqual(host())
    })
  })

  describe('ping', () => {
    it('succeeds when the firewall explicitly allows the service port', () => {
      const state = stateWith({ web: host() }, { '80': 'allow' })
      const result = applyCommand(state, parseCommand('net ping web')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('10.0.0.5')
      expect(result.output).toContain('HTTP')
    })

    it('errors with "unknown host" when the host does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('net ping ghost')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('unknown host')
    })

    it('errors with "blocked by firewall" when there is no explicit allow rule (default deny)', () => {
      const state = stateWith({ web: host() }, {})
      const result = applyCommand(state, parseCommand('net ping web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('blocked by firewall')
    })

    it('errors with "blocked by firewall" when the port is explicitly denied', () => {
      const state = stateWith({ web: host() }, { '80': 'deny' })
      const result = applyCommand(state, parseCommand('net ping web')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('blocked by firewall')
    })

    it('never mutates state', () => {
      const state = stateWith({ web: host() }, { '80': 'allow' })
      applyCommand(state, parseCommand('net ping web')!)
      expect(state.firewall).toEqual({ '80': 'allow' })
    })
  })

  describe('fw allow', () => {
    it('adds an allow rule for the given port', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw allow 80')!)
      expect(result.state.firewall['80']).toBe('allow')
    })

    it('overwrites an existing deny rule for the same port', () => {
      const state = stateWith({}, { '80': 'deny' })
      const result = applyCommand(state, parseCommand('net fw allow 80')!)
      expect(result.state.firewall['80']).toBe('allow')
    })

    it('errors when the port is missing', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw allow')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({}, {})
      applyCommand(state, parseCommand('net fw allow 80')!)
      expect(state.firewall['80']).toBeUndefined()
    })
  })

  describe('fw deny', () => {
    it('adds a deny rule for the given port', () => {
      const state = stateWith({}, { '80': 'allow' })
      const result = applyCommand(state, parseCommand('net fw deny 80')!)
      expect(result.state.firewall['80']).toBe('deny')
    })

    it('adds a deny rule even when no rule existed before (redundant with the default)', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw deny 8080')!)
      expect(result.state.firewall['8080']).toBe('deny')
    })

    it('errors when the port is missing', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw deny')!)
      expect(result.error).toBe(true)
    })
  })

  describe('fw list', () => {
    it('lists every explicit rule with its action', () => {
      const state = stateWith({}, { '80': 'allow', '8080': 'deny' })
      const result = applyCommand(state, parseCommand('net fw list')!)
      expect(result.output).toContain('80')
      expect(result.output).toContain('allow')
      expect(result.output).toContain('8080')
      expect(result.output).toContain('deny')
    })

    it('reports there are no explicit rules when the firewall is empty', () => {
      const state = stateWith({}, {})
      const result = applyCommand(state, parseCommand('net fw list')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('deny')
    })
  })

  it('createNetState returns empty hosts, firewall, subnets, routes, and scoped firewall collections', () => {
    expect(createNetState()).toEqual({ hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] })
  })
})
