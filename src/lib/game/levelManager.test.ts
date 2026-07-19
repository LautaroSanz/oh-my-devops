import { describe, it, expect, vi } from 'vitest'
import {
  checkObjective,
  checkAllObjectives,
  registerLevel,
  loadLevel,
  getAllLevels,
  validateLevel,
} from './levelManager'
import { applyCommand, createDockerState } from '../engine/simulator'
import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck } from './objectives'

const emptyState: DockerState = { images: {}, containers: {}, volumes: {}, networks: {}, time: 0 }

describe('checkObjective', () => {
  it('containerRunning is true when the container exists and is running', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: [], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 } },
      volumes: {},
      networks: {},
      time: 0,
    }
    expect(checkObjective({ type: 'containerRunning', name: 'web' }, state, [])).toBe(true)
  })

  it('containerRunning is false when the container is exited', () => {
    const state: DockerState = {
      images: {},
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'exited', logs: [], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 } },
      volumes: {},
      networks: {},
      time: 0,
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
      containers: { web: { name: 'web', image: 'nginx:latest', status: 'running', logs: [], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 } },
      volumes: {},
      networks: {},
      time: 0,
    }
    expect(checkObjective({ type: 'containerNotExists', name: 'web' }, state, [])).toBe(false)
  })

  it('containerCount matches total containers when no status filter is given', () => {
    const state: DockerState = {
      images: {},
      containers: {
        a: { name: 'a', image: 'nginx:latest', status: 'running', logs: [], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 },
        b: { name: 'b', image: 'nginx:latest', status: 'exited', logs: [], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 },
      },
      volumes: {},
      networks: {},
      time: 0,
    }
    expect(checkObjective({ type: 'containerCount', count: 2 }, state, [])).toBe(true)
  })

  it('containerCount filters by status when given', () => {
    const state: DockerState = {
      images: {},
      containers: {
        a: { name: 'a', image: 'nginx:latest', status: 'running', logs: [], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 },
        b: { name: 'b', image: 'nginx:latest', status: 'exited', logs: [], networks: [], env: {}, ports: [], mounts: [], createdAt: 0 },
      },
      volumes: {},
      networks: {},
      time: 0,
    }
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 1 }, state, [])).toBe(true)
    expect(checkObjective({ type: 'containerCount', status: 'running', count: 2 }, state, [])).toBe(false)
  })

  it('imageExists checks by image name across any tag', () => {
    const state: DockerState = {
      images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc123' } },
      containers: {},
      volumes: {},
      networks: {},
      time: 0,
    }
    expect(checkObjective({ type: 'imageExists', name: 'nginx' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'imageExists', name: 'redis' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [
      { verb: 'logs', name: 'web', flags: {}, repeatedFlags: {}, args: [] },
    ]
    expect(checkObjective({ type: 'commandRan', verb: 'logs' }, emptyState, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'web' }, emptyState, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'cache' }, emptyState, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'ps' }, emptyState, ranCommands)).toBe(false)
  })

  it('volumeExists is true when the volume exists', () => {
    const state: DockerState = {
      images: {},
      containers: {},
      volumes: { 'db-data': { name: 'db-data' } },
      networks: {},
      time: 0,
    }
    expect(checkObjective({ type: 'volumeExists', name: 'db-data' }, state, [])).toBe(true)
  })

  it('volumeExists is false when the volume does not exist', () => {
    expect(checkObjective({ type: 'volumeExists', name: 'db-data' }, emptyState, [])).toBe(false)
  })

  it('checks containersConnected objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    state = applyCommand(state, { verb: 'run', name: 'a', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'run', name: 'b', image: 'nginx', flags: {}, repeatedFlags: {}, args: ['nginx'] }).state
    state = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'a'] }).state
    state = applyCommand(state, { verb: 'networkConnect', flags: {}, repeatedFlags: {}, args: ['appnet', 'b'] }).state

    const check: ObjectiveCheck = { type: 'containersConnected', network: 'appnet', containerA: 'a', containerB: 'b' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks containerHasEnv objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { env: ['MODE=prod'] }, args: ['nginx'],
    }).state

    const check: ObjectiveCheck = { type: 'containerHasEnv', name: 'web', key: 'MODE', value: 'prod' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks containerHasMount objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } }, volumes: { data: { name: 'data' } } }
    state = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { volume: ['data:/var/data'] }, args: ['nginx'],
    }).state

    const check: ObjectiveCheck = { type: 'containerHasMount', name: 'web', volume: 'data', path: '/var/data' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks containerHasPort objective', () => {
    let state = createDockerState()
    state = { ...state, images: { 'nginx:latest': { name: 'nginx', tag: 'latest', id: 'abc' } } }
    state = applyCommand(state, {
      verb: 'run', name: 'web', image: 'nginx', flags: {}, repeatedFlags: { publish: ['8080:80'] }, args: ['nginx'],
    }).state

    const check: ObjectiveCheck = { type: 'containerHasPort', name: 'web', host: 8080, container: 80 }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks imageNotExists objective', () => {
    const state = createDockerState()
    const check: ObjectiveCheck = { type: 'imageNotExists', name: 'nginx' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('checks networkExists objective', () => {
    let state = createDockerState()
    state = applyCommand(state, { verb: 'networkCreate', name: 'appnet', flags: {}, repeatedFlags: {}, args: [] }).state
    const check: ObjectiveCheck = { type: 'networkExists', name: 'appnet' }
    expect(checkObjective(check, state, [])).toBe(true)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level',
      title: 'Test',
      description: '',
      category: 'basics',
      difficulty: 1,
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
      category: 'basics',
      difficulty: 1,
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
      category: 'basics',
      difficulty: 1,
      initialState: emptyState,
      objectives: [],
      hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})

describe('validateLevel', () => {
  const validLevel = {
    id: 'valid-01',
    title: 'Valid',
    description: 'desc',
    category: 'basics',
    difficulty: 1,
    initialState: { images: {}, containers: {}, volumes: {}, networks: {} },
    objectives: [{ description: 'x', check: { type: 'containerRunning', name: 'web' } }],
    hints: [],
  }

  it('returns the level unchanged when valid', () => {
    expect(validateLevel(validLevel)).toEqual(validLevel)
  })

  it('throws when "id" is missing', () => {
    const { id: _id, ...rest } = validLevel
    expect(() => validateLevel(rest)).toThrow(/id/)
  })

  it('throws when "category" is not a known value', () => {
    expect(() => validateLevel({ ...validLevel, category: 'bogus' })).toThrow(/category/)
  })

  it('throws when "difficulty" is out of range', () => {
    expect(() => validateLevel({ ...validLevel, difficulty: 7 })).toThrow(/difficulty/)
  })

  it('throws when "initialState.volumes" is missing', () => {
    const bad = { ...validLevel, initialState: { images: {}, containers: {} } }
    expect(() => validateLevel(bad)).toThrow(/volumes/)
  })

  it('throws when objectives is empty', () => {
    expect(() => validateLevel({ ...validLevel, objectives: [] })).toThrow(/objectives/)
  })

  it('throws when an objective check has an unknown type', () => {
    const bad = { ...validLevel, objectives: [{ description: 'x', check: { type: 'bogus' } }] }
    expect(() => validateLevel(bad)).toThrow(/check\.type/)
  })

  it('throws when the input is not an object at all', () => {
    expect(() => validateLevel('not a level')).toThrow()
    expect(() => validateLevel(null)).toThrow()
  })

  it('logs the level id via console.error before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => validateLevel({ ...validLevel, category: 'bogus' })).toThrow()
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('valid-01'))
    spy.mockRestore()
  })
})
