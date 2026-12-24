import { describe, it, expect, beforeEach } from 'vitest'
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
import { monitoringState } from './monitoring'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      metrics: { cpu_usage: 92 },
      labeledMetrics: [],
      alerts: {},
      slos: {},
      logs: [],
      tick: 0,
    },
    objectives: [{ description: 'succeed', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } }],
    hints: ['Probá mon alert create high_cpu cpu_usage 80'],
    ...overrides,
  }
}

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 },
    hasSeenOnboarding: false,
  })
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
        labeledMetrics: [],
        alerts: {},
        slos: {},
        logs: [{ service: 'checkout', message: 'ERROR retry exhausted' }],
        tick: 0,
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(monitoringState).metrics.checkout_latency_ms).toBe(1450)
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
    expect(get(gameState).completed).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('mon ack does_not_exist')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands and increments commandCount', () => {
    executeCommand('mon alert list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('alertList')
    expect(get(gameState).commandCount).toBe(1)
  })

  it('increments commandCount even for a failing command', () => {
    executeCommand('mon ack does_not_exist')

    expect(get(gameState).commandCount).toBe(1)
  })

  it('handles the clear builtin without touching monitoring state or commandCount', () => {
    const before = get(monitoringState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(monitoringState)).toEqual(before)
    expect(get(gameState).commandCount).toBe(0)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })

  it('increments alertsCreated in the player store on a successful "mon alert create"', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    expect(get(playerSave).stats.alertsCreated).toBe(1)
  })

  it('does not increment alertsCreated when "mon alert create" fails', () => {
    executeCommand('mon alert create high_cpu missing_metric 80')

    expect(get(playerSave).stats.alertsCreated).toBe(0)
  })

  it('increments alertsAcked on a successful "mon ack"', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')
    executeCommand('mon ack high_cpu')

    expect(get(playerSave).stats.alertsAcked).toBe(1)
  })

  it('increments metricsChecked on a successful "mon metrics"', () => {
    executeCommand('mon metrics cpu_usage')

    expect(get(playerSave).stats.metricsChecked).toBe(1)
  })

  it('does not increment metricsChecked when the metric does not exist', () => {
    executeCommand('mon metrics missing_metric')

    expect(get(playerSave).stats.metricsChecked).toBe(0)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel({ hints: ['hint one', 'hint two'] }))
  })

  it('returns hints in order and tracks hintsUsed/hintsRevealed', () => {
    expect(revealHint()).toBe('hint one')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(get(gameState).hintsRevealed).toBe(1)

    expect(revealHint()).toBe('hint two')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    revealHint()
    revealHint()
    expect(revealHint()).toBeNull()
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null when there is no current level', () => {
    setScreen('select')
    gameState.update((g) => ({ ...g, currentLevel: null }))
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    resetPlayerSave()
    startLevel(testLevel({ maxCommands: 1 }))
  })

  it('returns null when the level is not complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('returns the score/stars and persists progress once the level is complete', () => {
    executeCommand('mon alert create high_cpu cpu_usage 80')

    const result = completeLevel()

    expect(result).toEqual({ score: 300, stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('records hintsUsed when a hint was revealed before completing', () => {
    revealHint()
    executeCommand('mon alert create high_cpu cpu_usage 80')

    const result = completeLevel()

    // hintsUsed=1 forfeits the "no hints" bonus star, but running within maxCommands (1 <= 1)
    // still earns the "efficient" bonus star, per scoring.ts's independent-bonus formula
    // (see scoring.test.ts: "does not give 3 stars when hints were used, even within maxCommands").
    expect(result?.stars).toBe(2)
    expect(get(playerSave).levels['test-level'].hintsUsed).toBe(1)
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
