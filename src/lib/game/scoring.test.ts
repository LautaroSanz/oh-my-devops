import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: { instances: {}, buckets: {}, iamGrants: [], autoscale: null },
    objectives: [],
    hints: [],
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star and no bonus when hints were used and there is no maxCommands', () => {
    const level = testLevel()
    expect(calculateScore(level, 1, 5)).toEqual({ score: 100, stars: 1 })
  })

  it('gives 2 stars and a 1.5x bonus when no hints were used', () => {
    const level = testLevel()
    expect(calculateScore(level, 0, 5)).toEqual({ score: 150, stars: 2 })
  })

  it('gives 3 stars and a compounded bonus when no hints were used and commands are within budget', () => {
    const level = testLevel({ maxCommands: 3 })
    expect(calculateScore(level, 0, 3)).toEqual({ score: 195, stars: 3 })
  })

  it('applies the command-efficiency bonus even when hints were used, but caps stars at 1', () => {
    const level = testLevel({ maxCommands: 3 })
    expect(calculateScore(level, 1, 3)).toEqual({ score: 130, stars: 1 })
  })

  it('does not grant the command-efficiency bonus when over budget', () => {
    const level = testLevel({ maxCommands: 3 })
    expect(calculateScore(level, 0, 5)).toEqual({ score: 150, stars: 2 })
  })

  it('treats hitting exactly maxCommands as within budget', () => {
    const level = testLevel({ maxCommands: 2 })
    expect(calculateScore(level, 0, 2)).toEqual({ score: 195, stars: 3 })
  })
})
