import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementPipelinesTriggered,
  incrementApprovalsGranted,
  incrementRetriesUsed,
  incrementCancelsUsed,
  setHasSeenOnboarding,
  saveProgress,
  loadProgress,
} from './player'

const STORAGE_KEY = 'oh-my-pipeline-save'

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { pipelinesTriggered: 0, approvalsGranted: 0, retriesUsed: 0, cancelsUsed: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(resetPlayerSave)

  it('starts with no levels, no achievements, and zeroed stats', () => {
    const p = get(playerSave)
    expect(p.levels).toEqual({})
    expect(p.achievements).toEqual([])
    expect(p.totalScore).toBe(0)
    expect(p.stats).toEqual({ pipelinesTriggered: 0, approvalsGranted: 0, retriesUsed: 0, cancelsUsed: 0 })
    expect(p.hasSeenOnboarding).toBe(false)
  })
})

describe('updateLevelProgress', () => {
  beforeEach(resetPlayerSave)

  it('stores progress for a new level', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
  })

  it('recomputes totalScore as 100 per star across all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).totalScore).toBe(500)
  })

  it('merges with an existing entry, keeping the best result seen so far', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })

    const merged = get(playerSave).levels['basics-01']
    expect(merged.stars).toBe(3)
    expect(merged.bestCommands).toBe(2)
    expect(merged.hintsUsed).toBe(0)
  })

  it('keeps completed true once a level has ever been completed', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })
})

describe('stat incrementers', () => {
  beforeEach(resetPlayerSave)

  it('incrementPipelinesTriggered adds one to stats.pipelinesTriggered', () => {
    incrementPipelinesTriggered()
    incrementPipelinesTriggered()
    expect(get(playerSave).stats.pipelinesTriggered).toBe(2)
  })

  it('incrementApprovalsGranted adds one to stats.approvalsGranted', () => {
    incrementApprovalsGranted()
    expect(get(playerSave).stats.approvalsGranted).toBe(1)
  })

  it('incrementRetriesUsed adds one to stats.retriesUsed', () => {
    incrementRetriesUsed()
    expect(get(playerSave).stats.retriesUsed).toBe(1)
  })

  it('incrementCancelsUsed adds one to stats.cancelsUsed', () => {
    incrementCancelsUsed()
    expect(get(playerSave).stats.cancelsUsed).toBe(1)
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(resetPlayerSave)
  afterEach(() => localStorage.removeItem(STORAGE_KEY))

  it('sets the flag to true', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
  })

  it('sets the flag back to false', () => {
    setHasSeenOnboarding(true)
    setHasSeenOnboarding(false)
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })
})

describe('saveProgress / loadProgress', () => {
  beforeEach(resetPlayerSave)
  afterEach(() => localStorage.removeItem(STORAGE_KEY))

  it('round-trips the current state through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    saveProgress()

    resetPlayerSave()
    expect(get(playerSave).levels).toEqual({})

    loadProgress()
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
  })

  it('fills in defaults for fields missing from an older save', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ levels: {}, stats: { pipelinesTriggered: 4 } }))

    loadProgress()

    const p = get(playerSave)
    expect(p.stats.pipelinesTriggered).toBe(4)
    expect(p.stats.cancelsUsed).toBe(0)
    expect(p.hasSeenOnboarding).toBe(false)
    expect(p.achievements).toEqual([])
  })

  it('keeps the current state when localStorage is empty', () => {
    updateLevelProgress('basics-02', { completed: true, stars: 1, hintsUsed: 0 })
    loadProgress()
    expect(get(playerSave).levels['basics-02']).toBeDefined()
  })

  it('keeps the current state when localStorage holds corrupted JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    updateLevelProgress('basics-03', { completed: true, stars: 1, hintsUsed: 0 })

    loadProgress()

    expect(get(playerSave).levels['basics-03']).toBeDefined()
  })
})
