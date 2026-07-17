import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { installsRun: 0, upgradesRun: 0, rollbacksRun: 0, uninstallsRun: 0, ...overrides }
}

function progress(entries: Record<string, Partial<LevelProgress>>): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const [id, p] of Object.entries(entries)) {
    result[id] = { completed: false, stars: 0, hintsUsed: 0, ...p }
  }
  return result
}

describe('checkAchievements', () => {
  it('returns no achievements for a brand-new player', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })

  it('awards first-install after one successful install', () => {
    expect(checkAchievements({}, stats({ installsRun: 1 }), 8)).toContain('first-install')
  })

  it('awards first-upgrade after one successful upgrade', () => {
    expect(checkAchievements({}, stats({ upgradesRun: 1 }), 8)).toContain('first-upgrade')
  })

  it('awards first-rollback after one successful rollback', () => {
    expect(checkAchievements({}, stats({ rollbacksRun: 1 }), 8)).toContain('first-rollback')
  })

  it('awards first-uninstall after one successful uninstall', () => {
    expect(checkAchievements({}, stats({ uninstallsRun: 1 }), 8)).toContain('first-uninstall')
  })

  it('does not award any verb achievement before its stat reaches 1', () => {
    const earned = checkAchievements({}, stats(), 8)
    expect(earned).not.toContain('first-install')
    expect(earned).not.toContain('first-upgrade')
    expect(earned).not.toContain('first-rollback')
    expect(earned).not.toContain('first-uninstall')
  })

  it('awards helm-master only when every level is completed', () => {
    const partial = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: false } })
    expect(checkAchievements(partial, stats(), 2)).not.toContain('helm-master')

    const complete = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: true } })
    expect(checkAchievements(complete, stats(), 2)).toContain('helm-master')
  })

  it('does not award helm-master when totalLevels is 0', () => {
    expect(checkAchievements({}, stats(), 0)).not.toContain('helm-master')
  })

  it('awards perfectionist only when every level has 3 stars', () => {
    const twoStars = progress({ 'basics-01': { completed: true, stars: 2 }, 'basics-02': { completed: true, stars: 3 } })
    expect(checkAchievements(twoStars, stats(), 2)).not.toContain('perfectionist')

    const threeStars = progress({ 'basics-01': { completed: true, stars: 3 }, 'basics-02': { completed: true, stars: 3 } })
    expect(checkAchievements(threeStars, stats(), 2)).toContain('perfectionist')
  })

  it('can award several achievements at once', () => {
    const earned = checkAchievements({}, stats({ installsRun: 1, upgradesRun: 1 }), 8)
    expect(earned).toEqual(expect.arrayContaining(['first-install', 'first-upgrade']))
  })

  it('defaults totalLevels to 8 when not provided', () => {
    const complete = progress(
      Object.fromEntries(
        ['basics-01', 'basics-02', 'basics-03', 'basics-04', 'challenges-01', 'challenges-02', 'challenges-03', 'challenges-04'].map(
          (id) => [id, { completed: true }],
        ),
      ),
    )
    expect(checkAchievements(complete, stats())).toContain('helm-master')
  })
})

describe('getAllAchievements', () => {
  it('returns exactly the 6 defined achievements with stable ids', () => {
    const ids = getAllAchievements().map((a) => a.id).sort()
    expect(ids).toEqual(
      ['first-install', 'first-rollback', 'first-uninstall', 'first-upgrade', 'helm-master', 'perfectionist'].sort(),
    )
  })

  it('every achievement has a non-empty title and description', () => {
    for (const achievement of getAllAchievements()) {
      expect(achievement.title.length).toBeGreaterThan(0)
      expect(achievement.description.length).toBeGreaterThan(0)
    }
  })
})
