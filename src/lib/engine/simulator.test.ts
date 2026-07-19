import { describe, it, expect } from 'vitest'
import { createNetState, applyCommand, hasRoute, matchScopedFirewall, isHostReachable } from './simulator'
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

    it('errors with "NXDOMAIN" when the host does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('net dig ghost')!)
      expect(result.error).toBe(true)
      expect(result.output).toContain('NXDOMAIN')
    })

    it('never mutates state', () => {
      const state = stateWith({ web: host() })
      applyCommand(state, parseCommand('net dig web')!)
      expect(state.hosts['web']).toEqual(host())
    })

    it('dig on an unknown host reports NXDOMAIN explicitly', () => {
      const result = applyCommand(createNetState(), { verb: 'dig', host: 'ghost' })
      expect(result.error).toBe(true)
      expect(result.output).toContain('NXDOMAIN')
    })

    it('dig on a plain A record resolves directly, unchanged from before', () => {
      const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } } }
      const result = applyCommand(state, { verb: 'dig', host: 'web' })
      expect(result.error).toBeFalsy()
      expect(result.output).toContain('10.0.0.5')
    })

    it('dig follows a single CNAME hop to the final A record', () => {
      const state = {
        ...createNetState(),
        hosts: {
          alias: { name: 'alias', ip: '', port: 80, protocol: 'HTTP', cname: 'web' },
          web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' },
        },
      }
      const result = applyCommand(state, { verb: 'dig', host: 'alias' })
      expect(result.error).toBeFalsy()
      expect(result.output).toContain('web')
      expect(result.output).toContain('10.0.0.5')
    })

    it('dig follows a multi-hop CNAME chain', () => {
      const state = {
        ...createNetState(),
        hosts: {
          a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
          b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'c' },
          c: { name: 'c', ip: '10.0.0.9', port: 80, protocol: 'HTTP' },
        },
      }
      const result = applyCommand(state, { verb: 'dig', host: 'a' })
      expect(result.error).toBeFalsy()
      expect(result.output).toContain('10.0.0.9')
    })

    it('dig detects a CNAME cycle without hanging', () => {
      const state = {
        ...createNetState(),
        hosts: {
          a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
          b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'a' },
        },
      }
      const result = applyCommand(state, { verb: 'dig', host: 'a' })
      expect(result.error).toBe(true)
    })

    it('dig renders a single CNAME hop with an arrow, not prose', () => {
      const state = {
        ...createNetState(),
        hosts: {
          alias: { name: 'alias', ip: '', port: 80, protocol: 'HTTP', cname: 'web' },
          web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' },
        },
      }
      const result = applyCommand(state, { verb: 'dig', host: 'alias' })
      expect(result.output).toBe('alias -> web resuelve a 10.0.0.5')
    })

    it('dig renders a multi-hop CNAME chain with arrows, matching traceroute style', () => {
      const state = {
        ...createNetState(),
        hosts: {
          a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
          b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'c' },
          c: { name: 'c', ip: '10.0.0.9', port: 80, protocol: 'HTTP' },
        },
      }
      const result = applyCommand(state, { verb: 'dig', host: 'a' })
      expect(result.output).toBe('a -> b -> c resuelve a 10.0.0.9')
    })

    it('dig on a plain A record keeps the unprefixed "resuelve a" format', () => {
      const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } } }
      const result = applyCommand(state, { verb: 'dig', host: 'web' })
      expect(result.output).toBe('web resuelve a 10.0.0.5')
    })

    it('dig cycle error shows the full closing loop', () => {
      const state = {
        ...createNetState(),
        hosts: {
          a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
          b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'a' },
        },
      }
      const result = applyCommand(state, { verb: 'dig', host: 'a' })
      expect(result.output).toContain('a -> b -> a')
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

    it('ping success message reflects UDP transport instead of hardcoding tcp', () => {
      const state = stateWith({ sensor: host({ name: 'sensor', protocol: 'UDP', port: 161 }) }, { '161': 'allow' })
      const result = applyCommand(state, parseCommand('net ping sensor')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('udp/161')
      expect(result.output).not.toContain('UDP tcp/')
    })

    it('ping success message keeps the existing HTTP-over-tcp shape unchanged', () => {
      const state = stateWith({ web: host() }, { '80': 'allow' })
      const result = applyCommand(state, parseCommand('net ping web')!)
      expect(result.output).toContain('HTTP tcp/80')
    })

    it('ping succeeds for a host with no subnet, exactly as before (backward compat)', () => {
      const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } }, firewall: { '80': 'allow' as const } }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBeFalsy()
    })

    it('ping fails with "no route" when the host has a subnet and no route exists to it', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: { '80': 'allow' as const },
      }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBe(true)
      expect(result.output).toContain('sin ruta')
    })

    it('ping succeeds when a route exists and the flat firewall allows it (no scoped rules)', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: { '80': 'allow' as const },
        routes: [{ from: 'operator', to: 'dmz' }],
      }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBeFalsy()
    })

    it('a scoped rule matching fromSubnet+protocol beats a flat firewall allow', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: { '80': 'allow' as const },
        routes: [{ from: 'operator', to: 'dmz' }],
        scopedFirewall: [{ port: 80, fromSubnet: 'operator', protocol: 'HTTP', action: 'deny' as const }],
      }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBe(true)
    })

    it('a wildcard scoped rule beats the flat firewall when no more specific rule matches', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: { '80': 'deny' as const },
        routes: [{ from: 'operator', to: 'dmz' }],
        scopedFirewall: [{ port: 80, action: 'allow' as const }],
      }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBeFalsy()
    })

    it('a fromSubnet+protocol rule beats a co-matching wildcard rule for the same port', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: {},
        routes: [{ from: 'operator', to: 'dmz' }],
        scopedFirewall: [
          { port: 80, action: 'allow' as const },
          { port: 80, fromSubnet: 'operator', protocol: 'HTTP', action: 'deny' as const },
        ],
      }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBe(true)
    })

    it('a fromSubnet-only rule beats a co-matching protocol-only rule for the same port', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: {},
        routes: [{ from: 'operator', to: 'dmz' }],
        scopedFirewall: [
          { port: 80, protocol: 'HTTP', action: 'allow' as const },
          { port: 80, fromSubnet: 'operator', action: 'deny' as const },
        ],
      }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBe(true)
    })

    it('falls through to the flat firewall when no scoped rule matches this port at all', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: { '80': 'deny' as const },
        routes: [{ from: 'operator', to: 'dmz' }],
        scopedFirewall: [{ port: 443, action: 'allow' as const }],
      }
      const result = applyCommand(state, { verb: 'ping', host: 'web' })
      expect(result.error).toBe(true)
    })
  })

  describe('matchScopedFirewall', () => {
    it('matches a scoped rule protocol case-insensitively', () => {
      const state = {
        ...createNetState(),
        scopedFirewall: [{ port: 80, protocol: 'http', action: 'deny' as const }],
      }
      expect(matchScopedFirewall(state, 80, 'HTTP')).toBe('deny')
    })
  })

  describe('isHostReachable', () => {
    it('is true when there is a route and the firewall allows the port', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: { '80': 'allow' as const },
        routes: [{ from: 'operator', to: 'dmz' }],
      }
      expect(isHostReachable(state, state.hosts.web)).toBe(true)
    })

    it('is false when there is no route to the host subnet', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
        firewall: { '80': 'allow' as const },
      }
      expect(isHostReachable(state, state.hosts.web)).toBe(false)
    })

    it('is false when the firewall blocks the port even with a route', () => {
      const state = {
        ...createNetState(),
        hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP' } },
        firewall: {},
      }
      expect(isHostReachable(state, state.hosts.web)).toBe(false)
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

    it('states the default-deny policy even when explicit rules exist', () => {
      const state = stateWith({}, { '80': 'allow' })
      const result = applyCommand(state, parseCommand('net fw list')!)
      expect(result.output).toContain('80')
      expect(result.output).toContain('allow')
      expect(result.output).toMatch(/default.*deny/i)
    })
  })

  it('createNetState returns empty hosts, firewall, subnets, routes, and scoped firewall collections', () => {
    expect(createNetState()).toEqual({ hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] })
  })

  describe('route add', () => {
    it('route add appends a directional route', () => {
      const result = applyCommand(createNetState(), { verb: 'routeAdd', from: 'operator', to: 'dmz' })
      expect(result.error).toBeFalsy()
      expect(result.state.routes).toEqual([{ from: 'operator', to: 'dmz' }])
    })

    it('route add does not grant the reverse direction', () => {
      const result = applyCommand(createNetState(), { verb: 'routeAdd', from: 'operator', to: 'dmz' })
      expect(hasRoute(result.state, 'dmz', 'operator')).toBe(false)
    })

    it('route add requires both subnets', () => {
      const result = applyCommand(createNetState(), { verb: 'routeAdd', from: 'operator', to: undefined })
      expect(result.error).toBe(true)
    })
  })

  describe('traceroute', () => {
    it('traceroute to a host with no subnet is a direct single hop', () => {
      const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } } }
      const result = applyCommand(state, { verb: 'traceroute', host: 'web' })
      expect(result.error).toBeFalsy()
      expect(result.output).toContain('web')
    })

    it('traceroute finds a multi-hop path through routes', () => {
      const state = {
        ...createNetState(),
        hosts: { db: { name: 'db', ip: '10.0.2.20', port: 5432, protocol: 'TCP', subnet: 'data' } },
        routes: [{ from: 'operator', to: 'dmz' }, { from: 'dmz', to: 'data' }],
      }
      const result = applyCommand(state, { verb: 'traceroute', host: 'db' })
      expect(result.error).toBeFalsy()
      expect(result.output).toContain('operator')
      expect(result.output).toContain('dmz')
      expect(result.output).toContain('data')
    })

    it('traceroute errors with "no route" when no path exists', () => {
      const state = {
        ...createNetState(),
        hosts: { db: { name: 'db', ip: '10.0.2.20', port: 5432, protocol: 'TCP', subnet: 'data' } },
      }
      const result = applyCommand(state, { verb: 'traceroute', host: 'db' })
      expect(result.error).toBe(true)
      expect(result.output).toContain('sin ruta')
    })

    it('traceroute errors for an unknown host', () => {
      const result = applyCommand(createNetState(), { verb: 'traceroute', host: 'ghost' })
      expect(result.error).toBe(true)
    })
  })
})
