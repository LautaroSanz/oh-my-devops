import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function testLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: { metrics: {}, labeledMetrics: [], alerts: {}, slos: {}, logs: [], tick: 0 },
    objectives: [{ description: 'do thing', check: { type: 'alertStatus', name: 'x', status: 'firing' } }],
    hints: ['hint1', 'hint2'],
    maxCommands: 5,
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('gives 1 star and 100 points when hints were used and over maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 2, 10)
    expect(stars).toBe(1)
    expect(score).toBe(100)
  })

  it('gives 2 stars and 200 points when no hints were used but over maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 0, 10)
    expect(stars).toBe(2)
    expect(score).toBe(200)
  })

  it('gives 3 stars and 300 points when no hints were used and within maxCommands', () => {
    const { stars, score } = calculateScore(testLevel(), 0, 5)
    expect(stars).toBe(3)
    expect(score).toBe(300)
  })

  it('does not give 3 stars when hints were used, even within maxCommands', () => {
    const { stars } = calculateScore(testLevel(), 1, 3)
    expect(stars).toBe(2)
  })

  it('caps at 2 stars when the level has no maxCommands defined', () => {
    const { stars } = calculateScore(testLevel({ maxCommands: undefined }), 0, 1)
    expect(stars).toBe(2)
  })

  it('never returns fewer than 1 star', () => {
    const { stars } = calculateScore(testLevel(), 5, 50)
    expect(stars).toBe(1)
  })
})
