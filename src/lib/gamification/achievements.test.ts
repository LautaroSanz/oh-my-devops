import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { resourcesApplied: 0, driftsFixed: 0, importsUsed: 0, destroysUsed: 0, ...overrides }
}

describe('checkAchievements', () => {
  it('awards "first-apply" once a resource has been applied', () => {
    expect(checkAchievements({}, stats({ resourcesApplied: 1 }))).toContain('first-apply')
  })

  it('does not award "first-apply" with zero resources applied', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-apply')
  })

  it('awards "first-drift-fixed" once a drift has been fixed', () => {
    expect(checkAchievements({}, stats({ driftsFixed: 1 }))).toContain('first-drift-fixed')
  })

  it('awards "first-import" once a resource has been imported', () => {
    expect(checkAchievements({}, stats({ importsUsed: 1 }))).toContain('first-import')
  })

  it('awards "infra-master" when every level is completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).toContain('infra-master')
  })

  it('does not award "infra-master" when some levels are incomplete', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: false, stars: 0, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).not.toContain('infra-master')
  })

  it('awards "perfectionist" when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 3, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 3, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).toContain('perfectionist')
  })

  it('does not award "perfectionist" when a level has fewer than 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 3, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 2)).not.toContain('perfectionist')
  })

  it('returns an empty array when nothing has been unlocked', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })
})

describe('getAllAchievements', () => {
  it('returns exactly 5 achievements', () => {
    expect(getAllAchievements()).toHaveLength(5)
  })

  it('every achievement has id, title, description, and check function', () => {
    for (const a of getAllAchievements()) {
      expect(typeof a.id).toBe('string')
      expect(typeof a.title).toBe('string')
      expect(typeof a.description).toBe('string')
      expect(typeof a.check).toBe('function')
    }
  })

  it('achievement ids are unique', () => {
    const ids = getAllAchievements().map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
