import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

describe('calculateScore', () => {
  const level: Level = {
    id: 'test',
    title: 'Test',
    description: '',
    category: 'basics',
    difficulty: 1,
    initialState: { images: {}, containers: {}, volumes: {}, networks: {}, time: 0 },
    objectives: [{ description: 'do thing', check: { type: 'imageExists', name: 'x' } }],
    hints: ['hint1', 'hint2'],
    maxCommands: 5,
  }

  it('gives 1 star for just completing', () => {
    const { stars, score } = calculateScore(level, 2, 10)
    expect(stars).toBe(1)
    expect(score).toBeGreaterThan(0)
  })

  it('gives 2 stars for no hints', () => {
    const { stars } = calculateScore(level, 0, 10)
    expect(stars).toBe(2)
  })

  it('gives 3 stars for no hints + under maxCommands', () => {
    const { stars } = calculateScore(level, 0, 3)
    expect(stars).toBe(3)
  })

  it('does not give 3 stars when over maxCommands even with no hints', () => {
    const { stars } = calculateScore(level, 0, 10)
    expect(stars).toBe(2)
  })

  it('base score includes a difficulty bonus', () => {
    const easyLevel: Level = { ...level, difficulty: 1 }
    const hardLevel: Level = { ...level, difficulty: 3 }
    const easy = calculateScore(easyLevel, 0, 3)
    const hard = calculateScore(hardLevel, 0, 3)
    expect(hard.score).toBeGreaterThan(easy.score)
  })

  it('no-hints multiplier raises score vs. using hints', () => {
    const withHints = calculateScore(level, 1, 10)
    const noHints = calculateScore(level, 0, 10)
    expect(noHints.score).toBeGreaterThan(withHints.score)
  })

  it('handles a level with no maxCommands (2-star ceiling from hints alone)', () => {
    const noLimitLevel: Level = { ...level, maxCommands: undefined }
    const { stars } = calculateScore(noLimitLevel, 0, 999)
    expect(stars).toBe(2)
  })
})
