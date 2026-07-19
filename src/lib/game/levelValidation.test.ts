import { describe, it, expect, vi } from 'vitest'
import { collectLevelErrors, isValidLevel, assertValidLevel } from './levelValidation'

function validLevel(): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primer pipeline',
    description: 'Dispará el pipeline y mirá cómo corre.',
    category: 'basics',
    initialState: {
      stages: [
        { name: 'build', status: 'pending', logs: ['a'], requiresApproval: false, willFailOnce: false },
      ],
    },
    objectives: [
      { description: 'Hacé que el pipeline termine exitosamente', check: { type: 'pipelineSucceeded' } },
    ],
    hints: ['hint 1'],
    maxCommands: 2,
  }
}

describe('collectLevelErrors', () => {
  it('returns no errors for a well-formed level', () => {
    expect(collectLevelErrors(validLevel())).toEqual([])
  })

  it('flags a non-object value', () => {
    expect(collectLevelErrors(null)).toEqual(['level must be an object'])
    expect(collectLevelErrors('nope')).toEqual(['level must be an object'])
  })

  it('flags a missing id', () => {
    const level = validLevel()
    delete level.id
    expect(collectLevelErrors(level)).toContain('id must be a non-empty string')
  })

  it('flags a missing title', () => {
    const level = validLevel()
    delete level.title
    expect(collectLevelErrors(level)).toContain('title must be a non-empty string')
  })

  it('flags a non-string description', () => {
    const level = { ...validLevel(), description: 42 }
    expect(collectLevelErrors(level)).toContain('description must be a string')
  })

  it('flags an invalid category', () => {
    const level = { ...validLevel(), category: 'nonsense' }
    expect(collectLevelErrors(level).some((e) => e.startsWith('category must be'))).toBe(true)
  })

  it('flags hints that are not a string array', () => {
    const level = { ...validLevel(), hints: [1, 2, 3] }
    expect(collectLevelErrors(level)).toContain('hints must be a string[]')
  })

  it('accepts a level with no maxCommands at all', () => {
    const level = validLevel()
    delete level.maxCommands
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags maxCommands when present but not a number', () => {
    const level = { ...validLevel(), maxCommands: '3' }
    expect(collectLevelErrors(level)).toContain('maxCommands must be a number when present')
  })

  it('flags a missing initialState', () => {
    const level = validLevel()
    delete level.initialState
    expect(collectLevelErrors(level)).toContain('initialState must be an object')
  })

  it('flags initialState.stages that is not an array', () => {
    const level = { ...validLevel(), initialState: { stages: 'nope' } }
    expect(collectLevelErrors(level)).toContain('initialState.stages must be an array')
  })

  it('flags a stage that is not an object', () => {
    const level = { ...validLevel(), initialState: { stages: ['nope'] } }
    expect(collectLevelErrors(level)).toContain('initialState.stages[0] must be an object')
  })

  it('flags an invalid stage status', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'exploded', logs: [], requiresApproval: false, willFailOnce: false },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('stages[0].status'))).toBe(true)
  })

  it('flags a stage missing requiresApproval and willFailOnce', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [{ name: 'build', status: 'pending', logs: [] }]
    const errors = collectLevelErrors(level)
    expect(errors.some((e) => e.includes('stages[0].requiresApproval'))).toBe(true)
    expect(errors.some((e) => e.includes('stages[0].willFailOnce'))).toBe(true)
  })

  it('flags objectives that is not an array', () => {
    const level = { ...validLevel(), objectives: 'nope' }
    expect(collectLevelErrors(level)).toContain('objectives must be an array')
  })

  it('flags an objective missing a description', () => {
    const level = validLevel()
    level.objectives = [{ check: { type: 'pipelineSucceeded' } }]
    expect(collectLevelErrors(level)).toContain('objectives[0].description must be a non-empty string')
  })

  it('flags an objective with an invalid check.type', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'flyToTheMoon' } }]
    expect(collectLevelErrors(level).some((e) => e.includes('objectives[0].check.type'))).toBe(true)
  })

  it('flags a stageStatus check missing stage and status', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'stageStatus' } }]
    const errors = collectLevelErrors(level)
    expect(errors.some((e) => e.includes('objectives[0].check.stage'))).toBe(true)
    expect(errors.some((e) => e.includes('objectives[0].check.status'))).toBe(true)
  })

  it('flags a commandRan check with an invalid verb', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'teleport' } }]
    expect(collectLevelErrors(level).some((e) => e.includes('objectives[0].check.verb'))).toBe(true)
  })

  it('accepts a valid commandRan check with an optional stage', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'retry', stage: 'test' } }]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a commandRan check whose optional stage is not a non-empty string', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'retry', stage: 42 } }]
    expect(collectLevelErrors(level).some((e) => e.includes('objectives[0].check.stage'))).toBe(true)
  })
})

