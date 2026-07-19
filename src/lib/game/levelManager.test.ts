import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { LinuxState, ParsedCommand } from '../engine/filesystem'
import type { Level } from './objectives'

function baseState(overrides: Partial<LinuxState> = {}): LinuxState {
  return {
    filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
    cwd: '/',
    processes: {},
    env: {},
    ...overrides,
  }
}

describe('checkObjective', () => {
  it('cwdEquals matches the current working directory', () => {
    const state = baseState({ cwd: '/home/user/docs' })
    expect(checkObjective({ type: 'cwdEquals', path: '/home/user/docs' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'cwdEquals', path: '/home/user' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'ls' }]
    expect(checkObjective({ type: 'commandRan', verb: 'ls' }, baseState(), ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'cd' }, baseState(), ranCommands)).toBe(false)
  })

  it('processStatus matches the status of the given pid', () => {
    const state = baseState({ processes: { '4821': { name: 'runaway-worker', status: 'killed' } } })
    expect(checkObjective({ type: 'processStatus', pid: 4821, status: 'killed' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'processStatus', pid: 4821, status: 'running' }, state, [])).toBe(false)
  })

  it('processStatus is false when the pid does not exist', () => {
    expect(checkObjective({ type: 'processStatus', pid: 9999, status: 'killed' }, baseState(), [])).toBe(false)
  })

  it('envVar matches the name/value pair in the env map', () => {
    const state = baseState({ env: { API_TOKEN: 'prod-9f1a' } })
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'prod-9f1a' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'wrong' }, state, [])).toBe(false)
  })

  it('envVar is false when the variable is not set', () => {
    expect(checkObjective({ type: 'envVar', name: 'API_TOKEN', value: 'prod-9f1a' }, baseState(), [])).toBe(false)
  })

  it('fileContentEquals matches the content of a file at the given path', () => {
    const state = baseState({
      filesystem: {
        '/': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/out.txt': { type: 'file', permissions: 'rw-r--r--', content: 'hola' },
      },
    })
    expect(checkObjective({ type: 'fileContentEquals', path: '/out.txt', content: 'hola' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'fileContentEquals', path: '/out.txt', content: 'chau' }, state, [])).toBe(false)
  })

  it('fileContentEquals is false when the path does not exist', () => {
    expect(checkObjective({ type: 'fileContentEquals', path: '/nope.txt', content: 'x' }, baseState(), [])).toBe(false)
  })

  it('symlinkTarget matches a symlink entry pointing at the expected target', () => {
    const state = baseState({
      filesystem: {
        '/': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/real' },
      },
    })
    expect(checkObjective({ type: 'symlinkTarget', path: '/atajo', target: '/real' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'symlinkTarget', path: '/atajo', target: '/otro' }, state, [])).toBe(false)
  })

  it('symlinkTarget is false when the path is not a symlink', () => {
    expect(checkObjective({ type: 'symlinkTarget', path: '/', target: '/real' }, baseState(), [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: baseState(),
      objectives: [
        { description: 'a', check: { type: 'cwdEquals', path: '/' } },
        { description: 'b', check: { type: 'cwdEquals', path: '/nope' } },
      ],
      hints: [],
    }
    expect(checkAllObjectives(level, baseState(), [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test', title: 'RT', description: '', category: 'basics',
      initialState: baseState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = {
      id: 'registry-test-2', title: 'RT2', description: '', category: 'basics',
      initialState: baseState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })

  it('preserves the category field through registration', () => {
    const level: Level = {
      id: 'registry-test-3', title: 'RT3', description: '', category: 'challenges',
      initialState: baseState(), objectives: [], hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test-3')?.category).toBe('challenges')
  })
})
