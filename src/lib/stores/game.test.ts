import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { netState } from './network'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' },
    },
    objectives: [{ description: 'succeed', check: { type: 'commandRan', verb: 'ping', host: 'web' } }],
    hints: [],
  }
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
