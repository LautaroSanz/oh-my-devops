import { describe, it, expect } from 'vitest'
import {
  checkObjective,
  checkAllObjectives,
  registerLevel,
  loadLevel,
  getAllLevels,
  areAllBasicsComplete,
  areAllChallengesComplete,
  isLevelUnlocked,
} from './levelManager'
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

describe('level unlocking', () => {
  function basicsLevel(id: string): Level {
    return {
      id,
      title: id,
      description: '',
      category: 'basics',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
  }

  function challengeLevel(id: string): Level {
    return {
      id,
      title: id,
      description: '',
      category: 'challenges',
      initialState: { stages: [] },
      objectives: [],
      hints: [],
    }
  }

  it('basics levels are always unlocked, regardless of progress', () => {
    const levels = [basicsLevel('b1')]
    expect(isLevelUnlocked(levels[0], levels, {})).toBe(true)
  })

  it('challenges are locked when no basics are completed', () => {
    const levels = [basicsLevel('b1'), challengeLevel('c1')]
    expect(isLevelUnlocked(levels[1], levels, {})).toBe(false)
  })

  it('challenges are locked when only some basics are completed', () => {
    const levels = [basicsLevel('b1'), basicsLevel('b2'), challengeLevel('c1')]
    const progress = { b1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(levels[2], levels, progress)).toBe(false)
  })

  it('challenges unlock once every basics level is completed', () => {
    const levels = [basicsLevel('b1'), basicsLevel('b2'), challengeLevel('c1')]
    const progress = {
      b1: { completed: true, stars: 1, hintsUsed: 0 },
      b2: { completed: true, stars: 2, hintsUsed: 1 },
    }
    expect(isLevelUnlocked(levels[2], levels, progress)).toBe(true)
  })

  it('areAllBasicsComplete is false when there are no basics levels at all', () => {
    expect(areAllBasicsComplete([], {})).toBe(false)
  })

  it('areAllBasicsComplete ignores challenges levels when checking completion', () => {
    const levels = [basicsLevel('b1'), challengeLevel('c1')]
    const progress = { b1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areAllBasicsComplete(levels, progress)).toBe(true)
  })
})

describe('checkObjective: artifactExists', () => {
  it('is true when the named artifact is present', () => {
    const state: PipelineState = { stages: [], artifacts: { bundle: true } }
    expect(checkObjective({ type: 'artifactExists', artifact: 'bundle' }, state, [])).toBe(true)
  })

  it('is false when the artifact is absent', () => {
    const state: PipelineState = { stages: [], artifacts: {} }
    expect(checkObjective({ type: 'artifactExists', artifact: 'bundle' }, state, [])).toBe(false)
  })

  it('is false when state.artifacts itself is absent', () => {
    expect(checkObjective({ type: 'artifactExists', artifact: 'bundle' }, { stages: [] }, [])).toBe(false)
  })
})

describe('advanced-tier unlocking', () => {
  function levelOf(id: string, category: Level['category']): Level {
    return { id, title: id, description: '', category, initialState: { stages: [] }, objectives: [], hints: [] }
  }

  it('advanced levels are locked until every challenges level is complete', () => {
    const levels = [levelOf('b1', 'basics'), levelOf('c1', 'challenges'), levelOf('a1', 'advanced')]
    expect(isLevelUnlocked(levels[2], levels, {})).toBe(false)

    const progress = { c1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(levels[2], levels, progress)).toBe(true)
  })

  it('areAllChallengesComplete is false with no challenges levels at all', () => {
    expect(areAllChallengesComplete([], {})).toBe(false)
  })

  it('areAllChallengesComplete ignores basics/advanced levels', () => {
    const levels = [levelOf('b1', 'basics'), levelOf('c1', 'challenges'), levelOf('a1', 'advanced')]
    const progress = { c1: { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areAllChallengesComplete(levels, progress)).toBe(true)
  })
})
