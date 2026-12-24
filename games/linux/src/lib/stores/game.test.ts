import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { get } from 'svelte/store'
import {
  gameState,
  isLevelComplete,
  startLevel,
  executeCommand,
  setScreen,
  revealHint,
  completeLevel,
} from './game'
import { linuxState } from './linux'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
    key: () => null,
    get length() {
      return store.size
    },
  } as Storage
}

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      filesystem: {
        '/': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/home': { type: 'dir', permissions: 'rwxr-xr-x' },
      },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [{ description: 'succeed', check: { type: 'cwdEquals', path: '/home' } }],
    hints: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage())
  playerSave.set({
    levels: {},
    totalScore: 0,
    stats: { filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0 },
    hasSeenOnboarding: false,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('startLevel', () => {
  it('resets linux state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cd home')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        filesystem: {
          '/': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/etc': { type: 'dir', permissions: 'rwxr-xr-x' },
        },
        cwd: '/etc',
        processes: {},
        env: {},
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(linuxState).cwd).toBe('/etc')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cd home')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('cd nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('ls')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('ls')
  })

  it('handles the clear builtin without touching linux state', () => {
    const before = get(linuxState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(linuxState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })

  it('increments commandCount for every recognized command, success or error', () => {
    executeCommand('ls')
    executeCommand('cd nope')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('does not increment commandCount for unrecognized input or clear', () => {
    executeCommand('not a real command')
    executeCommand('clear')

    expect(get(gameState).commandCount).toBe(0)
  })

  it('increments stats.filesRead in the player store on a successful cat', () => {
    startLevel(
      testLevel({
        initialState: {
          filesystem: {
            '/': { type: 'dir', permissions: 'rwxr-xr-x' },
            '/secreto.txt': { type: 'file', permissions: 'rw-r--r--', content: 'x' },
          },
          cwd: '/',
          processes: {},
          env: {},
        },
      }),
    )
    executeCommand('cat secreto.txt')

    expect(get(playerSave).stats.filesRead).toBe(1)
  })

  it('does not increment stats on a failed command', () => {
    executeCommand('cat nope.txt')
    expect(get(playerSave).stats.filesRead).toBe(0)
  })

  it('increments stats.permissionsChanged on a successful chmod', () => {
    startLevel(
      testLevel({
        initialState: {
          filesystem: {
            '/': { type: 'dir', permissions: 'rwxr-xr-x' },
            '/f.txt': { type: 'file', permissions: '---r--r--' },
          },
          cwd: '/',
          processes: {},
          env: {},
        },
      }),
    )
    executeCommand('chmod 644 f.txt')

    expect(get(playerSave).stats.permissionsChanged).toBe(1)
  })

  it('increments stats.processesKilled on a successful kill', () => {
    startLevel(
      testLevel({
        initialState: {
          filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
          cwd: '/',
          processes: { '99': { name: 'worker', status: 'running' } },
          env: {},
        },
      }),
    )
    executeCommand('kill 99')

    expect(get(playerSave).stats.processesKilled).toBe(1)
  })

  it('increments stats.envVarsSet on a successful export', () => {
    executeCommand('export FOO=bar')
    expect(get(playerSave).stats.envVarsSet).toBe(1)
  })

  it('supports a pipe: filters ls output through grep', () => {
    startLevel(testLevel({
      initialState: {
        filesystem: {
          '/': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/payments-old': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/payments-live': { type: 'dir', permissions: 'rwxr-xr-x' },
        },
        cwd: '/', processes: {}, env: {},
      },
    }))
    const result = executeCommand('ls | grep live')

    expect(result?.output).toContain('payments-live')
    expect(get(gameState).ranCommands.map((c) => c.verb)).toEqual(['ls', 'grep'])
  })

  it('supports redirection: echo writes a new file', () => {
    executeCommand('echo hola > out.txt')
    expect(get(linuxState).filesystem['/out.txt']?.content).toBe('hola')
  })

  it('does not add any stage to ranCommands when the pipeline errors', () => {
    executeCommand('cat nope.txt | grep x')
    expect(get(gameState).ranCommands).toEqual([])
  })
})

describe('revealHint', () => {
  it('returns hints one at a time and increments hintsUsed', () => {
    startLevel(testLevel({ hints: ['first', 'second'] }))

    expect(revealHint()).toBe('first')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(revealHint()).toBe('second')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    startLevel(testLevel({ hints: ['only'] }))
    revealHint()
    expect(revealHint()).toBeNull()
  })

  it('returns null when there is no current level', () => {
    setScreen('select')
    gameState.update((g) => ({ ...g, currentLevel: null }))
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  it('returns null when the level is not complete', () => {
    startLevel(testLevel())
    expect(completeLevel()).toBeNull()
  })

  it('returns a score and stars once the level is solved', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('cd home')

    const result = completeLevel()
    expect(result).not.toBeNull()
    expect(result?.stars).toBe(3)
  })

  it('persists the result into the player store', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('cd home')
    completeLevel()

    expect(get(playerSave).levels['test-level'].completed).toBe(true)
    expect(get(playerSave).levels['test-level'].stars).toBe(3)
  })

  it('only persists once even if called again after more commands', () => {
    startLevel(testLevel({ maxCommands: 5 }))
    executeCommand('cd home')
    completeLevel()
    executeCommand('ls')

    expect(completeLevel()).toBeNull()
  })
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })
})
