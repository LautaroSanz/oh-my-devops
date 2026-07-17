import { describe, it, expect, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementStat,
  setHasSeenOnboarding,
  saveProgress,
  loadProgress,
} from './player'

const STORAGE_KEY = 'oh-my-docker-save'

describe('player store defaults', () => {
  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('stats default to zero', () => {
    expect(get(playerSave).stats).toEqual({
      imagesBuilt: 0,
      containersRun: 0,
      composeUpCount: 0,
      volumesCreated: 0,
    })
  })

  it('levels default to an empty object', () => {
    expect(get(playerSave).levels).toEqual({})
  })
})

describe('updateLevelProgress', () => {
  it('stores a new level completion', () => {
    updateLevelProgress('test-level-1', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).levels['test-level-1']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
  })

  it('keeps the best stars and fewest hints across repeated completions', () => {
    updateLevelProgress('test-level-2', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('test-level-2', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).levels['test-level-2']).toMatchObject({ stars: 3, hintsUsed: 0 })
  })

  it('keeps the best (lowest) bestCommands across repeated completions', () => {
    updateLevelProgress('test-level-3', { completed: true, stars: 2, hintsUsed: 0, bestCommands: 5 })
    updateLevelProgress('test-level-3', { completed: true, stars: 2, hintsUsed: 0, bestCommands: 3 })
    expect(get(playerSave).levels['test-level-3'].bestCommands).toBe(3)
  })

  it('recomputes totalScore from stars across all levels', () => {
    playerSave.update((p) => ({ ...p, levels: {} }))
    updateLevelProgress('a', { completed: true, stars: 2, hintsUsed: 0 })
    updateLevelProgress('b', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('incrementStat', () => {
  it('increments the given stat by 1', () => {
    playerSave.update((p) => ({ ...p, stats: { ...p.stats, containersRun: 0 } }))
    incrementStat('containersRun')
    incrementStat('containersRun')
    expect(get(playerSave).stats.containersRun).toBe(2)
  })

  it('does not affect other stats', () => {
    playerSave.update((p) => ({
      ...p,
      stats: { imagesBuilt: 0, containersRun: 0, composeUpCount: 0, volumesCreated: 0 },
    }))
    incrementStat('imagesBuilt')
    expect(get(playerSave).stats.containersRun).toBe(0)
  })
})

describe('setHasSeenOnboarding', () => {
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

describe('saveProgress / loadProgress', () => {
  afterEach(() => {
    localStorage.removeItem(STORAGE_KEY)
  })

  it('round-trips the current state through localStorage', () => {
    playerSave.update((p) => ({ ...p, hasSeenOnboarding: true, stats: { ...p.stats, containersRun: 4 } }))
    saveProgress()

    playerSave.set({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { imagesBuilt: 0, containersRun: 0, composeUpCount: 0, volumesCreated: 0 },
      hasSeenOnboarding: false,
    })

    loadProgress()

    expect(get(playerSave).hasSeenOnboarding).toBe(true)
    expect(get(playerSave).stats.containersRun).toBe(4)
  })

  it('fills in fields missing from a save written before they existed', () => {
    const legacy = { levels: {}, achievements: [], totalScore: 0, stats: { containersRun: 5 } }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy))

    loadProgress()

    const p = get(playerSave)
    expect(p.hasSeenOnboarding).toBe(false)
    expect(p.stats.containersRun).toBe(5)
    expect(p.stats.imagesBuilt).toBe(0)
  })

  it('keeps the current state when localStorage is empty', () => {
    setHasSeenOnboarding(true)
    loadProgress()
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })

  it('keeps the current state when the stored JSON is corrupted', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    playerSave.update((p) => ({ ...p, hasSeenOnboarding: true }))
    loadProgress()
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })
})
