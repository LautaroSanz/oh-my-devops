import { describe, it, expect } from 'vitest'
import { isValidLevel, validateLevel, assertValidLevel } from './levelValidation'

function validLevel(): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primera infraestructura',
    description: 'Todavía no creaste nada.',
    initialState: {
      resources: {
        'instance.web': {
          type: 'instance',
          name: 'web',
          attributes: {},
          status: 'planned',
          desiredAttributes: { size: 'small' },
        },
      },
    },
    objectives: [{ description: 'Aplicá la configuración declarada', check: { type: 'allSynced' } }],
    hints: ['iac plan', 'iac apply'],
    maxCommands: 2,
  }
}

describe('validateLevel', () => {
  it('returns no errors for a well-formed level', () => {
    expect(validateLevel(validLevel())).toEqual([])
  })

  it('flags a non-object level', () => {
    expect(validateLevel('nope')).toEqual(['level must be an object'])
  })

  it('flags a missing id', () => {
    const level = validLevel()
    delete level.id
    expect(validateLevel(level)).toContain('id must be a non-empty string')
  })

  it('flags an empty title', () => {
    const level = { ...validLevel(), title: '' }
    expect(validateLevel(level)).toContain('title must be a non-empty string')
  })

  it('flags a non-string description', () => {
    const level = { ...validLevel(), description: 42 }
    expect(validateLevel(level)).toContain('description must be a string')
  })

  it('flags a non-object initialState', () => {
    const level = { ...validLevel(), initialState: 'nope' }
    expect(validateLevel(level)).toContain('initialState must be an object')
  })

  it('flags initialState without a resources map', () => {
    const level = { ...validLevel(), initialState: {} }
    expect(validateLevel(level)).toContain('initialState.resources must be an object')
  })

  it('flags a resource missing required fields', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    delete state.resources['instance.web'].type
    expect(validateLevel(level).some((e) => e.includes('resources.instance.web.type'))).toBe(true)
  })

  it('flags a resource with non-string attributes', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].attributes = { size: 42 }
    expect(validateLevel(level).some((e) => e.includes('resources.instance.web.attributes'))).toBe(true)
  })

  it('flags a resource with an invalid status', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].status = 'not-a-status'
    expect(validateLevel(level).some((e) => e.includes('resources.instance.web.status'))).toBe(true)
  })

  it('accepts a resource with a valid dependsOn array', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].dependsOn = ['network.vpc']
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a resource with a non-array dependsOn', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].dependsOn = 'network.vpc'
    expect(validateLevel(level).some((e) => e.includes('dependsOn'))).toBe(true)
  })

  it('accepts a resource with a module tag', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].module = 'frontend'
    expect(validateLevel(level)).toEqual([])
  })

  it('flags an empty module tag', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['instance.web'].module = ''
    expect(validateLevel(level).some((e) => e.includes('module'))).toBe(true)
  })

  it('flags a resource key that does not match type.name', () => {
    const level = validLevel()
    const state = level.initialState as { resources: Record<string, Record<string, unknown>> }
    state.resources['wrong.key'] = state.resources['instance.web']
    delete state.resources['instance.web']
    expect(validateLevel(level).some((e) => e.includes('does not match type.name'))).toBe(true)
  })

  it('flags objectives that is not an array', () => {
    const level = { ...validLevel(), objectives: 'nope' }
    expect(validateLevel(level)).toContain('objectives must be an array')
  })

  it('flags an objective missing a description', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    delete objectives[0].description
    expect(validateLevel(level).some((e) => e.includes('objectives[0].description'))).toBe(true)
  })

  it('flags an objective check with an invalid type', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'notAThing' }
    expect(validateLevel(level).some((e) => e.includes('objectives[0].check.type'))).toBe(true)
  })

  it('flags a resourceStatus check missing name and status', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'resourceStatus' }
    const errors = validateLevel(level)
    expect(errors.some((e) => e.includes('check.name'))).toBe(true)
    expect(errors.some((e) => e.includes('check.status'))).toBe(true)
  })

  it('accepts a resourceNotExists check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'resourceNotExists', name: 'instance.web' }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a commandRan check with an invalid verb', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'refresh' }
    expect(validateLevel(level).some((e) => e.includes('check.verb'))).toBe(true)
  })

  it('accepts a commandRan check with an optional name', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'import', name: 'database.legacy' }
    expect(validateLevel(level)).toEqual([])
  })

  it('accepts a commandRan check referencing the new Wave 2a verbs', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'varSet' }
    expect(validateLevel(level)).toEqual([])
  })

  it('accepts a level with declared variables', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.variables = { size: { value: 'small', allowedValues: ['small', 'large'] } }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a malformed variable declaration', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.variables = { size: { allowedValues: ['small'] } }
    expect(validateLevel(level).some((e) => e.includes('initialState.variables.size'))).toBe(true)
  })

  it('accepts a level with pre-seeded workspaces and currentWorkspace', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.workspaces = { prod: {} }
    state.currentWorkspace = 'default'
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a malformed workspace resource map', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.workspaces = { prod: { 'instance.web': { type: 'instance' } } }
    expect(validateLevel(level).some((e) => e.includes('workspaces.prod.instance.web'))).toBe(true)
  })

  it('flags an empty currentWorkspace', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.currentWorkspace = ''
    expect(validateLevel(level).some((e) => e.includes('currentWorkspace'))).toBe(true)
  })

  it('accepts a level with a pre-seeded lock', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.lock = { holder: 'ci-pipeline' }
    expect(validateLevel(level)).toEqual([])
  })

  it('accepts a level with an explicit null lock', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.lock = null
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a malformed lock', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.lock = { holder: 42 }
    expect(validateLevel(level).some((e) => e.includes('lock'))).toBe(true)
  })

  it('accepts a level with pre-seeded workspaceLocks', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.workspaceLocks = { prod: { holder: 'ci-pipeline' }, staging: null }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a malformed workspaceLocks entry', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.workspaceLocks = { prod: { holder: 42 } }
    expect(validateLevel(level).some((e) => e.includes('workspaceLocks.prod'))).toBe(true)
  })

  it('flags a non-object workspaceLocks', () => {
    const level = validLevel()
    const state = level.initialState as Record<string, unknown>
    state.workspaceLocks = 'nope'
    expect(validateLevel(level).some((e) => e.includes('workspaceLocks'))).toBe(true)
  })

  it('accepts a variableEquals check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'variableEquals', name: 'size', value: 'large' }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a variableEquals check missing name/value', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'variableEquals' }
    const errors = validateLevel(level)
    expect(errors.some((e) => e.includes('check.name'))).toBe(true)
    expect(errors.some((e) => e.includes('check.value'))).toBe(true)
  })

  it('accepts a moduleSynced check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'moduleSynced', module: 'frontend' }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a moduleSynced check missing module', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'moduleSynced' }
    expect(validateLevel(level).some((e) => e.includes('check.module'))).toBe(true)
  })

  it('accepts a workspaceIs check', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'workspaceIs', name: 'prod' }
    expect(validateLevel(level)).toEqual([])
  })

  it('flags a workspaceIs check missing name', () => {
    const level = validLevel()
    const objectives = level.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'workspaceIs' }
    expect(validateLevel(level).some((e) => e.includes('check.name'))).toBe(true)
  })

  it('flags hints that is not an array of strings', () => {
    const level = { ...validLevel(), hints: ['ok', 123] }
    expect(validateLevel(level)).toContain('hints must be an array of strings')
  })

  it('flags a non-positive maxCommands', () => {
    const level = { ...validLevel(), maxCommands: 0 }
    expect(validateLevel(level)).toContain('maxCommands must be a positive number when present')
  })

  it('accepts a level without maxCommands', () => {
    const level = validLevel()
    delete level.maxCommands
    expect(validateLevel(level)).toEqual([])
  })
})

describe('isValidLevel', () => {
  it('returns true for a well-formed level', () => {
    expect(isValidLevel(validLevel())).toBe(true)
  })

  it('returns false for a malformed level', () => {
    expect(isValidLevel({ id: 'broken' })).toBe(false)
  })
})

describe('assertValidLevel', () => {
  it('returns the level unchanged when valid', () => {
    const level = validLevel()
    expect(assertValidLevel(level)).toEqual(level)
  })

  it('throws an error naming the given label and the invalid field', () => {
    const level = { ...validLevel(), title: '' }
    expect(() => assertValidLevel(level, 'basics-01')).toThrow(/basics-01/)
    expect(() => assertValidLevel(level, 'basics-01')).toThrow(/title/)
  })

  it('falls back to the level\'s own id in the error message when no label is given', () => {
    const level = { ...validLevel(), title: '' }
    expect(() => assertValidLevel(level)).toThrow(/basics-01/)
  })
})
