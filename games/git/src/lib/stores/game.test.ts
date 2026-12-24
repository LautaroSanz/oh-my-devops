import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { gitState } from './git'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      files: { 'README.md': 'untracked' },
      commits: {},
      branches: {},
      currentBranch: 'main',
    },
    objectives: [{ description: 'succeed', check: { type: 'fileStatus', path: 'README.md', status: 'staged' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets git state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('git add README.md')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        files: { 'CHANGELOG.md': 'committed' },
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1' },
        currentBranch: 'main',
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gitState).files['CHANGELOG.md']).toBe('committed')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('git add README.md')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('git checkout nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('git log')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('log')
  })

  it('handles the clear builtin without touching git state', () => {
    const before = get(gitState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(gitState)).toEqual(before)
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
