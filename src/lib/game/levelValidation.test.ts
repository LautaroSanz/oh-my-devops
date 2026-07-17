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
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'traceroute' } }],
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
})
