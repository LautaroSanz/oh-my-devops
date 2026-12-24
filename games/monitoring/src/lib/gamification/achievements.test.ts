import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0, ...overrides }
}

describe('checkAchievements', () => {
  it('awards "first-alert" when at least one alert rule has been created', () => {
    expect(checkAchievements({}, stats({ alertsCreated: 1 }))).toContain('first-alert')
  })

  it('does not award "first-alert" with zero alerts created', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-alert')
  })

  it('awards "first-ack" when at least one alert has been acknowledged', () => {
    expect(checkAchievements({}, stats({ alertsAcked: 1 }))).toContain('first-ack')
  })

  it('does not award "first-ack" with zero acks', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-ack')
  })

  it('awards "metric-watcher" when metrics have been checked 10+ times', () => {
    expect(checkAchievements({}, stats({ metricsChecked: 10 }))).toContain('metric-watcher')
  })

  it('does not award "metric-watcher" under the threshold', () => {
    expect(checkAchievements({}, stats({ metricsChecked: 9 }))).not.toContain('metric-watcher')
  })

  it('awards "all-levels" when every level is completed', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).toContain('all-levels')
  })

  it('does not award "all-levels" when a level is missing', () => {
    const progress: Record<string, LevelProgress> = { 'level-1': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('all-levels')
  })

  it('awards "perfectionist" when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).toContain('perfectionist')
  })

  it('does not award "perfectionist" when only some levels have 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'level-1': { completed: true, stars: 3, hintsUsed: 0 },
      'level-2': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('perfectionist')
  })

  it('returns an empty array when nothing has been unlocked', () => {
    expect(checkAchievements({}, stats(), 8)).toHaveLength(0)
  })

  it('defaults totalLevels to 8 when not provided', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats())).toContain('all-levels')
    expect(checkAchievements(progress, stats())).toContain('perfectionist')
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
