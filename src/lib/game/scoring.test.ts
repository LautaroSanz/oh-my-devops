import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function level(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    category: 'basics',
    initialState: { releases: {}, availableCharts: {} },
    objectives: [],
    hints: [],
    ...overrides,
  }
}

describe('calculateScore', () => {
  it('awards 1 star when hints were used, regardless of command count', () => {
    expect(calculateScore(level({ maxCommands: 1 }), 1, 1).stars).toBe(1)
    expect(calculateScore(level({ maxCommands: 10 }), 2, 1).stars).toBe(1)
  })

  it('awards 2 stars when no hints were used but the level has no maxCommands', () => {
    expect(calculateScore(level(), 0, 5).stars).toBe(2)
  })

  it('awards 2 stars when no hints were used but commands exceed maxCommands', () => {
    expect(calculateScore(level({ maxCommands: 2 }), 0, 3).stars).toBe(2)
  })

  it('awards 3 stars when no hints were used and commands are within maxCommands', () => {
    expect(calculateScore(level({ maxCommands: 2 }), 0, 2).stars).toBe(3)
    expect(calculateScore(level({ maxCommands: 2 }), 0, 1).stars).toBe(3)
  })

  it('never exceeds 2 stars when the level does not define maxCommands, even with 0 commands', () => {
    expect(calculateScore(level(), 0, 0).stars).toBe(2)
  })
})
