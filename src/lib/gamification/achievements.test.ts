import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0, ...overrides }
}

function progress(overrides: Record<string, Partial<LevelProgress>> = {}): Record<string, LevelProgress> {
  const result: Record<string, LevelProgress> = {}
  for (const [id, p] of Object.entries(overrides)) {
    result[id] = { completed: false, stars: 0, hintsUsed: 0, ...p }
  }
  return result
}

describe('checkAchievements', () => {
  it('earns nothing with zero stats and no progress', () => {
    expect(checkAchievements(progress(), stats(), 8)).toEqual([])
  })

  it('earns first-instance once an instance has been created', () => {
    expect(checkAchievements(progress(), stats({ instancesCreated: 1 }), 8)).toContain('first-instance')
  })

  it('earns cost-saver once an instance has been stopped', () => {
    expect(checkAchievements(progress(), stats({ instancesStopped: 1 }), 8)).toContain('cost-saver')
  })

  it('earns first-iam-grant once a role has been granted', () => {
    expect(checkAchievements(progress(), stats({ iamGrantsIssued: 1 }), 8)).toContain('first-iam-grant')
  })

  it('earns first-autoscale once autoscale has been configured', () => {
    expect(checkAchievements(progress(), stats({ autoscaleConfigured: 1 }), 8)).toContain('first-autoscale')
  })

  it('does not earn cloud-architect until every level is completed', () => {
    const p = progress({ 'basics-01': { completed: true }, 'basics-02': { completed: true } })
    expect(checkAchievements(p, stats(), 8)).not.toContain('cloud-architect')
  })

  it('earns cloud-architect once completed levels reach totalLevels', () => {
    const p = progress(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`level-${i}`, { completed: true }])))
    expect(checkAchievements(p, stats(), 8)).toContain('cloud-architect')
  })

  it('earns perfectionist once every level has 3 stars', () => {
    const p = progress(
      Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`level-${i}`, { completed: true, stars: 3 }])),
    )
    expect(checkAchievements(p, stats(), 8)).toContain('perfectionist')
  })

  it('does not earn perfectionist when only some levels have 3 stars', () => {
    const p = progress({
      'level-0': { completed: true, stars: 3 },
      'level-1': { completed: true, stars: 2 },
    })
    expect(checkAchievements(p, stats(), 8)).not.toContain('perfectionist')
  })

  it('defaults totalLevels to 8 when not provided', () => {
    const p = progress(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`level-${i}`, { completed: true }])))
    expect(checkAchievements(p, stats())).toContain('cloud-architect')
  })
})

describe('getAllAchievements', () => {
  it('returns 6 achievements with unique ids', () => {
    const all = getAllAchievements()
    expect(all).toHaveLength(6)
    expect(new Set(all.map((a) => a.id)).size).toBe(6)
  })

  it('every achievement has a non-empty title and description', () => {
    for (const achievement of getAllAchievements()) {
      expect(achievement.title.length).toBeGreaterThan(0)
      expect(achievement.description.length).toBeGreaterThan(0)
    }
  })
})
