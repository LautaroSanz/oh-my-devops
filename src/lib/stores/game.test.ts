import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { linuxState } from './linux'
import type { Level } from '../game/objectives'

function testLevel(): Level {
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
  }
}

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
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })
})
