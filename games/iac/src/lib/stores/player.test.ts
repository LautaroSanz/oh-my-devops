import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementResourcesApplied,
  incrementDriftsFixed,
  incrementImportsUsed,
  incrementDestroysUsed,
  refreshAchievements,
  setHasSeenOnboarding,
  resetPlayerSave,
  savePlayerSave,
  loadPlayerSave,
  recordDailyActivity,
} from './player'

beforeEach(() => {
  resetPlayerSave()
  localStorage.clear()
})

describe('player store defaults', () => {
  it('stats default to zero', () => {
    expect(get(playerSave).stats).toEqual({
      resourcesApplied: 0,
      driftsFixed: 0,
      importsUsed: 0,
      destroysUsed: 0,
    })
  })

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('levels and achievements default to empty', () => {
    expect(get(playerSave).levels).toEqual({})
    expect(get(playerSave).achievements).toEqual([])
  })
})

describe('updateLevelProgress', () => {
  it('stores a new level result and updates totalScore', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })

    expect(get(playerSave).levels['basics-01']).toEqual({
      completed: true,
      stars: 2,
      bestCommands: 3,
      hintsUsed: 1,
    })
    expect(get(playerSave).totalScore).toBe(200)
  })

  it('keeps the best stars seen across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })

    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('keeps the lowest bestCommands and hintsUsed seen so far', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })

    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(2)
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('never sets completed back to false once true', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })

    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })
})

describe('stat incrementers', () => {
  it('incrementResourcesApplied adds to resourcesApplied only', () => {
    incrementResourcesApplied(2)
    expect(get(playerSave).stats).toEqual({
      resourcesApplied: 2,
      driftsFixed: 0,
      importsUsed: 0,
      destroysUsed: 0,
    })
  })

  it('incrementDriftsFixed adds to driftsFixed only', () => {
    incrementDriftsFixed(3)
    expect(get(playerSave).stats.driftsFixed).toBe(3)
  })

  it('incrementImportsUsed adds one to importsUsed', () => {
    incrementImportsUsed()
    incrementImportsUsed()
    expect(get(playerSave).stats.importsUsed).toBe(2)
  })

  it('incrementDestroysUsed adds one to destroysUsed', () => {
    incrementDestroysUsed()
    expect(get(playerSave).stats.destroysUsed).toBe(1)
  })

  it('increment functions ignore non-positive counts', () => {
    incrementResourcesApplied(0)
    incrementDriftsFixed(-1)
    expect(get(playerSave).stats.resourcesApplied).toBe(0)
    expect(get(playerSave).stats.driftsFixed).toBe(0)
  })
})

describe('refreshAchievements', () => {
  it('populates achievements based on current levels and stats', () => {
    incrementResourcesApplied(1)
    refreshAchievements(8)

    expect(get(playerSave).achievements).toContain('first-apply')
  })
})

describe('setHasSeenOnboarding', () => {
  it('sets the flag and persists it immediately', () => {
    setHasSeenOnboarding(true)

    expect(get(playerSave).hasSeenOnboarding).toBe(true)
    expect(localStorage.getItem('oh-my-iac-save')).not.toBeNull()
  })
})

describe('savePlayerSave / loadPlayerSave', () => {
  it('round-trips the current state through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 1, hintsUsed: 0 })
    savePlayerSave()
    resetPlayerSave()

    loadPlayerSave()

    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('fills in defaults for fields missing from an older save', () => {
    localStorage.setItem('oh-my-iac-save', JSON.stringify({ levels: {}, stats: { resourcesApplied: 5 } }))

    loadPlayerSave()

    expect(get(playerSave).hasSeenOnboarding).toBe(false)
    expect(get(playerSave).achievements).toEqual([])
    expect(get(playerSave).stats.resourcesApplied).toBe(5)
    expect(get(playerSave).stats.destroysUsed).toBe(0)
  })

  it('keeps defaults when localStorage has no save', () => {
    loadPlayerSave()

    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { resourcesApplied: 0, driftsFixed: 0, importsUsed: 0, destroysUsed: 0 },
      hasSeenOnboarding: false,
      streak: { current: 0, longest: 0, lastActiveDate: null },
    })
  })

  it('keeps defaults when localStorage has corrupted JSON', () => {
    localStorage.setItem('oh-my-iac-save', 'not json{')

    loadPlayerSave()

    expect(get(playerSave).levels).toEqual({})
  })
})

describe('daily streak', () => {
  it('starts at 1, does not double-count same day, increments consecutive, resets after gap', () => {
    recordDailyActivity(new Date('2026-01-01T10:00:00'))
    expect(get(playerSave).streak).toEqual({ current: 1, longest: 1, lastActiveDate: '2026-01-01' })

    recordDailyActivity(new Date('2026-01-01T20:00:00'))
    expect(get(playerSave).streak.current).toBe(1)

    recordDailyActivity(new Date('2026-01-02T10:00:00'))
    expect(get(playerSave).streak.current).toBe(2)
    expect(get(playerSave).streak.longest).toBe(2)

    recordDailyActivity(new Date('2026-01-05T10:00:00'))
    expect(get(playerSave).streak.current).toBe(1)
    expect(get(playerSave).streak.longest).toBe(2)
  })

  it('a completed level feeds the streak', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).streak.current).toBe(1)
  })
})
