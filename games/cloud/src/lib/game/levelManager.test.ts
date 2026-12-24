import { describe, it, expect } from 'vitest'
import {
  checkObjective,
  checkAllObjectives,
  registerLevel,
  loadLevel,
  getAllLevels,
  areBasicsComplete,
  areChallengesComplete,
  isLevelUnlocked,
} from './levelManager'
import type { CloudState, ParsedCommand, InstanceState } from '../engine/cloud'
import type { Level, LevelCategory } from './objectives'

function instance(overrides: Partial<InstanceState> = {}): InstanceState {
  return { name: 'web', zone: 'us-east1', size: 'small', status: 'running', ...overrides }
}

function emptyState(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('checkObjective', () => {
  it('instanceStatus matches an instance in the expected status', () => {
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'stopped' }, state, [])).toBe(false)
  })

  it('instanceStatus is false when the instance does not exist', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'instanceStatus', name: 'web', status: 'running' }, state, [])).toBe(false)
  })

  it('iamGrantExists matches an existing principal/role pair', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'viewer' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'maria', role: 'editor' }, state, [])).toBe(false)
    expect(checkObjective({ type: 'iamGrantExists', principal: 'ana', role: 'viewer' }, state, [])).toBe(false)
  })

  it('autoscaleConfig matches only when both min and max equal the target', () => {
    const state = emptyState({ autoscale: { min: 2, max: 5 } })
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'autoscaleConfig', min: 1, max: 5 }, state, [])).toBe(false)
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 6 }, state, [])).toBe(false)
  })

  it('autoscaleConfig is false when autoscale has not been set', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'autoscaleConfig', min: 2, max: 5 }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'instance-stop', name: 'web' }]
    const state = emptyState()
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'web' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-stop', name: 'cache' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'instance-create' }, state, ranCommands)).toBe(false)
  })

  it('bucketStorageClass matches a bucket set to the expected storage class', () => {
    const state = emptyState({ buckets: { data: { name: 'data', region: 'us-east1', storageClass: 'archive' } } })
    expect(checkObjective({ type: 'bucketStorageClass', name: 'data', storageClass: 'archive' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'bucketStorageClass', name: 'data', storageClass: 'coldline' }, state, [])).toBe(false)
  })

  it('bucketStorageClass treats an absent storageClass as standard', () => {
    const state = emptyState({ buckets: { data: { name: 'data', region: 'us-east1' } } })
    expect(checkObjective({ type: 'bucketStorageClass', name: 'data', storageClass: 'standard' }, state, [])).toBe(true)
  })

  it('bucketStorageClass is false when the bucket does not exist', () => {
    const state = emptyState()
    expect(checkObjective({ type: 'bucketStorageClass', name: 'data', storageClass: 'archive' }, state, [])).toBe(false)
  })

  it('costUnderBudget matches when the estimated cost is at or below the budget', () => {
    const state = emptyState({ instances: { web: instance({ size: 'small', status: 'running' }) } })
    expect(checkObjective({ type: 'costUnderBudget', maxHourlyCost: 1 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'costUnderBudget', maxHourlyCost: 0.5 }, state, [])).toBe(false)
  })

  it('autoscaleCurrentInstances matches the computed recommendation', () => {
    const state = emptyState({ autoscale: { min: 2, max: 10, currentInstances: 6 } })
    expect(checkObjective({ type: 'autoscaleCurrentInstances', count: 6 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'autoscaleCurrentInstances', count: 5 }, state, [])).toBe(false)
  })

  it('autoscaleCurrentInstances is false when no recommendation has been computed yet', () => {
    const state = emptyState({ autoscale: { min: 2, max: 10 } })
    expect(checkObjective({ type: 'autoscaleCurrentInstances', count: 6 }, state, [])).toBe(false)
  })

  it('iamAccessCheck matches the evaluated access decision', () => {
    const state = emptyState({ iamGrants: [{ principal: 'maria', role: 'viewer' }] })
    expect(checkObjective({ type: 'iamAccessCheck', principal: 'maria', action: 'read', expected: true }, state, [])).toBe(true)
    expect(checkObjective({ type: 'iamAccessCheck', principal: 'maria', action: 'write', expected: true }, state, [])).toBe(false)
    expect(checkObjective({ type: 'iamAccessCheck', principal: 'maria', action: 'write', expected: false }, state, [])).toBe(true)
  })

  it('resourceTagged matches a tagged instance', () => {
    const state = emptyState({ instances: { web: instance({ tags: { team: 'payments' } }) } })
    expect(checkObjective({ type: 'resourceTagged', kind: 'instance', name: 'web', key: 'team', value: 'payments' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'resourceTagged', kind: 'instance', name: 'web', key: 'team', value: 'billing' }, state, [])).toBe(false)
  })

  it('resourceTagged matches a tagged bucket', () => {
    const state = emptyState({ buckets: { data: { name: 'data', region: 'us-east1', tags: { team: 'payments' } } } })
    expect(checkObjective({ type: 'resourceTagged', kind: 'bucket', name: 'data', key: 'team', value: 'payments' }, state, [])).toBe(true)
  })

  it('resourceTagged is false when the resource does not exist or has no matching tag', () => {
    const state = emptyState({ instances: { web: instance() } })
    expect(checkObjective({ type: 'resourceTagged', kind: 'instance', name: 'web', key: 'team', value: 'payments' }, state, [])).toBe(false)
    expect(checkObjective({ type: 'resourceTagged', kind: 'instance', name: 'missing', key: 'team', value: 'payments' }, state, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: emptyState(),
      objectives: [
        { description: 'a', check: { type: 'instanceStatus', name: 'web', status: 'running' } },
        { description: 'b', check: { type: 'instanceStatus', name: 'web', status: 'stopped' } },
      ],
      hints: [],
    }
    const state = emptyState({ instances: { web: instance({ status: 'running' }) } })
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', category: 'basics', initialState: emptyState(), objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', category: 'basics', initialState: emptyState(), objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})

describe('areBasicsComplete', () => {
  function level(id: string, category: 'basics' | 'challenges'): Level {
    return { id, title: id, description: '', category, initialState: emptyState(), objectives: [], hints: [] }
  }

  it('is false when there are no basics levels at all', () => {
    expect(areBasicsComplete({}, [level('challenges-01', 'challenges')])).toBe(false)
  })

  it('is false when some basics levels are not completed', () => {
    const levels = [level('basics-01', 'basics'), level('basics-02', 'basics')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areBasicsComplete(progress, levels)).toBe(false)
  })

  it('is true once every basics level is completed', () => {
    const levels = [level('basics-01', 'basics'), level('basics-02', 'basics')]
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(areBasicsComplete(progress, levels)).toBe(true)
  })

  it('ignores challenges levels when checking completion', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areBasicsComplete(progress, levels)).toBe(true)
  })
})

