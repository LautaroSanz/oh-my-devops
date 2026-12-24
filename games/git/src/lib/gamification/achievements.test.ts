import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from './achievements'

function emptyStats(): PlayerStats {
  return { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 }
}

describe('checkAchievements', () => {
  it('awards "first-commit" when at least one commit has been created', () => {
    const stats = { ...emptyStats(), commitsCreated: 1 }
    const achievements = checkAchievements({}, stats, 8)
    expect(achievements).toContain('first-commit')
  })

  it('awards "first-branch" when at least one branch has been created', () => {
    const stats = { ...emptyStats(), branchesCreated: 1 }
    const achievements = checkAchievements({}, stats, 8)
    expect(achievements).toContain('first-branch')
  })

  it('awards "first-merge" when at least one merge has been run', () => {
    const stats = { ...emptyStats(), mergesRun: 1 }
    const achievements = checkAchievements({}, stats, 8)
    expect(achievements).toContain('first-merge')
  })

  it('awards "git-graduate" when all levels are completed', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).toContain('git-graduate')
  })

  it('does not award "git-graduate" when not all levels are completed', () => {
    const progress: Record<string, LevelProgress> = {
      'level-1': { completed: true, stars: 1, hintsUsed: 0 },
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).not.toContain('git-graduate')
  })

  it('awards "perfectionist" when every level has 3 stars', () => {
    const progress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).toContain('perfectionist')
  })

  it('does not award "perfectionist" when only some levels have 3 stars', () => {
    const progress: Record<string, LevelProgress> = {
      'level-1': { completed: true, stars: 3, hintsUsed: 0 },
      'level-2': { completed: true, stars: 1, hintsUsed: 0 },
    }
    const achievements = checkAchievements(progress, emptyStats(), 8)
    expect(achievements).not.toContain('perfectionist')
  })

  it('returns an empty array when nothing has been unlocked', () => {
    const achievements = checkAchievements({}, emptyStats(), 8)
    expect(achievements).toHaveLength(0)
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
