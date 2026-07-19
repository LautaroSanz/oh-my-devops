import { describe, it, expect } from 'vitest'
import { isChallengeLevel, areAllBasicsComplete, isLevelLocked } from './progression'
import type { Level, LevelProgress } from './objectives'

function level(id: string): Level {
  return {
    id,
    title: id,
    description: '',
    initialState: { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] },
    objectives: [],
    hints: [],
  }
}

const ALL_LEVELS: Level[] = [
  level('basics-01'),
  level('basics-02'),
  level('basics-03'),
  level('basics-04'),
  level('challenges-01'),
  level('challenges-02'),
  level('challenges-03'),
  level('challenges-04'),
]

function progress(completedIds: string[]): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const id of completedIds) {
    result[id] = { completed: true, stars: 1, hintsUsed: 0 }
  }
  return result
}

describe('isChallengeLevel', () => {
  it('is true for challenges-* levels', () => {
    expect(isChallengeLevel(level('challenges-01'))).toBe(true)
  })

  it('is false for basics-* levels', () => {
    expect(isChallengeLevel(level('basics-01'))).toBe(false)
  })
})

describe('areAllBasicsComplete', () => {
  it('is false when no basics level is registered', () => {
    expect(areAllBasicsComplete([], {})).toBe(false)
  })

  it('is false when some basics levels are missing progress', () => {
    const partial = progress(['basics-01', 'basics-02', 'basics-03'])
    expect(areAllBasicsComplete(ALL_LEVELS, partial)).toBe(false)
  })

  it('is true when every basics level is completed, regardless of challenges progress', () => {
    const complete = progress(['basics-01', 'basics-02', 'basics-03', 'basics-04'])
    expect(areAllBasicsComplete(ALL_LEVELS, complete)).toBe(true)
  })
})

describe('isLevelLocked', () => {
  it('locks a challenges level when basics are incomplete', () => {
    expect(isLevelLocked(level('challenges-01'), ALL_LEVELS, {})).toBe(true)
  })

  it('unlocks a challenges level once all basics are complete', () => {
    const complete = progress(['basics-01', 'basics-02', 'basics-03', 'basics-04'])
    expect(isLevelLocked(level('challenges-01'), ALL_LEVELS, complete)).toBe(false)
  })

  it('never locks a basics level', () => {
    expect(isLevelLocked(level('basics-01'), ALL_LEVELS, {})).toBe(false)
  })
})
