import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { cloudState } from './cloud'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      instances: {},
      buckets: {},
      iamGrants: [],
      autoscale: null,
    },
    objectives: [{ description: 'succeed', check: { type: 'instanceStatus', name: 'web', status: 'running' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets cloud state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('cloud instance create web us-east1')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        instances: {
          cache: { name: 'cache', zone: 'us-west1', size: 'small', status: 'running' },
        },
        buckets: {},
        iamGrants: [],
        autoscale: null,
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(cloudState).instances['cache'].status).toBe('running')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cloud instance create web us-east1')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('cloud instance stop nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('cloud instance list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('instance-list')
  })

  it('handles the clear builtin without touching cloud state', () => {
    const before = get(cloudState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(cloudState)).toEqual(before)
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
