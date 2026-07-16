import { describe, it, expect } from 'vitest'
import { collectLevelErrors, isValidLevel, assertValidLevel } from './levelValidation'

function validLevel(): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primera instancia',
    description: 'Creá tu primera instancia.',
    category: 'basics',
    initialState: {
      instances: {},
      buckets: {},
      iamGrants: [],
      autoscale: null,
    },
    objectives: [
      { description: 'Creá la instancia web', check: { type: 'instanceStatus', name: 'web', status: 'running' } },
    ],
    hints: ['Probá cloud instance create web us-east1'],
    maxCommands: 1,
  }
}

describe('collectLevelErrors', () => {
  it('returns no errors for a well-formed level', () => {
    expect(collectLevelErrors(validLevel())).toEqual([])
  })

  it('rejects a non-object value', () => {
    expect(collectLevelErrors(null)).toEqual(['level is not an object'])
    expect(collectLevelErrors('nope')).toEqual(['level is not an object'])
  })

  it('flags a missing or empty id', () => {
    const level = validLevel()
    delete level.id
    expect(collectLevelErrors(level).some((e) => e.includes("'id'"))).toBe(true)
  })

  it('flags a missing title', () => {
    const level = validLevel()
    delete level.title
    expect(collectLevelErrors(level).some((e) => e.includes("'title'"))).toBe(true)
  })

  it('flags an invalid category', () => {
    const level = { ...validLevel(), category: 'advanced' }
    expect(collectLevelErrors(level).some((e) => e.includes("'category'"))).toBe(true)
  })

  it('flags a non-positive maxCommands', () => {
    const level = { ...validLevel(), maxCommands: 0 }
    expect(collectLevelErrors(level).some((e) => e.includes("'maxCommands'"))).toBe(true)
  })

  it('flags a missing initialState.instances', () => {
    const level = validLevel()
    const initialState = level.initialState as Record<string, unknown>
    delete initialState.instances
    expect(collectLevelErrors(level).some((e) => e.includes('initialState.instances'))).toBe(true)
  })

  it('flags an instance with an invalid status', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).instances = {
      web: { name: 'web', zone: 'us-east1', size: 'small', status: 'sleeping' },
    }
    expect(collectLevelErrors(level).some((e) => e.includes('status'))).toBe(true)
  })

  it('flags initialState.autoscale that is not null or {min,max}', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).autoscale = { min: 1 }
    expect(collectLevelErrors(level).some((e) => e.includes('autoscale'))).toBe(true)
  })

  it('flags an empty objectives array', () => {
    const level = { ...validLevel(), objectives: [] }
    expect(collectLevelErrors(level).some((e) => e.includes("'objectives'"))).toBe(true)
  })

  it('flags an objective with an invalid check.type', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'bogus' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.type'))).toBe(true)
  })

  it('flags an autoscaleConfig check missing max', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'autoscaleConfig', min: 2 } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.max'))).toBe(true)
  })

  it('flags a commandRan check with an invalid verb', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'instance-delete' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.verb'))).toBe(true)
  })

  it('flags hints that is not an array', () => {
    const level = { ...validLevel(), hints: 'not-an-array' }
    expect(collectLevelErrors(level).some((e) => e.includes("'hints'"))).toBe(true)
  })
})

describe('isValidLevel', () => {
  it('returns true for a well-formed level', () => {
    expect(isValidLevel(validLevel())).toBe(true)
  })

  it('returns false for a malformed level', () => {
    expect(isValidLevel({ ...validLevel(), category: 'nope' })).toBe(false)
  })
})

describe('assertValidLevel', () => {
  it('returns the level unchanged when valid', () => {
    const level = validLevel()
    expect(assertValidLevel(level)).toEqual(level)
  })

  it('throws with the level id and the offending field when invalid', () => {
    const level = { ...validLevel(), category: 'nope' }
    expect(() => assertValidLevel(level)).toThrow(/basics-01/)
    expect(() => assertValidLevel(level)).toThrow(/category/)
  })
})
