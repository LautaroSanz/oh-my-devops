// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementStat,
  setHasSeenOnboarding,
  refreshAchievements,
  saveToStorage,
  loadFromStorage,
} from './player'

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(resetPlayerSave)

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('stats default to all zeros', () => {
    expect(get(playerSave).stats).toEqual({
      commitsCreated: 0,
      branchesCreated: 0,
      mergesRun: 0,
      checkoutsRun: 0,
    })
  })
})

describe('updateLevelProgress', () => {
  beforeEach(resetPlayerSave)

  it('stores a new level result', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
  })

  it('keeps the best stars across repeated attempts', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('keeps the fewest hints used across repeated attempts', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('keeps the lowest bestCommands seen', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 10 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 4 })
    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(4)
  })

  it('recomputes totalScore from all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 0 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('incrementStat', () => {
  beforeEach(resetPlayerSave)

  it('increments the given stat by 1 by default', () => {
    incrementStat('commitsCreated')
    expect(get(playerSave).stats.commitsCreated).toBe(1)
  })

  it('increments by a custom amount', () => {
    incrementStat('mergesRun', 3)
    expect(get(playerSave).stats.mergesRun).toBe(3)
  })

  it('does not affect other stats', () => {
    incrementStat('branchesCreated')
    expect(get(playerSave).stats.checkoutsRun).toBe(0)
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(resetPlayerSave)

  it('sets the flag to true', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })

  it('sets the flag to false', () => {
    setHasSeenOnboarding(true)
    setHasSeenOnboarding(false)
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })
})

describe('refreshAchievements', () => {
  beforeEach(resetPlayerSave)

  it('recomputes achievements from current levels and stats', () => {
    incrementStat('commitsCreated')
    refreshAchievements(8)
    expect(get(playerSave).achievements).toContain('first-commit')
  })
})

describe('saveToStorage / loadFromStorage', () => {
  beforeEach(resetPlayerSave)
  afterEach(() => {
    localStorage.removeItem('oh-my-git-save')
  })

  it('round-trips the current save through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    incrementStat('commitsCreated')
    saveToStorage()

    resetPlayerSave()
    loadFromStorage()

    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).stats.commitsCreated).toBe(1)
  })

  it('fills in fields missing from a save written before they existed', () => {
    const legacy = { levels: {}, achievements: [], totalScore: 0 }
    localStorage.setItem('oh-my-git-save', JSON.stringify(legacy))

    loadFromStorage()

    expect(get(playerSave).hasSeenOnboarding).toBe(false)
    expect(get(playerSave).stats).toEqual({
      commitsCreated: 0,
      branchesCreated: 0,
      mergesRun: 0,
      checkoutsRun: 0,
    })
  })

  it('does nothing when there is no saved data', () => {
    loadFromStorage()
    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 },
      hasSeenOnboarding: false,
    })
  })

  it('ignores corrupted localStorage data and keeps current state', () => {
    localStorage.setItem('oh-my-git-save', '{not valid json')
    incrementStat('mergesRun')
    loadFromStorage()
    expect(get(playerSave).stats.mergesRun).toBe(1)
  })
})
