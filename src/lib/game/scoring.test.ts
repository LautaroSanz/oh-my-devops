import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: {
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [],
    hints: [],
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star and the base score when hints were used and commands exceed the budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 1, 5)
    expect(result.stars).toBe(1)
    expect(result.score).toBe(100)
  })

  it('gives 2 stars when no hints were used but commands exceed the budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 0, 5)
    expect(result.stars).toBe(2)
    expect(result.score).toBe(150)
  })

  it('gives 3 stars when no hints were used and commands are within budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 0, 2)
    expect(result.stars).toBe(3)
    expect(result.score).toBe(195)
  })

  it('keeps 1 star when hints were used even if commands are within budget, but still applies the budget multiplier', () => {
    const result = calculateScore(testLevel({ maxCommands: 2 }), 2, 2)
    expect(result.stars).toBe(1)
    expect(result.score).toBe(130)
  })

  it('never grants 3 stars when the level has no maxCommands defined', () => {
    const result = calculateScore(testLevel(), 0, 1)
    expect(result.stars).toBe(2)
    expect(result.score).toBe(150)
  })

  it('treats commandCount exactly equal to maxCommands as within budget', () => {
    const result = calculateScore(testLevel({ maxCommands: 3 }), 0, 3)
    expect(result.stars).toBe(3)
  })
})
