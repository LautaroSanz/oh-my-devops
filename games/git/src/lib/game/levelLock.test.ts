import { describe, it, expect } from 'vitest'
import { isLevelLocked } from './levelLock'
import type { Level, LevelProgress } from './objectives'

function level(id: string, category: Level['category']): Level {
  return {
    id,
    title: id,
    description: '',
    category,
    initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' },
    objectives: [],
    hints: [],
  }
}

const basics = [level('basics-01', 'basics'), level('basics-02', 'basics')]
const challenges = [level('challenges-01', 'challenges'), level('challenges-02', 'challenges')]
const advanced = [level('advanced-01', 'advanced')]
const allLevels = [...basics, ...challenges, ...advanced]

function completed(ids: string[]): Record<string, LevelProgress> {
  const progress: Record<string, LevelProgress> = {}
  for (const id of ids) progress[id] = { completed: true, stars: 3, hintsUsed: 0 }
  return progress
}

describe('isLevelLocked', () => {
  it('never locks a basics level', () => {
    expect(isLevelLocked(basics[0], allLevels, {})).toBe(false)
    expect(isLevelLocked(basics[0], allLevels, completed(['basics-01', 'basics-02']))).toBe(false)
  })

  it('locks a challenges level until all basics levels are completed', () => {
    expect(isLevelLocked(challenges[0], allLevels, {})).toBe(true)
    expect(isLevelLocked(challenges[0], allLevels, completed(['basics-01']))).toBe(true)
    expect(isLevelLocked(challenges[0], allLevels, completed(['basics-01', 'basics-02']))).toBe(false)
  })

  it('locks an advanced level until all challenges levels are completed', () => {
    const allBasicsDone = completed(['basics-01', 'basics-02'])
    expect(isLevelLocked(advanced[0], allLevels, allBasicsDone)).toBe(true)
    expect(isLevelLocked(advanced[0], allLevels, { ...allBasicsDone, ...completed(['challenges-01']) })).toBe(true)
    expect(
      isLevelLocked(advanced[0], allLevels, { ...allBasicsDone, ...completed(['challenges-01', 'challenges-02']) }),
    ).toBe(false)
  })

  it('an advanced level only depends on challenges being complete, not on basics directly', () => {
    // all challenges completed but basics progress never recorded (e.g. hand-built test data) --
    // still unlocked, because the gate only checks the immediately preceding tier.
    expect(isLevelLocked(advanced[0], allLevels, completed(['challenges-01', 'challenges-02']))).toBe(false)
  })
})
