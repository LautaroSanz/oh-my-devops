import { describe, it, expect } from 'vitest'
import { registerLevel, getUnlockedLevels } from './levelManager'
import type { Level } from './objectives'

function level(id: string, category: 'basics' | 'challenges' | 'advanced'): Level {
  return {
    id,
    title: id,
    description: '',
    category,
    initialState: { releases: {}, availableCharts: {} },
    objectives: [],
    hints: [],
  }
}

describe('getUnlockedLevels', () => {
  it('always unlocks basics levels, regardless of progress', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('basics-b', 'basics'))

    expect(getUnlockedLevels({})).toEqual(expect.arrayContaining(['basics-a', 'basics-b']))
  })

  it('keeps challenges locked while any basics level is incomplete', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('basics-b', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))

    const noneComplete = getUnlockedLevels({})
    expect(noneComplete).not.toContain('challenges-a')

    const partiallyComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(partiallyComplete).not.toContain('challenges-a')
  })

  it('unlocks challenges once every basics level is completed', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('basics-b', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))

    const allComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-b': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(allComplete).toContain('challenges-a')
  })

  it('keeps advanced locked until every challenges level is completed, even if all basics are done', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))
    registerLevel(level('advanced-a', 'advanced'))

    const basicsOnlyComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(basicsOnlyComplete).not.toContain('advanced-a')
  })

  it('unlocks advanced once every basics and challenges level is completed', () => {
    registerLevel(level('basics-a', 'basics'))
    registerLevel(level('basics-b', 'basics'))
    registerLevel(level('challenges-a', 'challenges'))
    registerLevel(level('advanced-a', 'advanced'))

    const allComplete = getUnlockedLevels({
      'basics-a': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-b': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-a': { completed: true, stars: 1, hintsUsed: 0 },
    })
    expect(allComplete).toContain('advanced-a')
  })
})
