import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen, revealHint, completeLevel } from './game'
import { iacState } from './iac'
import { playerSave, resetPlayerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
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
    hints: ['hint one', 'hint two'],
    maxCommands: 1,
    ...overrides,
  }
}

beforeEach(() => {
  resetPlayerSave()
  localStorage.clear()
})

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
    expect(get(gameState).commandCount).toBe(0)
    expect(get(gameState).hintsRevealed).toBe(0)
    expect(get(gameState).resultSaved).toBe(false)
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

  it('increments commandCount on every parsed command, including failed ones', () => {
    executeCommand('iac show instance.nope')
    executeCommand('iac apply')

    expect(get(gameState).commandCount).toBe(2)
  })

  it('does not increment commandCount for unparseable input', () => {
    executeCommand('not a real command')

    expect(get(gameState).commandCount).toBe(0)
  })

  it('tracks resourcesApplied when a planned resource is applied', () => {
    executeCommand('iac apply')

    expect(get(playerSave).stats.resourcesApplied).toBe(1)
  })

  it('tracks driftsFixed when a drifted resource is applied', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'instance.web': {
              type: 'instance', name: 'web', attributes: { size: 'large' }, status: 'drifted', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac apply')

    expect(get(playerSave).stats.driftsFixed).toBe(1)
  })

  it('tracks importsUsed on a successful import', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'database.legacy': {
              type: 'database', name: 'legacy', attributes: { size: 'small' }, status: 'unmanaged', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac import database.legacy')

    expect(get(playerSave).stats.importsUsed).toBe(1)
  })

  it('tracks destroysUsed on a successful destroy', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'instance.web': {
              type: 'instance', name: 'web', attributes: { size: 'small' }, status: 'applied', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac destroy instance.web')

    expect(get(playerSave).stats.destroysUsed).toBe(1)
  })

  it('does not track destroysUsed when destroy fails', () => {
    startLevel(
      testLevel({
        initialState: {
          resources: {
            'instance.web': {
              type: 'instance', name: 'web', attributes: {}, status: 'unmanaged', desiredAttributes: { size: 'small' },
            },
          },
        },
      }),
    )

    executeCommand('iac destroy instance.web')

    expect(get(playerSave).stats.destroysUsed).toBe(0)
  })
})

describe('revealHint', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('returns hints in order and increments hintsRevealed', () => {
    expect(revealHint()).toBe('hint one')
    expect(get(gameState).hintsRevealed).toBe(1)
    expect(revealHint()).toBe('hint two')
    expect(get(gameState).hintsRevealed).toBe(2)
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
    startLevel(testLevel())
  })

  it('returns null when the level is not complete', () => {
    expect(completeLevel()).toBeNull()
  })

  it('returns the score and stars once the level is complete', () => {
    executeCommand('iac apply')

    const result = completeLevel()

    expect(result).toEqual({ score: 300, stars: 3 })
  })

  it('persists progress into playerSave', () => {
    executeCommand('iac apply')
    completeLevel()

    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('is idempotent — a second call after more commands does not resave', () => {
    executeCommand('iac apply')
    completeLevel()

    executeCommand('iac show instance.web')
    const second = completeLevel()

    expect(second).toBeNull()
    expect(get(gameState).commandCount).toBe(2)
    expect(get(playerSave).levels['test-level'].bestCommands).toBe(1)
  })

  it('refreshes achievements after completion', () => {
    executeCommand('iac apply')
    completeLevel()

    expect(get(playerSave).achievements).toContain('first-apply')
  })

  it('persists the save to localStorage', () => {
    executeCommand('iac apply')
    completeLevel()

    expect(localStorage.getItem('oh-my-iac-save')).not.toBeNull()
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
