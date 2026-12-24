import { describe, it, expect } from 'vitest'
import { calculateScore } from './scoring'
import type { Level } from './objectives'

function levelWith(maxCommands?: number): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] },
    objectives: [],
    hints: [],
    maxCommands,
  }
}

describe('calculateScore', () => {
  it('gives 1 star when hints were used', () => {
    const result = calculateScore(levelWith(3), 1, 2)
    expect(result.stars).toBe(1)
  })

  it('gives 2 stars when no hints were used but over the command budget', () => {
    const result = calculateScore(levelWith(2), 0, 5)
    expect(result.stars).toBe(2)
  })

  it('gives 2 stars when no hints were used and the level has no maxCommands', () => {
    const result = calculateScore(levelWith(undefined), 0, 100)
    expect(result.stars).toBe(2)
  })

  it('gives 3 stars when no hints were used and within the command budget', () => {
    const result = calculateScore(levelWith(3), 0, 3)
    expect(result.stars).toBe(3)
  })

  it('never gives 3 stars if hints were used, even within budget', () => {
    const result = calculateScore(levelWith(3), 2, 1)
    expect(result.stars).toBe(1)
  })

  it('score increases as stars increase', () => {
    const oneStar = calculateScore(levelWith(3), 1, 10).score
    const twoStar = calculateScore(levelWith(undefined), 0, 10).score
    const threeStar = calculateScore(levelWith(3), 0, 2).score
    expect(twoStar).toBeGreaterThan(oneStar)
    expect(threeStar).toBeGreaterThan(twoStar)
  })
})