describe('isValidLevel', () => {
  it('is true for a well-formed level', () => {
    expect(isValidLevel(validLevel())).toBe(true)
  })

  it('is false for a malformed level', () => {
    expect(isValidLevel({ id: 'x' })).toBe(false)
  })
})

describe('assertValidLevel', () => {
  it('returns the level unchanged when valid', () => {
    const level = validLevel()
    expect(assertValidLevel(level, 'test.json')).toBe(level)
  })

  it('throws mentioning the level id and the source label when invalid', () => {
    const level = { ...validLevel(), category: 'nonsense' }
    expect(() => assertValidLevel(level, 'basics-99.json')).toThrow(/basics-01/)
    expect(() => assertValidLevel(level, 'basics-99.json')).toThrow(/basics-99\.json/)
  })

  it('uses a placeholder id in the error when id itself is missing', () => {
    const level = validLevel()
    delete level.id
    expect(() => assertValidLevel(level, 'mystery.json')).toThrow(/<unknown id>/)
  })

  it('logs to console.error before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const level = { ...validLevel(), title: 123 }
    expect(() => assertValidLevel(level, 'test.json')).toThrow()
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })
})

describe('Wave 2a field validation', () => {
  it('accepts a stage with all Wave 2a fields set validly', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      {
        name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false,
        dependsOn: [], producesArtifact: 'bundle', requiresArtifacts: ['bundle'],
        requiredApprovals: 2, approvalsGranted: 1, cached: true, optional: true,
      },
    ]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags a non-array dependsOn', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, dependsOn: 'build' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('dependsOn'))).toBe(true)
  })

  it('flags a non-string producesArtifact', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, producesArtifact: 42 },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('producesArtifact'))).toBe(true)
  })

  it('flags a non-array requiresArtifacts', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, requiresArtifacts: 'x' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('requiresArtifacts'))).toBe(true)
  })

  it('flags requiredApprovals below 1', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, requiredApprovals: 0 },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('requiredApprovals'))).toBe(true)
  })

  it('flags a negative approvalsGranted', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, approvalsGranted: -1 },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('approvalsGranted'))).toBe(true)
  })

  it('flags a non-boolean cached', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, cached: 'yes' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('cached'))).toBe(true)
  })

  it('flags a non-boolean optional', () => {
    const level = validLevel()
    ;(level.initialState as { stages: unknown[] }).stages = [
      { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, optional: 'yes' },
    ]
    expect(collectLevelErrors(level).some((e) => e.includes('optional'))).toBe(true)
  })

  it('accepts initialState.artifacts as a boolean-valued object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).artifacts = { bundle: true }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags initialState.artifacts that is not an object', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).artifacts = 'nope'
    expect(collectLevelErrors(level).some((e) => e.includes('artifacts'))).toBe(true)
  })

  it('flags initialState.artifacts with a non-boolean value', () => {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).artifacts = { bundle: 'yes' }
    expect(collectLevelErrors(level).some((e) => e.includes('artifacts'))).toBe(true)
  })

  it('accepts category "advanced"', () => {
    const level = { ...validLevel(), category: 'advanced' }
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('accepts an artifactExists objective check', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'artifactExists', artifact: 'bundle' } }]
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('flags an artifactExists check missing its artifact name', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'artifactExists' } }]
    expect(collectLevelErrors(level).some((e) => e.includes('artifact'))).toBe(true)
  })

  it('accepts commandRan checks for the new skip and artifacts verbs', () => {
    const level = validLevel()
    level.objectives = [{ description: 'x', check: { type: 'commandRan', verb: 'skip', stage: 'lint' } }]
    expect(collectLevelErrors(level)).toEqual([])
    level.objectives = [{ description: 'y', check: { type: 'commandRan', verb: 'artifacts' } }]
    expect(collectLevelErrors(level)).toEqual([])
  })
})

