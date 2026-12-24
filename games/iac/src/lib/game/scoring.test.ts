import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test',
    title: 'Test',
    description: '',
    initialState: { resources: {} },
    objectives: [],
    hints: ['h1', 'h2'],
    maxCommands: 3,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star when hints were used', () => {
    const { stars } = calculateScore(testLevel(), 1, 2)
    expect(stars).toBe(1)
  })

  it('gives 2 stars when no hints were used but over maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars when no hints were used and within maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 0, 3)
    expect(stars).toBe(3)
  })

  it('caps at 2 stars when the level has no maxCommands, even with 0 hints and few commands', () => {
    const { stars } = calculateScore(testLevel({ maxCommands: undefined }), 0, 1)
    expect(stars).toBe(2)
  })

  it('never gives 3 stars if any hint was used, regardless of commandCount', () => {
    const { stars } = calculateScore(testLevel(), 1, 1)
    expect(stars).toBe(1)
  })

  it('scores 100 points per star', () => {
    expect(calculateScore(testLevel(), 1, 2).score).toBe(100)
    expect(calculateScore(testLevel(), 0, 10).score).toBe(200)
    expect(calculateScore(testLevel(), 0, 3).score).toBe(300)
  })
})
