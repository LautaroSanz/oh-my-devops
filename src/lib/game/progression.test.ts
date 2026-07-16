import { describe, it, expect } from 'vitest'
import { isLevelUnlocked } from './progression'
import type { Level, LevelProgress } from './objectives'

function level(id: string): Level {
  return {
    id,
    title: id,
    description: '',
    initialState: { resources: {} },
    objectives: [],
    hints: [],
  }
}

const ALL_LEVELS = [level('basics-01'), level('basics-02'), level('challenges-01'), level('challenges-02')]

function progress(overrides: Record<string, Partial<LevelProgress>>): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const [id, p] of Object.entries(overrides)) {
    result[id] = { completed: false, stars: 0, hintsUsed: 0, ...p }
  }
  return result
}

describe('isLevelUnlocked', () => {
  it('basics levels are always unlocked, even with no progress at all', () => {
    expect(isLevelUnlocked(level('basics-01'), ALL_LEVELS, {})).toBe(true)
  })

  it('challenges are locked when no basics are completed', () => {
    expect(isLevelUnlocked(level('challenges-01'), ALL_LEVELS, {})).toBe(false)
  })

  it('challenges are locked when only some basics are completed', () => {
    const p = progress({ 'basics-01': { completed: true } })
    expect(isLevelUnlocked(level('challenges-01'), ALL_LEVELS, p)).toBe(false)
  })

  it('challenges are unlocked once every basics level is completed', () => {
    const p = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: true } })
    expect(isLevelUnlocked(level('challenges-01'), ALL_LEVELS, p)).toBe(true)
    expect(isLevelUnlocked(level('challenges-02'), ALL_LEVELS, p)).toBe(true)
  })

  it('challenges stay locked when there are no basics levels at all', () => {
    expect(isLevelUnlocked(level('challenges-01'), [level('challenges-01')], {})).toBe(false)
  })
})
