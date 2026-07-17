import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { PipelineState, ParsedCommand, Stage } from '../engine/resources'
import type { Level } from './objectives'

function stage(overrides: Partial<Stage>): Stage {
  return {
    name: 'build',
    status: 'pending',
    logs: [],
    requiresApproval: false,
    willFailOnce: false,
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('stageStatus matches a stage in the expected status', () => {
    const state: PipelineState = { stages: [stage({ name: 'deploy', status: 'cancelled' })] }
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'cancelled' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'success' }, state, [])).toBe(false)
  })

  it('stageStatus is false when the stage does not exist', () => {
    const state: PipelineState = { stages: [] }
    expect(checkObjective({ type: 'stageStatus', stage: 'deploy', status: 'success' }, state, [])).toBe(false)
  })

  it('pipelineSucceeded is true only when every stage is success', () => {
    const allSuccess: PipelineState = { stages: [stage({ status: 'success' }), stage({ name: 'test', status: 'success' })] }
    const oneFailed: PipelineState = { stages: [stage({ status: 'success' }), stage({ name: 'test', status: 'failed' })] }
    expect(checkObjective({ type: 'pipelineSucceeded' }, allSuccess, [])).toBe(true)
    expect(checkObjective({ type: 'pipelineSucceeded' }, oneFailed, [])).toBe(false)
  })

  it('pipelineSucceeded is false for an empty pipeline', () => {
    expect(checkObjective({ type: 'pipelineSucceeded' }, { stages: [] }, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by stage', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'retry', stage: 'test', flags: {}, args: ['test'] }]
    expect(checkObjective({ type: 'commandRan', verb: 'retry' }, { stages: [] }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'retry', stage: 'test' }, { stages: [] }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'retry', stage: 'build' }, { stages: [] }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'cancel' }, { stages: [] }, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level',
      title: 'Test',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [
        { description: 'a', check: { type: 'pipelineSucceeded' } },
        { description: 'b', check: { type: 'stageStatus', stage: 'deploy', status: 'success' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, { stages: [] }, [])).toEqual([false, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test',
      title: 'Registry Test',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = {
      id: 'registry-test-2',
      title: 'Registry Test 2',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})

describe('registerLevel validation', () => {
  it('registers a well-formed level', () => {
    registerLevel({
      id: 'valid-registration-test',
      title: 'Valid',
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    })
    expect(loadLevel('valid-registration-test')?.id).toBe('valid-registration-test')
  })

  it('throws when id is missing', () => {
    const malformed: unknown = {
      title: 'No id',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    expect(() => registerLevel(malformed)).toThrow(/id must be a non-empty string/)
  })

  it('throws when category is invalid, naming the source label', () => {
    const malformed: unknown = {
      id: 'bad-category',
      title: 'Bad',
      description: '',
      category: 'nonsense',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
    expect(() => registerLevel(malformed, 'bad-category.json')).toThrow(/bad-category\.json/)
    expect(() => registerLevel(malformed, 'bad-category.json')).toThrow(/"bad-category"/)
  })

  it('throws when a stage has an invalid status', () => {
    const malformed: unknown = {
      id: 'bad-stage',
      title: 'Bad',
      description: '',
      category: 'basics',
      initialState: {
        stages: [{ name: 'build', status: 'exploded', logs: [], requiresApproval: false, willFailOnce: false }],
      },
      objectives: [],
      hints: [],
    }
    expect(() => registerLevel(malformed)).toThrow(/stages\[0\]\.status/)
  })

  it('does not register a malformed level', () => {
    const malformed: unknown = { id: 'never-registered' }
    expect(() => registerLevel(malformed)).toThrow()
    expect(loadLevel('never-registered')).toBeUndefined()
  })
})
