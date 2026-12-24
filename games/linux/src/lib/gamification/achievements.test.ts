import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0, ...overrides }
}

describe('checkAchievements', () => {
  it('returns no achievements for a fresh player', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })

  it('defaults totalLevels to the current total level count (17) when omitted', () => {
    const almostAll: Record<string, LevelProgress> = {}
    for (let i = 0; i < 16; i++) {
      almostAll[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(almostAll, stats())).not.toContain('all-levels-complete')

    const all: Record<string, LevelProgress> = {}
    for (let i = 0; i < 17; i++) {
      all[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(all, stats())).toContain('all-levels-complete')
  })

  it('unlocks first-cat after reading one file', () => {
    expect(checkAchievements({}, stats({ filesRead: 1 }), 8)).toContain('first-cat')
  })

  it('unlocks first-chmod-fix after one successful chmod', () => {
    expect(checkAchievements({}, stats({ permissionsChanged: 1 }), 8)).toContain('first-chmod-fix')
  })

  it('unlocks first-kill after one successful kill', () => {
    expect(checkAchievements({}, stats({ processesKilled: 1 }), 8)).toContain('first-kill')
  })

  it('does not unlock all-levels-complete until every level is completed', () => {
    const progress: Record<string, LevelProgress> = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('all-levels-complete')
  })

  it('unlocks all-levels-complete when completed count reaches totalLevels', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 0; i < 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).toContain('all-levels-complete')
  })

  it('unlocks perfectionist only when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 0; i < 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: i === 0 ? 2 : 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, stats(), 8)).not.toContain('perfectionist')

    progress['level-0'] = { completed: true, stars: 3, hintsUsed: 0 }
    expect(checkAchievements(progress, stats(), 8)).toContain('perfectionist')
  })

  it('getAllAchievements returns all 5 achievement definitions', () => {
    expect(getAllAchievements()).toHaveLength(5)
  })

  it('every achievement has a non-empty Spanish title and description', () => {
    for (const achievement of getAllAchievements()) {
      expect(achievement.title.length).toBeGreaterThan(0)
      expect(achievement.description.length).toBeGreaterThan(0)
    }
  })
})
