import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: { stages: [] },
    objectives: [{ description: 'do thing', check: { type: 'pipelineSucceeded' } }],
    hints: ['hint1', 'hint2'],
    maxCommands: 5,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star when hints were used and commandCount exceeds maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 2, 10)
    expect(stars).toBe(1)
    expect(score).toBeGreaterThan(0)
  })

  it('gives 2 stars for no hints, even over maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars for no hints and at or under maxCommands', () => {
    expect(calculateScore(testLevel(), 0, 3).stars).toBe(3)
    expect(calculateScore(testLevel(), 0, 5).stars).toBe(3)
  })

  it('does not give 3 stars if hints were used, even under maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 1, 3)
    expect(stars).toBe(2)
  })

  it('treats a missing maxCommands as never qualifying for the 3-star bonus', () => {
    const level = testLevel({ maxCommands: undefined })
    const { stars } = calculateScore(level, 0, 1)
    expect(stars).toBe(2)
  })

  it('the no-hints multiplier raises score vs using hints', () => {
    const withHints = calculateScore(testLevel(), 1, 10)
    const noHints = calculateScore(testLevel(), 0, 10)
    expect(noHints.score).toBeGreaterThan(withHints.score)
  })

  it('the under-budget multiplier raises score further', () => {
    const overBudget = calculateScore(testLevel(), 0, 10)
    const underBudget = calculateScore(testLevel(), 0, 3)
    expect(underBudget.score).toBeGreaterThan(overBudget.score)
  })

  it('score is a positive integer', () => {
    const { score } = calculateScore(testLevel(), 0, 3)
    expect(Number.isInteger(score)).toBe(true)
    expect(score).toBeGreaterThan(0)
  })
})
