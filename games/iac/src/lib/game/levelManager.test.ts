import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { IacState, ParsedCommand, ResourceState } from '../engine/resources'
import type { Level } from './objectives'

function resource(overrides: Partial<ResourceState>): ResourceState {
  return {
    type: 'instance', name: 'web', attributes: {}, status: 'planned', desiredAttributes: {},
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('resourceStatus matches a resource in the expected status', () => {
    const state: IacState = { resources: { 'instance.web': resource({ status: 'applied' }) } }
    expect(checkObjective({ type: 'resourceStatus', name: 'instance.web', status: 'applied' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'resourceStatus', name: 'instance.web', status: 'drifted' }, state, [])).toBe(false)
  })

  it('resourceStatus is false when the resource does not exist', () => {
    expect(checkObjective({ type: 'resourceStatus', name: 'instance.web', status: 'applied' }, { resources: {} }, [])).toBe(false)
  })

  it('allSynced is true when every managed resource is applied', () => {
    const state: IacState = {
      resources: {
        'instance.web': resource({ status: 'applied' }),
        'database.legacy': resource({ name: 'legacy', type: 'database', status: 'unmanaged' }),
      },
    }
    expect(checkObjective({ type: 'allSynced' }, state, [])).toBe(true)
  })

  it('allSynced is false when a resource is planned or drifted', () => {
    const planned: IacState = { resources: { 'instance.web': resource({ status: 'planned' }) } }
    const drifted: IacState = { resources: { 'instance.web': resource({ status: 'drifted' }) } }
    expect(checkObjective({ type: 'allSynced' }, planned, [])).toBe(false)
    expect(checkObjective({ type: 'allSynced' }, drifted, [])).toBe(false)
  })

  it('allSynced is false for an empty state', () => {
    expect(checkObjective({ type: 'allSynced' }, { resources: {} }, [])).toBe(false)
  })

  it('resourceNotExists is true once the resource is gone', () => {
    expect(checkObjective({ type: 'resourceNotExists', name: 'instance.web' }, { resources: {} }, [])).toBe(true)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'import', name: 'database.legacy', flags: {}, args: [] }]
    expect(checkObjective({ type: 'commandRan', verb: 'import' }, { resources: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'import', name: 'database.legacy' }, { resources: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'import', name: 'instance.web' }, { resources: {} }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'destroy' }, { resources: {} }, ranCommands)).toBe(false)
  })

  it("variableEquals matches a variable's current value", () => {
    const state: IacState = { resources: {}, variables: { size: { value: 'large' } } }
    expect(checkObjective({ type: 'variableEquals', name: 'size', value: 'large' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'variableEquals', name: 'size', value: 'small' }, state, [])).toBe(false)
  })

  it('variableEquals is false when the variable is undeclared', () => {
    expect(checkObjective({ type: 'variableEquals', name: 'size', value: 'large' }, { resources: {} }, [])).toBe(false)
  })

  it('moduleSynced is true when every resource in the module is applied', () => {
    const state: IacState = {
      resources: {
        'instance.web': resource({ status: 'applied', module: 'frontend' }),
        'database.main': resource({ name: 'main', type: 'database', status: 'planned', module: 'backend' }),
      },
    }
    expect(checkObjective({ type: 'moduleSynced', module: 'frontend' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'moduleSynced', module: 'backend' }, state, [])).toBe(false)
  })

  it('moduleSynced is false for a module with no resources', () => {
    expect(checkObjective({ type: 'moduleSynced', module: 'nope' }, { resources: {} }, [])).toBe(false)
  })

  it('workspaceIs matches the active workspace, defaulting to "default"', () => {
    expect(checkObjective({ type: 'workspaceIs', name: 'default' }, { resources: {} }, [])).toBe(true)
    expect(checkObjective({ type: 'workspaceIs', name: 'prod' }, { resources: {}, currentWorkspace: 'prod' }, [])).toBe(true)
    expect(checkObjective({ type: 'workspaceIs', name: 'prod' }, { resources: {} }, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '',
      initialState: { resources: {} },
      objectives: [
        { description: 'a', check: { type: 'allSynced' } },
        { description: 'b', check: { type: 'resourceNotExists', name: 'instance.web' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, { resources: {} }, [])).toEqual([false, true])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: { resources: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: { resources: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
