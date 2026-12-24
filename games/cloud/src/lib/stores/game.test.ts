import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  gameState,
  isLevelComplete,
  startLevel,
  executeCommand,
  revealHint,
  completeLevel,
  setScreen,
} from './game'
import { cloudState } from './cloud'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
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
    hints: ['Probá cloud instance create web us-east1'],
    maxCommands: 1,
    ...overrides,
  }
}

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 },
    hasSeenOnboarding: false,
  })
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
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsUsed).toBe(0)
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(cloudState).instances['cache'].status).toBe('running')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('cloud instance create web us-east1')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands, but still counts it', () => {
    executeCommand('cloud instance stop nope')

    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).commandCount).toBe(1)
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('cloud instance list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('instance-list')
  })

  it('handles the clear builtin without touching cloud state or commandCount', () => {
    const before = get(cloudState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(cloudState)).toEqual(before)
    expect(get(gameState).commandCount).toBe(0)
  })

  it('returns null for unparseable input, without incrementing commandCount', () => {
    expect(executeCommand('not a real command')).toBeNull()
    expect(get(gameState).commandCount).toBe(0)
  })

  it('records instancesCreated when instance create succeeds', () => {
    executeCommand('cloud instance create web us-east1')
    expect(get(playerSave).stats.instancesCreated).toBe(1)
  })

  it('does not record a stat when the command errors', () => {
    executeCommand('cloud instance stop nope')
    expect(get(playerSave).stats.instancesStopped).toBe(0)
  })

  it('records instancesStopped, iamGrantsIssued, and autoscaleConfigured for their respective verbs', () => {
    executeCommand('cloud instance create web us-east1')
    executeCommand('cloud instance stop web')
    executeCommand('cloud iam grant maria viewer')
    executeCommand('cloud autoscale set 2 5')

    const stats = get(playerSave).stats
    expect(stats.instancesStopped).toBe(1)
    expect(stats.iamGrantsIssued).toBe(1)
    expect(stats.autoscaleConfigured).toBe(1)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
    startLevel(testLevel({ hints: ['pista uno', 'pista dos'] }))
  })

  it('returns hints in order and increments hintsUsed', () => {
    expect(revealHint()).toBe('pista uno')
    expect(get(gameState).hintsUsed).toBe(1)
    expect(revealHint()).toBe('pista dos')
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null once every hint has been revealed', () => {
    revealHint()
    revealHint()
    expect(revealHint()).toBeNull()
    expect(get(gameState).hintsUsed).toBe(2)
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
    startLevel(testLevel())
  })

  it('returns null when the level is not complete', () => {
    expect(completeLevel()).toBeNull()
  })

  // completeLevel() derives totalLevels from getAllLevels() (the real level registry). This
  // test file never calls registerAllLevels(), so totalLevels is 0 here — that only affects
  // the two "all levels" achievements (cloud-architect/perfectionist, both trivially satisfied
  // when totalLevels is 0), which is why this assertion checks for first-instance specifically
  // rather than asserting the full achievements array.
  it('returns the score/stars, persists progress, and syncs achievements once solved', () => {
    executeCommand('cloud instance create web us-east1')

    const result = completeLevel()

    expect(result).toEqual({ score: 195, stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
    expect(get(playerSave).achievements).toContain('first-instance')
  })

  it('persists to localStorage', () => {
    executeCommand('cloud instance create web us-east1')
    completeLevel()

    const raw = localStorage.getItem('oh-my-cloud-save')
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).levels['test-level'].completed).toBe(true)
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
