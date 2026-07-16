import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { iacState } from './iac'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      resources: {
        'instance.web': {
          type: 'instance', name: 'web', attributes: {}, status: 'planned', desiredAttributes: { size: 'small' },
        },
      },
    },
    objectives: [{ description: 'succeed', check: { type: 'allSynced' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets iac state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('iac apply')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        resources: {
          'storage.logs': {
            type: 'storage', name: 'logs', attributes: {}, status: 'planned', desiredAttributes: { region: 'us-east' },
          },
        },
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(iacState).resources['storage.logs'].status).toBe('planned')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('iac apply')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('iac show instance.nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('iac plan')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('plan')
  })

  it('handles the clear builtin without touching iac state', () => {
    const before = get(iacState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(iacState)).toEqual(before)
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
