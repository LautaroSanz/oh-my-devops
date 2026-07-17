import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementAlertsCreated,
  incrementAlertsAcked,
  incrementMetricsChecked,
  setHasSeenOnboarding,
  loadProgress,
} from './player'

const SAVE_KEY = 'oh-my-monitoring-save'

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store defaults', () => {
  beforeEach(resetPlayerSave)

  it('starts with no levels, no achievements, zero score and zero stats', () => {
    const p = get(playerSave)
    expect(p.levels).toEqual({})
    expect(p.achievements).toEqual([])
    expect(p.totalScore).toBe(0)
    expect(p.stats).toEqual({ alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 })
  })

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })
})

describe('updateLevelProgress', () => {
  beforeEach(resetPlayerSave)

  it('stores progress for a new level and recomputes totalScore', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    const p = get(playerSave)
    expect(p.levels['basics-01']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
    expect(p.totalScore).toBe(200)
  })

  it('keeps the best stars and lowest hintsUsed across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })

    const p = get(playerSave)
    expect(p.levels['basics-01'].stars).toBe(3)
    expect(p.levels['basics-01'].hintsUsed).toBe(0)
    expect(p.totalScore).toBe(300)
  })

  it('does not unlock "first-alert" from level progress alone', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).achievements).not.toContain('first-alert')
  })
})

describe('stat increments', () => {
  beforeEach(resetPlayerSave)

  it('incrementAlertsCreated increases the stat and unlocks "first-alert"', () => {
    incrementAlertsCreated()
    const p = get(playerSave)
    expect(p.stats.alertsCreated).toBe(1)
    expect(p.achievements).toContain('first-alert')
  })

  it('incrementAlertsAcked increases the stat and unlocks "first-ack"', () => {
    incrementAlertsAcked()
    const p = get(playerSave)
    expect(p.stats.alertsAcked).toBe(1)
    expect(p.achievements).toContain('first-ack')
  })

  it('incrementMetricsChecked increases the stat without unlocking "metric-watcher" too early', () => {
    for (let i = 0; i < 5; i++) incrementMetricsChecked()
    const p = get(playerSave)
    expect(p.stats.metricsChecked).toBe(5)
    expect(p.achievements).not.toContain('metric-watcher')
  })

  it('unlocks "metric-watcher" at the 10th metrics check', () => {
    for (let i = 0; i < 10; i++) incrementMetricsChecked()
    expect(get(playerSave).achievements).toContain('metric-watcher')
  })
})

describe('setHasSeenOnboarding', () => {
  beforeEach(resetPlayerSave)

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
  beforeEach(() => {
    resetPlayerSave()
    localStorage.removeItem(SAVE_KEY)
  })

  afterEach(() => {
    localStorage.removeItem(SAVE_KEY)
  })

  it('round-trips the current save through localStorage', () => {
    incrementAlertsCreated()
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })

    resetPlayerSave()
    loadProgress()

    const p = get(playerSave)
    expect(p.stats.alertsCreated).toBe(1)
    expect(p.levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
  })

  it('keeps defaults when there is nothing saved yet', () => {
    loadProgress()
    expect(get(playerSave)).toEqual({
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { alertsCreated: 0, alertsAcked: 0, metricsChecked: 0 },
      hasSeenOnboarding: false,
    })
  })

  it('falls back to defaults when the saved data is corrupted', () => {
    localStorage.setItem(SAVE_KEY, '{not valid json')
    loadProgress()
    expect(get(playerSave).levels).toEqual({})
  })

  it('fills in missing fields from a save written before they existed', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ levels: {}, stats: { alertsCreated: 3 } }))
    loadProgress()
    const p = get(playerSave)
    expect(p.stats.alertsCreated).toBe(3)
    expect(p.stats.alertsAcked).toBe(0)
    expect(p.hasSeenOnboarding).toBe(false)
  })
})
