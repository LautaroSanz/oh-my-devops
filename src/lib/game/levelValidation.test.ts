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

  it('accepts the expert category', () => {
    const level = { ...validLevel(), category: 'expert' }
    expect(collectLevelErrors(level)).toEqual([])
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

  it('flags a bucket with an invalid storageClass', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).buckets = {
      data: { name: 'data', region: 'us-east1', storageClass: 'glacier' },
    }
    expect(collectLevelErrors(level).some((e) => e.includes('storageClass'))).toBe(true)
  })

  it('accepts a bucket with a valid storageClass', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).buckets = {
      data: { name: 'data', region: 'us-east1', storageClass: 'archive' },
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a bucket with a malformed lifecycleRule', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).buckets = {
      data: { name: 'data', region: 'us-east1', lifecycleRule: { targetClass: 'archive' } },
    }
    expect(collectLevelErrors(level).some((e) => e.includes('lifecycleRule'))).toBe(true)
  })

  it('accepts a bucket with a well-formed lifecycleRule', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).buckets = {
      data: { name: 'data', region: 'us-east1', lifecycleRule: { targetClass: 'archive', ticksRemaining: 2 } },
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a bucketStorageClass check with an invalid storageClass', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'bucketStorageClass', name: 'data', storageClass: 'glacier' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.storageClass'))).toBe(true)
  })

  it('accepts a well-formed bucketStorageClass check', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'bucketStorageClass', name: 'data', storageClass: 'archive' } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a commandRan check referencing the new clock-tick verb only when misspelled', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'clock-ticks' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.verb'))).toBe(true)
  })

  it('accepts a commandRan check referencing the new clock-tick verb', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'clock-tick' } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a costUnderBudget check with a non-numeric maxHourlyCost', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'costUnderBudget', maxHourlyCost: 'cheap' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('maxHourlyCost'))).toBe(true)
  })

  it('accepts a well-formed costUnderBudget check', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'costUnderBudget', maxHourlyCost: 2 } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('accepts a commandRan check referencing the new instance-resize and cost-estimate verbs', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'instance-resize' } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags initialState.autoscale.currentInstances that is not a number', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).autoscale = { min: 1, max: 3, currentInstances: 'six' }
    expect(collectLevelErrors(level).some((e) => e.includes('currentInstances'))).toBe(true)
  })

  it('accepts initialState.autoscale.currentInstances when it is a number', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).autoscale = { min: 1, max: 3, currentInstances: 2 }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags initialState.load that is not a number', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).load = 'high'
    expect(collectLevelErrors(level).some((e) => e.includes("'initialState.load'"))).toBe(true)
  })

  it('accepts initialState.load when it is a number', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).load = 50
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags an autoscaleCurrentInstances check with a non-numeric count', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'autoscaleCurrentInstances', count: 'six' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.count'))).toBe(true)
  })

  it('accepts a well-formed autoscaleCurrentInstances check', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'autoscaleCurrentInstances', count: 6 } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('accepts a commandRan check referencing the new load-set verb', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'load-set' } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags an iamGrants entry with an invalid effect', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).iamGrants = [{ principal: 'maria', role: 'viewer', effect: 'maybe' }]
    expect(collectLevelErrors(level).some((e) => e.includes('effect'))).toBe(true)
  })

  it('accepts an iamGrants entry with a valid effect', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).iamGrants = [{ principal: 'maria', role: 'viewer', effect: 'deny' }]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('accepts an iamGrants entry with no effect at all', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).iamGrants = [{ principal: 'maria', role: 'viewer' }]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags an iamAccessCheck with a non-string action or non-boolean expected', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'iamAccessCheck', principal: 'maria', action: 1, expected: 'yes' } }],
    }
    const errors = collectLevelErrors(level)
    expect(errors.some((e) => e.includes('check.action'))).toBe(true)
    expect(errors.some((e) => e.includes('check.expected'))).toBe(true)
  })

  it('accepts a well-formed iamAccessCheck', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'iamAccessCheck', principal: 'maria', action: 'write', expected: false } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('accepts a commandRan check referencing the new iam-deny and iam-check verbs', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'iam-deny' } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags an instance with a malformed tags object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).instances = {
      web: { name: 'web', zone: 'us-east1', size: 'small', status: 'running', tags: { team: 5 } },
    }
    expect(collectLevelErrors(level).some((e) => e.includes('tags'))).toBe(true)
  })

  it('accepts an instance with a well-formed tags object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).instances = {
      web: { name: 'web', zone: 'us-east1', size: 'small', status: 'running', tags: { team: 'payments' } },
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a bucket with a malformed tags object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).buckets = {
      data: { name: 'data', region: 'us-east1', tags: 'not-a-record' },
    }
    expect(collectLevelErrors(level).some((e) => e.includes('tags'))).toBe(true)
  })

  it('accepts a bucket with a well-formed tags object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).buckets = {
      data: { name: 'data', region: 'us-east1', tags: { team: 'payments' } },
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a resourceTagged check with an invalid kind', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'resourceTagged', kind: 'volume', name: 'x', key: 'k', value: 'v' } }],
    }
    expect(collectLevelErrors(level).some((e) => e.includes('check.kind'))).toBe(true)
  })

  it('accepts a well-formed resourceTagged check', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'resourceTagged', kind: 'instance', name: 'web', key: 'team', value: 'payments' } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('accepts a commandRan check referencing the new instance-tag and storage-tag verbs', () => {
    const level = {
      ...validLevel(),
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'instance-tag' } }],
    }
    expect(collectLevelErrors(level)).toEqual([])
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
