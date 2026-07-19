import { describe, it, expect } from 'vitest'
import { areBasicsComplete, areChallengesComplete, isLevelLocked } from './progression'
import type { Level, LevelProgress } from './objectives'

function level(id: string, category: 'basics' | 'challenges' | 'advanced'): Level {
  return {
    id,
    title: id,
    description: '',
    category,
    initialState: { filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } }, cwd: '/', processes: {}, env: {} },
    objectives: [],
    hints: [],
  }
}

const ALL_LEVELS: Level[] = [
  level('basics-01', 'basics'),
  level('basics-02', 'basics'),
  level('challenges-01', 'challenges'),
]

describe('areBasicsComplete', () => {
  it('is false when no basics levels are completed', () => {
    expect(areBasicsComplete({}, ALL_LEVELS)).toBe(false)
  })

  it('is false when only some basics levels are completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(areBasicsComplete(progress, ALL_LEVELS)).toBe(false)
  })

  it('is true when every basics level is completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 2, hintsUsed: 1 },
    }
    expect(areBasicsComplete(progress, ALL_LEVELS)).toBe(true)
  })

  it('is false when there are no basics levels at all', () => {
    expect(areBasicsComplete({}, [level('challenges-01', 'challenges')])).toBe(false)
  })
})

describe('isLevelLocked', () => {
  it('never locks a basics level', () => {
    expect(isLevelLocked(level('basics-01', 'basics'), {}, ALL_LEVELS)).toBe(false)
  })

  it('locks a challenges level when basics are not all complete', () => {
    expect(isLevelLocked(level('challenges-01', 'challenges'), {}, ALL_LEVELS)).toBe(true)
  })

  it('unlocks a challenges level once all basics are complete', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelLocked(level('challenges-01', 'challenges'), progress, ALL_LEVELS)).toBe(false)
  })
})

const ALL_LEVELS_WITH_ADVANCED: Level[] = [
  level('basics-01', 'basics'),
  level('challenges-01', 'challenges'),
  level('advanced-01', 'advanced'),
]

describe('areChallengesComplete', () => {
  it('is false when no challenges levels are completed', () => {
    expect(areChallengesComplete({}, ALL_LEVELS_WITH_ADVANCED)).toBe(false)
  })

  it('is true when every challenges level is completed', () => {
    const progress: Record<string, LevelProgress> = {
      'challenges-01': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(areChallengesComplete(progress, ALL_LEVELS_WITH_ADVANCED)).toBe(true)
  })

  it('is false when there are no challenges levels at all', () => {
    expect(areChallengesComplete({}, [level('basics-01', 'basics')])).toBe(false)
  })
})

describe('isLevelLocked for advanced', () => {
  it('never locks a basics level regardless of advanced levels existing', () => {
    expect(isLevelLocked(level('basics-01', 'basics'), {}, ALL_LEVELS_WITH_ADVANCED)).toBe(false)
  })

  it('locks an advanced level when challenges are not all complete', () => {
    expect(isLevelLocked(level('advanced-01', 'advanced'), {}, ALL_LEVELS_WITH_ADVANCED)).toBe(true)
  })

  it('unlocks an advanced level once all challenges are complete', () => {
    const progress: Record<string, LevelProgress> = {
      'challenges-01': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelLocked(level('advanced-01', 'advanced'), progress, ALL_LEVELS_WITH_ADVANCED)).toBe(false)
  })
})
