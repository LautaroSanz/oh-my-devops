import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level } from './objectives'

const emptyState: DockerState = { images: {}, containers: {} }

describe('checkObjective', () => {
  it('containerRunning is true when the container exists and is running', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: [] } },
    }
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, state, [])).toBe(true)
  })

  it('containerRunning is false when the container is exited', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'exited', logs: [] } },
    }
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, state, [])).toBe(false)
  })

  it('containerRunning is false when the container does not exist', () => {
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, emptyState, [])).toBe(false)
  })

  it('containerNotExists is true when the container was removed', () => {
    expect(checkObjective({ type: 'containerNotExists', name: 'web' }, emptyState, [])).toBe(true)
  })

  it('containerNotExists is false when the container still exists', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: [] } },
    }
    expect(checkObjective({ type: 'containerNotExists', name: 'web' }, state, [])).toBe(false)
  })

  it('containerCount matches total containers when no status filter is given', () => {
    const state: DockerState = {
      images: {},
      containers: {
        a: { name: 'a', image: 'nginx:latest', status: 'running', logs: [] },
        b: { name: 'b', image: 'nginx:latest', status: 'exited', logs: [] },
      },
    }
    expect(checkObjective({ type: 'containerCount', count: 2 }, state, [])).toBe(true)
  })

  it('containerCount filters by status when given', () => {
    const state: DockerState = {
      images: {},
      containers: {
        a: { name: 'a', image: 'nginx:latest', status: 'running', logs: [] },
        b: { name: 'b', image: 'nginx:latest', status: 'exited', logs: [] },
      },
    }
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 1 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 2 }, state, [])).toBe(false)
  })

  it('imageExists checks by image name across any tag', () => {
    const state: DockerState = {
      images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc123' } },
      containers: {},
    }
    expect(checkObjective({ type: 'imageExists', name: 'nginx' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'imageExists', name: 'redis' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'logs', name: 'web', flags: {}, args: [] }]
    expect(checkObjective({ type: 'commandRan', verb: 'logs' }, emptyState, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'web' }, emptyState, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'cache' }, emptyState, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'ps' }, emptyState, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level',
      title: 'Test',
      description: '',
      initialState: emptyState,
      objectives: [
        { description: 'a', check: { type: 'containerNotExists', name: 'web' } },
        { description: 'b', check: { type: 'containerRunning', name: 'web' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, emptyState, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test',
      title: 'Registry Test',
      description: '',
      initialState: emptyState,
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
      initialState: emptyState,
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
