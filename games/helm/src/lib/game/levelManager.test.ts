import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { HelmState, ParsedCommand, ReleaseState } from '../engine/releases'
import type { Level } from './objectives'

function release(overrides: Partial<ReleaseState> = {}): ReleaseState {
  return {
    name: 'web',
    status: 'deployed',
    revisions: [{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('releaseStatus matches a release in the expected status', () => {
    const state: HelmState = { releases: { web: release({ status: 'deployed' }) }, availableCharts: {} }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'uninstalled' }, state, [])).toBe(false)
  })

  it('releaseStatus is false when the release does not exist', () => {
    const state: HelmState = { releases: {}, availableCharts: {} }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(false)
  })

  it('releaseRevision matches the current revision number of a deployed release', () => {
    const state: HelmState = {
      releases: {
        web: release({
          revisions: [
            { number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0' }, status: 'superseded' },
            { number: 2, chart: 'nginx-1.2.0', values: { version: '1.2.0' }, status: 'deployed' },
          ],
        }),
      },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 2 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, state, [])).toBe(false)
  })

  it('releaseRevision is false when the release is uninstalled or missing', () => {
    const uninstalled: HelmState = { releases: { web: release({ status: 'uninstalled' }) }, availableCharts: {} }
    const missing: HelmState = { releases: {}, availableCharts: {} }
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, uninstalled, [])).toBe(false)
    expect(checkObjective({ type: 'releaseRevision', name: 'web', revision: 1 }, missing, [])).toBe(false)
  })

  it('releaseStatus is namespace-scoped when a namespace is given', () => {
    const state: HelmState = {
      releases: { 'staging/web': release({ namespace: 'staging' }) },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed', namespace: 'staging' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseStatus', name: 'web', status: 'deployed' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'uninstall', name: 'web' }]
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall', name: 'web' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'uninstall', name: 'cache' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'install' }, { releases: {}, availableCharts: {} }, ranCommands)).toBe(false)
  })

  it('releaseValue matches the current revision values', () => {
    const state: HelmState = {
      releases: {
        web: release({
          revisions: [{ number: 1, chart: 'nginx-1.0.0', values: { version: '1.0.0', replicas: '3' }, status: 'deployed' }],
        }),
      },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'releaseValue', name: 'web', key: 'replicas', value: '3' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'releaseValue', name: 'web', key: 'replicas', value: '5' }, state, [])).toBe(false)
  })

  it('hookRan matches when the current revision recorded the hook', () => {
    const state: HelmState = {
      releases: {
        web: release({
          revisions: [
            { number: 1, chart: 'redis-1.0.0', values: { version: '1.0.0' }, status: 'deployed', hooksRun: ['pre-install'] },
          ],
        }),
      },
      availableCharts: {},
    }
    expect(checkObjective({ type: 'hookRan', name: 'web', hook: 'pre-install' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'hookRan', name: 'web', hook: 'post-upgrade' }, state, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: { releases: {}, availableCharts: {} },
      objectives: [
        { description: 'a', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } },
        { description: 'b', check: { type: 'releaseStatus', name: 'web', status: 'uninstalled' } },
      ],
      hints: [],
    }
    const state: HelmState = { releases: { web: release({ status: 'deployed' }) }, availableCharts: {} }
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', category: 'basics', initialState: { releases: {}, availableCharts: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', category: 'basics', initialState: { releases: {}, availableCharts: {} }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
