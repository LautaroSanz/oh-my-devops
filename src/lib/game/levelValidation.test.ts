import { describe, it, expect } from 'vitest'
import { validateLevel } from './levelValidation'

function validRawLevel(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: 'basics-01',
    title: 'Primera resolución DNS',
    description: 'desc',
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' },
    },
    objectives: [{ description: 'obj', check: { type: 'commandRan', verb: 'dig', host: 'web' } }],
    hints: ['hint'],
    maxCommands: 1,
    ...overrides,
  }
}

describe('validateLevel', () => {
  it('accepts a well-formed level and returns it typed', () => {
    const level = validateLevel(validRawLevel())
    expect(level.id).toBe('basics-01')
    expect(level.initialState.hosts.web.ip).toBe('10.0.0.5')
  })

  it('accepts a level with no maxCommands', () => {
    const raw = validRawLevel() as Record<string, unknown>
    delete raw.maxCommands
    const level = validateLevel(raw)
    expect(level.maxCommands).toBeUndefined()
  })

  it('throws mentioning the field when id is missing', () => {
    const raw = validRawLevel({ id: undefined })
    expect(() => validateLevel(raw)).toThrow(/"id"/)
  })

  it('throws mentioning the level id and field when title is missing', () => {
    const raw = validRawLevel({ title: '' })
    expect(() => validateLevel(raw)).toThrow(/basics-01/)
    expect(() => validateLevel(raw)).toThrow(/"title"/)
  })

  it('throws when a host is missing a required field', () => {
    const raw = validRawLevel({
      initialState: { hosts: { web: { name: 'web', ip: '10.0.0.5' } }, firewall: {} },
    })
    expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
  })

  it('throws when a host port is not a positive integer', () => {
    const raw = validRawLevel({
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 0, protocol: 'HTTP' } },
        firewall: {},
      },
    })
    expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
  })

  it('throws when a host port is out of range', () => {
    const raw = validRawLevel({
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 70000, protocol: 'HTTP' } },
        firewall: {},
      },
    })
    expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
  })

  it('throws when a host port is not an integer', () => {
    const raw = validRawLevel({
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80.5, protocol: 'HTTP' } },
        firewall: {},
      },
    })
    expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
  })

  it('throws when a firewall rule key is not a valid port', () => {
    const raw = validRawLevel({
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        firewall: { abc: 'allow' },
      },
    })
    expect(() => validateLevel(raw)).toThrow(/firewall/)
  })

  it('throws when a scopedFirewallRule port is invalid', () => {
    const raw = validRawLevel({
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        firewall: {},
        scopedFirewall: [{ port: -1, action: 'allow' }],
      },
    })
    expect(() => validateLevel(raw)).toThrow(/scopedFirewall/)
  })

  it('throws when a firewallRule objective check port is invalid', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'firewallRule', port: 999999, action: 'allow' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/check\.port/)
  })

  it('throws when a firewall entry has an invalid action', () => {
    const raw = validRawLevel({
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
        firewall: { '80': 'maybe' },
      },
    })
    expect(() => validateLevel(raw)).toThrow(/firewall\.80/)
  })

  it('throws when objectives is empty', () => {
    const raw = validRawLevel({ objectives: [] })
    expect(() => validateLevel(raw)).toThrow(/objectives/)
  })

  it('throws when an objective check has an unknown type', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'bogus' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/check\.type/)
  })

  it('throws when a commandRan check has an unknown verb', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'frobnicate' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/check\.verb/)
  })

  it('throws when firewallRule action is invalid', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'firewallRule', port: 80, action: 'maybe' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/check\.action/)
  })

  it('throws when hints is not an array of strings', () => {
    const raw = validRawLevel({ hints: ['ok', 42] })
    expect(() => validateLevel(raw)).toThrow(/hints/)
  })

  it('throws when the root value is not an object', () => {
    expect(() => validateLevel(null)).toThrow()
    expect(() => validateLevel('nope')).toThrow()
  })

  it('accepts a host with subnet and cname', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP', subnet: 'dmz', cname: 'alias-for-web' } },
        firewall: {},
      },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'dig', host: 'web' } }],
      hints: [],
    })
    expect(level.initialState.hosts.web.subnet).toBe('dmz')
    expect(level.initialState.hosts.web.cname).toBe('alias-for-web')
  })

  it('defaults subnets/routes/scopedFirewall to empty when absent', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'dig' } }],
      hints: [],
    })
    expect(level.initialState.subnets).toEqual({})
    expect(level.initialState.routes).toEqual([])
    expect(level.initialState.scopedFirewall).toEqual([])
  })

  it('accepts explicit subnets/routes/scopedFirewall', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: {
        hosts: {},
        firewall: {},
        subnets: { dmz: { name: 'dmz' } },
        routes: [{ from: 'operator', to: 'dmz' }],
        scopedFirewall: [{ port: 80, fromSubnet: 'operator', protocol: 'HTTP', action: 'allow' }],
      },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'dig' } }],
      hints: [],
    })
    expect(level.initialState.subnets.dmz).toEqual({ name: 'dmz' })
    expect(level.initialState.routes).toEqual([{ from: 'operator', to: 'dmz' }])
    expect(level.initialState.scopedFirewall).toEqual([{ port: 80, fromSubnet: 'operator', protocol: 'HTTP', action: 'allow' }])
  })

  it('accepts commandRan with routeAdd verb and from/to fields', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'routeAdd', from: 'operator', to: 'dmz' } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'commandRan', verb: 'routeAdd', from: 'operator', to: 'dmz' })
  })

  it('accepts a scopedFirewallRule objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' })
  })

  it('accepts a hostReachable objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'hostReachable', host: 'db', reachable: false } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'hostReachable', host: 'db', reachable: false })
  })
})
