import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' },
    objectives: [],
    hints: ['a', 'b'],
    maxCommands: 5,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star for just completing, with hints used and over maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 2, 10)
    expect(stars).toBe(1)
    expect(score).toBeGreaterThan(0)
  })

  it('gives 2 stars for completing with no hints, but over maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars for no hints and at or under maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 5)
    expect(stars).toBe(3)
  })

  it('caps stars at 1 when any hint was used, even under maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 1, 3)
    expect(stars).toBe(1)
  })

  it('treats a level with no maxCommands as never eligible for the commandCount bonus', () => {
    const { stars } = calculateScore(testLevel({ maxCommands: undefined }), 0, 1)
    expect(stars).toBe(2)
  })

  it('a no-hints run scores strictly higher than a hints-used run with the same commands', () => {
    const withHints = calculateScore(testLevel(), 1, 10)
    const noHints = calculateScore(testLevel(), 0, 10)
    expect(noHints.score).toBeGreaterThan(withHints.score)
  })

  it('an under-maxCommands run scores strictly higher than an over-maxCommands run, both with no hints', () => {
    const overBudget = calculateScore(testLevel(), 0, 10)
    const underBudget = calculateScore(testLevel(), 0, 5)
    expect(underBudget.score).toBeGreaterThan(overBudget.score)
  })
})
