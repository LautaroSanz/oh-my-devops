import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { pipelineState } from './pipeline'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      stages: [{ name: 'build', status: 'pending', logs: ['ok'], requiresApproval: false, willFailOnce: false }],
    },
    objectives: [{ description: 'succeed', check: { type: 'pipelineSucceeded' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets pipeline state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('pipeline trigger')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        stages: [{ name: 'deploy', status: 'pending', logs: [], requiresApproval: false, willFailOnce: false }],
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(pipelineState).stages[0].name).toBe('deploy')
    expect(get(pipelineState).stages[0].status).toBe('pending')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('pipeline trigger')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('pipeline logs nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('pipeline status')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('status')
  })

  it('handles the clear builtin without touching pipeline state', () => {
    const before = get(pipelineState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(pipelineState)).toEqual(before)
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