describe('areChallengesComplete', () => {
  function level(id: string, category: 'basics' | 'challenges'): Level {
    return { id, title: id, description: '', category, initialState: emptyState(), objectives: [], hints: [] }
  }

  it('is false when there are no challenges levels at all', () => {
    expect(areChallengesComplete({}, [level('basics-01', 'basics')])).toBe(false)
  })

  it('is false when some challenges levels are not completed', () => {
    const levels = [level('challenges-01', 'challenges'), level('challenges-02', 'challenges')]
    const progress = { 'challenges-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areChallengesComplete(progress, levels)).toBe(false)
  })

  it('is true once every challenges level is completed', () => {
    const levels = [level('challenges-01', 'challenges'), level('challenges-02', 'challenges')]
    const progress = {
      'challenges-01': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-02': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(areChallengesComplete(progress, levels)).toBe(true)
  })

  it('ignores basics levels when checking completion', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    const progress = { 'challenges-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areChallengesComplete(progress, levels)).toBe(true)
  })
})

describe('isLevelUnlocked', () => {
  function level(id: string, category: LevelCategory): Level {
    return { id, title: id, description: '', category, initialState: emptyState(), objectives: [], hints: [] }
  }

  it('always unlocks basics levels', () => {
    const levels = [level('basics-01', 'basics')]
    expect(isLevelUnlocked(level('basics-01', 'basics'), levels, {})).toBe(true)
  })

  it('locks challenges levels until all basics are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    expect(isLevelUnlocked(level('challenges-01', 'challenges'), levels, {})).toBe(false)
  })

  it('unlocks challenges levels once all basics are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(level('challenges-01', 'challenges'), levels, progress)).toBe(true)
  })

  it('locks expert levels until all challenges are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges'), level('expert-01', 'expert')]
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelUnlocked(level('expert-01', 'expert'), levels, progress)).toBe(false)
  })

  it('unlocks expert levels once all challenges are completed', () => {
    const levels = [level('basics-01', 'basics'), level('challenges-01', 'challenges'), level('expert-01', 'expert')]
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-01': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(level('expert-01', 'expert'), levels, progress)).toBe(true)
  })
})
