import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { CloudState, ParsedCommand, InstanceState } from '../engine/cloud'
import type { Level } from './objectives'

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
