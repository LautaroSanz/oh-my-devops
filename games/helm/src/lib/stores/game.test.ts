import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, revealHint, completeLevel, setScreen } from './game'
import { helmState } from './helm'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

const STORAGE_KEY = 'oh-my-helm-save'

function testLevel(overrides: Partial<Level> = {}): Level {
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
    hints: ['helm install web nginx'],
    maxCommands: 1,
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.removeItem(STORAGE_KEY)
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { installsRun: 0, upgradesRun: 0, rollbacksRun: 0, uninstallsRun: 0 },
    hasSeenOnboarding: false,
  })
})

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
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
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

  it('increments commandCount on every attempt, successful or not', () => {
    executeCommand('helm uninstall nope')
    executeCommand('helm list')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('records the verb stat in the player store on a successful command', () => {
    executeCommand('helm install web nginx')

    expect(get(playerSave).stats.installsRun).toBe(1)
  })

  it('does not record a verb stat when the command errors', () => {
    executeCommand('helm upgrade web nginx')

    expect(get(playerSave).stats.upgradesRun).toBe(0)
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

describe('revealHint', () => {
  beforeEach(() => {
    startLevel(testLevel({ hints: ['pista 1', 'pista 2'] }))
  })

  it('reveals hints in order and tracks hintsUsed', () => {
    expect(revealHint()).toBe('pista 1')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(revealHint()).toBe('pista 2')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    revealHint()
    revealHint()
    expect(revealHint()).toBeNull()
  })

  it('returns null when there is no current level', () => {
    gameState.update((g) => ({ ...g, currentLevel: null }))
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    startLevel(testLevel({ maxCommands: 1 }))
  })

  it('returns null when the level is not yet complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('awards 3 stars with no hints and commands within maxCommands, and persists progress', () => {
    executeCommand('helm install web nginx')

    const result = completeLevel()

    expect(result).toEqual({ stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('awards fewer stars when a hint was used first', () => {
    revealHint()
    executeCommand('helm install web nginx')

    const result = completeLevel()

    expect(result).toEqual({ stars: 1 })
  })

  it('persists the result to localStorage', () => {
    executeCommand('helm install web nginx')
    completeLevel()

    const saved = localStorage.getItem(STORAGE_KEY)
    expect(saved).not.toBeNull()
    expect(JSON.parse(saved as string).levels['test-level'].stars).toBe(3)
  })
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })

  it('accepts the onboarding screen', () => {
    setScreen('onboarding')
    expect(get(gameState).screen).toBe('onboarding')
  })
})
