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
import { netState } from './network'
import { playerSave } from './player'
import type { Level } from '../game/objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' },
      subnets: {},
      routes: [],
      scopedFirewall: [],
    },
    objectives: [{ description: 'succeed', check: { type: 'commandRan', verb: 'ping', host: 'web' } }],
    hints: [],
    ...overrides,
  }
}

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
    hasSeenOnboarding: false,
  })
}

describe('startLevel', () => {
  it('resets net state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('net ping web')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        hosts: { db: { name: 'db', ip: '10.0.0.10', port: 5432, protocol: 'TCP' } },
        firewall: { '5432': 'deny' },
        subnets: {},
        routes: [],
        scopedFirewall: [],
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(netState).hosts['db'].ip).toBe('10.0.0.10')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('net ping web')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('net ping ghost')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('net fw list')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('fwList')
  })

  it('handles the clear builtin without touching net state', () => {
    const before = get(netState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(netState)).toEqual(before)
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

describe('stat tracking through executeCommand', () => {
  beforeEach(() => {
    resetPlayerSave()
    localStorage.clear()
    startLevel(testLevel())
  })

  it('increments pingsRun only on a successful ping', () => {
    executeCommand('net ping ghost')
    expect(get(playerSave).stats.pingsRun).toBe(0)

    executeCommand('net ping web')
    expect(get(playerSave).stats.pingsRun).toBe(1)
  })

  it('increments digsRun on a successful dig', () => {
    executeCommand('net dig web')
    expect(get(playerSave).stats.digsRun).toBe(1)
  })

  it('increments fwRulesChanged on fw allow and fw deny', () => {
    executeCommand('net fw allow 443')
    executeCommand('net fw deny 443')
    expect(get(playerSave).stats.fwRulesChanged).toBe(2)
  })

  it('does not increment fwRulesChanged when the port is missing', () => {
    executeCommand('net fw allow')
    expect(get(playerSave).stats.fwRulesChanged).toBe(0)
  })
})

describe('revealHint', () => {
  it('reveals hints one at a time and tracks hintsUsed', () => {
    startLevel(testLevel({ hints: ['first', 'second'] }))

    expect(revealHint()).toBe('first')
    expect(get(gameState).hintsUsed).toBe(1)

    expect(revealHint()).toBe('second')
    expect(get(gameState).hintsUsed).toBe(2)

    expect(revealHint()).toBeNull()
    expect(get(gameState).hintsUsed).toBe(2)
  })

  it('returns null when there is no current level', () => {
    gameState.set({
      screen: 'select',
      currentLevel: null,
      ranCommands: [],
      objectiveResults: [],
      commandCount: 0,
      hintsUsed: 0,
      hintsRevealed: 0,
      completed: false,
    })
    expect(revealHint()).toBeNull()
  })
})

describe('completeLevel', () => {
  beforeEach(() => {
    resetPlayerSave()
    localStorage.clear()
  })

  it('returns null when the level is not complete', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    expect(completeLevel()).toBeNull()
  })

  it('awards 3 stars for an optimal, hint-free solve and persists progress', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('net ping web')

    const result = completeLevel()

    expect(result).toEqual({ score: expect.any(Number), stars: 3 })
    expect(get(playerSave).levels['test-level']).toEqual({
      completed: true,
      stars: 3,
      bestCommands: 1,
      hintsUsed: 0,
    })
  })

  it('awards fewer stars when a hint was used', () => {
    startLevel(testLevel({ maxCommands: 1, hints: ['use net ping web'] }))
    revealHint()
    executeCommand('net ping web')

    const result = completeLevel()

    expect(result?.stars).toBe(1)
  })

  it('persists the save to localStorage', () => {
    startLevel(testLevel({ maxCommands: 1 }))
    executeCommand('net ping web')
    completeLevel()

    const raw = localStorage.getItem('oh-my-networking-save')
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).levels['test-level'].completed).toBe(true)
  })
})
