import { describe, it, expect } from 'vitest'
import { calculateScore } from '../game/scoring'
import { checkAchievements, checkCurrentAchievements, getAllAchievements } from './achievements'
import type { Level } from '../game/objectives'
import { createClusterState } from '../engine/simulator'
import { getAllLevels } from '../game/levelManager'

describe('calculateScore', () => {
  const level: Level = {
    id: 'test',
    title: 'Test',
    description: '',
    category: 'basics',
    difficulty: 1,
    initialState: createClusterState(),
    objectives: [{ description: 'do thing', check: { type: 'namespaceExists', name: 'x' } }],
    hints: ['hint1', 'hint2'],
    maxCommands: 5,
    timeLimit: 60,
    unlocks: [],
    concepts: [],
  }

  it('gives 1 star for just completing', () => {
    const { stars, score } = calculateScore(level, 2, 10, 120)
    expect(stars).toBe(1)
    expect(score).toBeGreaterThan(0)
  })

  it('gives 2 stars for no hints', () => {
    const { stars } = calculateScore(level, 0, 10, 120)
    expect(stars).toBe(2)
  })

  it('gives 3 stars for no hints + under maxCommands', () => {
    const { stars } = calculateScore(level, 0, 3, 120)
    expect(stars).toBe(3)
  })

  it('applies time bonus when under timeLimit', () => {
    const fast = calculateScore(level, 0, 3, 30)
    const slow = calculateScore(level, 0, 3, 90)
    expect(fast.score).toBeGreaterThan(slow.score)
  })

  it('base score includes difficulty bonus', () => {
    const easyLevel: Level = { ...level, difficulty: 1 }
    const hardLevel: Level = { ...level, difficulty: 3 }
    const easy = calculateScore(easyLevel, 0, 3, 30)
    const hard = calculateScore(hardLevel, 0, 3, 30)
    expect(hard.score).toBeGreaterThan(easy.score)
  })

  it('no hints multiplier raises score vs hints used', () => {
    const withHints = calculateScore(level, 1, 10, 120)
    const noHints = calculateScore(level, 0, 10, 120)
    expect(noHints.score).toBeGreaterThan(withHints.score)
  })
})

describe('checkAchievements', () => {
  it('awards "first-pod" when at least one pod has been created', () => {
    const progress = { 'basics-03': { completed: true, stars: 1, hintsUsed: 0 } }
    const stats = {
      totalPodsCreated: 1,
      totalNamespacesUsed: 1,
      maxReplicasScaled: 1,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toContain('first-pod')
  })

  it('awards "cluster-admin" when all levels completed', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 30; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    const stats = {
      totalPodsCreated: 100,
      totalNamespacesUsed: 5,
      maxReplicasScaled: 10,
      totalApplyUsed: 10,
      totalSandboxResources: 20,
    }
    const achievements = checkAchievements(progress, stats, 30)
    expect(achievements).toContain('cluster-admin')
  })

  it('does not award "cluster-admin" when not all levels completed', () => {
    const progress = { 'level-1': { completed: true, stars: 3, hintsUsed: 0 } }
    const stats = {
      totalPodsCreated: 1,
      totalNamespacesUsed: 1,
      maxReplicasScaled: 1,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats, 30)
    expect(achievements).not.toContain('cluster-admin')
  })

  it('regression: does not award "cluster-admin"/"perfectionist" for the original 30 levels alone, when called through checkCurrentAchievements the way Achievements.svelte calls it', () => {
    // Achievements.svelte calls checkCurrentAchievements($playerSave.levels, $playerSave.stats),
    // which internally sources the real level count from getAllLevels().length — no hardcoded
    // totalLevels. This simulates a player who completed every level EXCEPT the new "advanced"
    // category (10 levels), which must NOT be enough to unlock "complete all levels" now that
    // there are 40 real levels.
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    const allLevels = getAllLevels()
    for (const level of allLevels) {
      if (level.category === 'advanced') continue
      progress[level.id] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    const stats = {
      totalPodsCreated: 100,
      totalNamespacesUsed: 5,
      maxReplicasScaled: 10,
      totalApplyUsed: 10,
      totalSandboxResources: 20,
    }
    const achievements = checkCurrentAchievements(progress, stats)
    expect(achievements).not.toContain('cluster-admin')
    expect(achievements).not.toContain('perfectionist')
  })

  it('regression: awards "cluster-admin"/"perfectionist" once every real, current level (including "advanced") is completed with 3 stars, via checkCurrentAchievements', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    const allLevels = getAllLevels()
    for (const level of allLevels) {
      progress[level.id] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    const stats = {
      totalPodsCreated: 100,
      totalNamespacesUsed: 5,
      maxReplicasScaled: 10,
      totalApplyUsed: 10,
      totalSandboxResources: 20,
    }
    const achievements = checkCurrentAchievements(progress, stats)
    expect(achievements).toContain('cluster-admin')
    expect(achievements).toContain('perfectionist')
  })

  it('awards "namespace-navigator" when 3+ namespaces used', () => {
    const progress = {}
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 3,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toContain('namespace-navigator')
  })

  it('awards "scale-master" when max replicas scaled >= 10', () => {
    const progress = {}
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 10,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toContain('scale-master')
  })

  it('awards "sandbox-explorer" when 20+ sandbox resources created', () => {
    const progress = {}
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 20,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toContain('sandbox-explorer')
  })

  it('awards "yaml-warrior" when kubectl apply used in 10+ levels', () => {
    const progress = {}
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 10,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toContain('yaml-warrior')
  })

  it('awards "speed-runner" when 10+ levels completed under their time limit', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number; underTimeLimit?: boolean }> = {}
    for (let i = 1; i <= 10; i++) {
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0, underTimeLimit: true }
    }
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toContain('speed-runner')
  })

  it('does not award "speed-runner" from completions that were not under the time limit', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number; bestTime?: number; underTimeLimit?: boolean }> = {}
    for (let i = 1; i <= 10; i++) {
      // bestTime is populated on every completion regardless of time limit —
      // the achievement must key off underTimeLimit, not bestTime presence.
      progress[`level-${i}`] = { completed: true, stars: 1, hintsUsed: 0, bestTime: 999, underTimeLimit: false }
    }
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).not.toContain('speed-runner')
  })

  it('awards "no-hints-needed" for completing the "advanced" category without hints', () => {
    // The "advanced" category (added alongside 10 new levels) was missing from the
    // hardcoded categories list in the "no-hints-needed" check, so it could never be
    // satisfied by finishing "advanced" levels. Verify it now can be.
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 5; i++) {
      progress[`advanced-0${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toContain('no-hints-needed')
  })

  it('does not award "no-hints-needed" when "advanced" levels used hints', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 5; i++) {
      progress[`advanced-0${i}`] = { completed: true, stars: 1, hintsUsed: 1 }
    }
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).not.toContain('no-hints-needed')
  })

  it('returns empty array when no achievements unlocked', () => {
    const progress = {}
    const stats = {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    }
    const achievements = checkAchievements(progress, stats)
    expect(achievements).toHaveLength(0)
  })
})

describe('getAllAchievements', () => {
  it('returns exactly 10 achievements', () => {
    const all = getAllAchievements()
    expect(all).toHaveLength(10)
  })

  it('every achievement has id, title, description, and check function', () => {
    const all = getAllAchievements()
    for (const a of all) {
      expect(typeof a.id).toBe('string')
      expect(typeof a.title).toBe('string')
      expect(typeof a.description).toBe('string')
      expect(typeof a.check).toBe('function')
    }
  })

  it('achievement ids are unique', () => {
    const all = getAllAchievements()
    const ids = all.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
