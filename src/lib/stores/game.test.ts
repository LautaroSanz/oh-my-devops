import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { monitoringState } from './monitoring'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      metrics: { cpu_usage: 92 },
      alerts: {},
      logs: [],
    },
    objectives: [{ description: 'succeed', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets monitoring state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('mon alert create high_cpu cpu_usage 80')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        metrics: { checkout_latency_ms: 1450 },
        alerts: {},
        logs: [{ service: 'checkout', message: 'ERROR retry exhausted' }],
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(monitoringState).metrics.checkout_latency_ms).toBe(1450)
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('mon ack does_not_exist')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('mon alert list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('alertList')
  })

  it('handles the clear builtin without touching monitoring state', () => {
    const before = get(monitoringState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(monitoringState)).toEqual(before)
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