describe('Wave 2b: cross-stage dependency graph validation', () => {
  function stagesLevel(stages: unknown[]): Record<string, unknown> {
    const level = validLevel()
    ;(level.initialState as Record<string, unknown>).stages = stages
    return level
  }

  function baseStage(overrides: Record<string, unknown>): Record<string, unknown> {
    return { name: 'build', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false, ...overrides }
  }

  it('accepts a valid fan-out/fan-in graph with artifacts and no problems', () => {
    const level = stagesLevel([
      baseStage({ name: 'build', producesArtifact: 'bundle' }),
      baseStage({ name: 'testA', dependsOn: ['build'] }),
      baseStage({ name: 'testB', dependsOn: ['build'] }),
      baseStage({ name: 'deploy', dependsOn: ['testA', 'testB'], requiresArtifacts: ['bundle'] }),
    ])
    expect(collectLevelErrors(level)).toEqual([])
  })

  it('rejects duplicate stage names', () => {
    const level = stagesLevel([baseStage({ name: 'build' }), baseStage({ name: 'build' })])
    expect(collectLevelErrors(level).some((e) => e.includes('duplicate stage name'))).toBe(true)
  })

  it('rejects a dependsOn referencing a nonexistent stage', () => {
    const level = stagesLevel([baseStage({ name: 'build', dependsOn: ['nope'] })])
    expect(collectLevelErrors(level).some((e) => e.includes('unknown stage'))).toBe(true)
  })

  it('rejects a dependsOn referencing itself', () => {
    const level = stagesLevel([baseStage({ name: 'build', dependsOn: ['build'] })])
    expect(collectLevelErrors(level).some((e) => e.includes('cannot reference itself'))).toBe(true)
  })

  it('rejects requiresArtifacts naming an artifact no stage produces', () => {
    const level = stagesLevel([baseStage({ name: 'deploy', requiresArtifacts: ['ghost'] })])
    expect(collectLevelErrors(level).some((e) => e.includes('no stage produces'))).toBe(true)
  })

  it('rejects a cycle formed entirely from explicit dependsOn edges', () => {
    const level = stagesLevel([
      baseStage({ name: 'a', dependsOn: ['b'] }),
      baseStage({ name: 'b', dependsOn: ['a'] }),
    ])
    expect(collectLevelErrors(level).some((e) => e.includes('dependency cycle'))).toBe(true)
  })

  it('rejects a cycle formed by mixing an explicit edge with the implicit previous-stage fallback', () => {
    // 'a' explicitly depends on 'b'. 'b' declares no dependsOn of its own, so it
    // implicitly falls back to depending on its own previous array entry — 'a'.
    // a -> b (explicit) and b -> a (implicit) is a cycle across the two mechanisms.
    const level = stagesLevel([
      baseStage({ name: 'a', dependsOn: ['b'] }),
      baseStage({ name: 'b' }),
    ])
    expect(collectLevelErrors(level).some((e) => e.includes('dependency cycle'))).toBe(true)
  })

  it('does not flag the implicit sequential fallback used by every pre-Wave-2a level as a cycle', () => {
    const level = stagesLevel([baseStage({ name: 'build' }), baseStage({ name: 'test' }), baseStage({ name: 'deploy' })])
    expect(collectLevelErrors(level)).toEqual([])
  })
})
