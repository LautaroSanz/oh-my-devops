import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return {
    pipelinesTriggered: 0,
    approvalsGranted: 0,
    retriesUsed: 0,
    cancelsUsed: 0,
    ...overrides,
  }
}

function completedProgress(id: string, overrides: Partial<LevelProgress> = {}): Record<string, LevelProgress> {
  return { [id]: { completed: true, stars: 3, hintsUsed: 0, ...overrides } }
}

describe('checkAchievements', () => {
  it('awards "first-green-pipeline" when a success-ending level is completed', () => {
    expect(checkAchievements(completedProgress('basics-01'), stats())).toContain('first-green-pipeline')
  })

  it('awards "first-green-pipeline" for any of the known success-ending level ids', () => {
    for (const id of ['basics-01', 'basics-02', 'basics-03', 'challenges-01', 'challenges-02', 'challenges-04']) {
      expect(checkAchievements(completedProgress(id), stats())).toContain('first-green-pipeline')
    }
  })

  it('does not award "first-green-pipeline" for a cancel-themed level', () => {
    expect(checkAchievements(completedProgress('basics-04'), stats())).not.toContain('first-green-pipeline')
    expect(checkAchievements(completedProgress('challenges-03'), stats())).not.toContain('first-green-pipeline')
  })

  it('does not award "first-green-pipeline" when nothing is completed', () => {
    expect(checkAchievements({}, stats())).not.toContain('first-green-pipeline')
  })

  it('does not award "first-green-pipeline" for an incomplete success-ending level', () => {
    const progress = completedProgress('basics-01', { completed: false })
    expect(checkAchievements(progress, stats())).not.toContain('first-green-pipeline')
  })

  it('awards "first-approval" when at least one approval was granted', () => {
    expect(checkAchievements({}, stats({ approvalsGranted: 1 }))).toContain('first-approval')
    expect(checkAchievements({}, stats({ approvalsGranted: 0 }))).not.toContain('first-approval')
  })

  it('awards "first-retry-to-success" when at least one retry was used', () => {
    expect(checkAchievements({}, stats({ retriesUsed: 1 }))).toContain('first-retry-to-success')
    expect(checkAchievements({}, stats({ retriesUsed: 0 }))).not.toContain('first-retry-to-success')
  })

  it('awards "pipeline-master" only when every level is completed', () => {
    const allProgress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      allProgress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0 }
    }
    expect(checkAchievements(allProgress, stats(), 8)).toContain('pipeline-master')

    const partial = { 'level-1': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(checkAchievements(partial, stats(), 8)).not.toContain('pipeline-master')
  })

  it('awards "perfectionist" only when every level has 3 stars', () => {
    const allProgress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      allProgress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(allProgress, stats(), 8)).toContain('perfectionist')

    const notPerfect = { ...allProgress, 'level-1': { completed: true, stars: 2, hintsUsed: 1 } }
    expect(checkAchievements(notPerfect, stats(), 8)).not.toContain('perfectionist')
  })

  it('defaults totalLevels to 8 when not passed', () => {
    const allProgress: Record<string, LevelProgress> = {}
    for (let i = 1; i <= 8; i++) {
      allProgress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(allProgress, stats())).toContain('pipeline-master')
    expect(checkAchievements(allProgress, stats())).toContain('perfectionist')
  })

  it('returns an empty array when nothing is unlocked', () => {
    expect(checkAchievements({}, stats())).toEqual([])
  })
})

describe('getAllAchievements', () => {
  it('returns exactly 5 achievements', () => {
    expect(getAllAchievements()).toHaveLength(5)
  })

  it('every achievement has id, title, description, and a check function', () => {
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
