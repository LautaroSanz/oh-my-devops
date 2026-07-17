import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { helmState } from './helm'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      releases: {},
      availableCharts: { nginx: ['1.0.0'] },
    },
    objectives: [{ description: 'succeed', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets helm state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('helm install web nginx')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        releases: {
          cache: {
            name: 'cache',
            status: 'deployed',
            revisions: [{ number: 1, chart: 'redis-1.0.0', values: { version: '1.0.0' }, status: 'deployed' }],
          },
        },
        availableCharts: { redis: ['1.0.0'] },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(helmState).releases['cache'].status).toBe('deployed')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('helm install web nginx')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('helm uninstall nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('helm list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('list')
  })

  it('handles the clear builtin without touching helm state', () => {
    const before = get(helmState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(helmState)).toEqual(before)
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
