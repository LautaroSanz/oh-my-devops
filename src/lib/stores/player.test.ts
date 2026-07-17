import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  recordInstanceCreated,
  recordInstanceStopped,
  recordIamGrantIssued,
  recordAutoscaleConfigured,
  setAchievements,
  setHasSeenOnboarding,
  saveToStorage,
  loadFromStorage,
} from './player'

const STORAGE_KEY = 'oh-my-cloud-save'

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('starts with no levels, no achievements, and zeroed stats', () => {
    const save = get(playerSave)
    expect(save.levels).toEqual({})
    expect(save.achievements).toEqual([])
    expect(save.totalScore).toBe(0)
    expect(save.stats).toEqual({
      instancesCreated: 0,
      instancesStopped: 0,
      iamGrantsIssued: 0,
      autoscaleConfigured: 0,
    })
    expect(save.hasSeenOnboarding).toBe(false)
  })
})

describe('updateLevelProgress', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('stores progress for a new level and recomputes totalScore', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 0 })

    const save = get(playerSave)
    expect(save.levels['basics-01']).toEqual({ completed: true, stars: 2, bestCommands: 3, hintsUsed: 0 })
    expect(save.totalScore).toBe(200)
  })

  it('keeps the best stars, best commands, and fewest hints across replays', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 4, hintsUsed: 1 })

    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
  })

  it('never demotes completed back to false', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })

    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })
})

describe('stat recorders', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('recordInstanceCreated increments instancesCreated only', () => {
    recordInstanceCreated()
    recordInstanceCreated()
    expect(get(playerSave).stats.instancesCreated).toBe(2)
    expect(get(playerSave).stats.instancesStopped).toBe(0)
  })

  it('recordInstanceStopped increments instancesStopped only', () => {
    recordInstanceStopped()
    expect(get(playerSave).stats.instancesStopped).toBe(1)
    expect(get(playerSave).stats.instancesCreated).toBe(0)
  })

  it('recordIamGrantIssued increments iamGrantsIssued only', () => {
    recordIamGrantIssued()
    expect(get(playerSave).stats.iamGrantsIssued).toBe(1)
  })

  it('recordAutoscaleConfigured increments autoscaleConfigured only', () => {
    recordAutoscaleConfigured()
    expect(get(playerSave).stats.autoscaleConfigured).toBe(1)
  })
})

describe('setAchievements', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('replaces the achievements list', () => {
    setAchievements(['first-instance'])
    expect(get(playerSave).achievements).toEqual(['first-instance'])

    setAchievements(['first-instance', 'cost-saver'])
    expect(get(playerSave).achievements).toEqual(['first-instance', 'cost-saver'])
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('sets the flag and persists it to localStorage', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)

    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).hasSeenOnboarding).toBe(true)
  })
})

describe('saveToStorage / loadFromStorage', () => {
  beforeEach(() => {
    localStorage.clear()
    resetPlayerSave()
  })

  it('round-trips the current save through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    recordInstanceCreated()
    saveToStorage()

    resetPlayerSave()
    expect(get(playerSave).levels).toEqual({})

    loadFromStorage()
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).stats.instancesCreated).toBe(1)
  })

  it('does nothing when there is no save in localStorage', () => {
    loadFromStorage()
    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 },
      hasSeenOnboarding: false,
    })
  })

  it('keeps current defaults when the stored value is corrupted JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    loadFromStorage()
    expect(get(playerSave).levels).toEqual({})
  })

  it('fills in missing fields from a save written before they existed', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ levels: { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } } }),
    )
    loadFromStorage()

    const save = get(playerSave)
    expect(save.levels['basics-01'].completed).toBe(true)
    expect(save.achievements).toEqual([])
    expect(save.stats).toEqual({ instancesCreated: 0, instancesStopped: 0, iamGrantsIssued: 0, autoscaleConfigured: 0 })
    expect(save.hasSeenOnboarding).toBe(false)
  })
})
