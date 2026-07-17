import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementDigsRun,
  incrementPingsRun,
  incrementFwRulesChanged,
  setHasSeenOnboarding,
  saveToLocalStorage,
  loadFromLocalStorage,
} from './player'

const STORAGE_KEY = 'oh-my-networking-save'

function resetPlayerSave() {
  playerSave.set({
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
    hasSeenOnboarding: false,
  })
}

describe('player store', () => {
  beforeEach(() => {
    resetPlayerSave()
    localStorage.clear()
  })

  describe('updateLevelProgress', () => {
    it('stores a new level result', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
      expect(get(playerSave).levels['basics-01']).toEqual({
        completed: true,
        stars: 2,
        bestCommands: 3,
        hintsUsed: 1,
      })
    })

    it('keeps the best stars across repeated completions', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 5, hintsUsed: 2 })
      updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })

      const saved = get(playerSave).levels['basics-01']
      expect(saved.stars).toBe(3)
      expect(saved.bestCommands).toBe(2)
      expect(saved.hintsUsed).toBe(0)
    })

    it('never downgrades stars on a worse replay', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 3, bestCommands: 2, hintsUsed: 0 })
      updateLevelProgress('basics-01', { completed: true, stars: 1, bestCommands: 8, hintsUsed: 3 })

      expect(get(playerSave).levels['basics-01'].stars).toBe(3)
    })

    it('recomputes totalScore as 100 points per star across all levels', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
      updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 1 })

      expect(get(playerSave).totalScore).toBe(500)
    })
  })

  describe('stat increments', () => {
    it('increments digsRun', () => {
      incrementDigsRun()
      incrementDigsRun()
      expect(get(playerSave).stats.digsRun).toBe(2)
    })

    it('increments pingsRun', () => {
      incrementPingsRun()
      expect(get(playerSave).stats.pingsRun).toBe(1)
    })

    it('increments fwRulesChanged', () => {
      incrementFwRulesChanged()
      incrementFwRulesChanged()
      incrementFwRulesChanged()
      expect(get(playerSave).stats.fwRulesChanged).toBe(3)
    })
  })

  describe('onboarding flag', () => {
    it('defaults to false', () => {
      expect(get(playerSave).hasSeenOnboarding).toBe(false)
    })

    it('can be flipped to true and persists it to localStorage', () => {
      setHasSeenOnboarding(true)
      expect(get(playerSave).hasSeenOnboarding).toBe(true)

      const raw = localStorage.getItem(STORAGE_KEY)
      expect(raw).not.toBeNull()
      expect(JSON.parse(raw as string).hasSeenOnboarding).toBe(true)
    })
  })

  describe('save/load round-trip', () => {
    it('persists and restores the full save', () => {
      updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
      incrementDigsRun()
      setHasSeenOnboarding(true)
      saveToLocalStorage()

      resetPlayerSave()
      expect(get(playerSave).levels).toEqual({})

      loadFromLocalStorage()

      expect(get(playerSave).levels['basics-01'].stars).toBe(3)
      expect(get(playerSave).stats.digsRun).toBe(1)
      expect(get(playerSave).hasSeenOnboarding).toBe(true)
    })

    it('falls back to defaults when localStorage is empty', () => {
      localStorage.clear()
      loadFromLocalStorage()
      expect(get(playerSave)).toEqual({
        levels: {},
        achievements: [],
        totalScore: 0,
        stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
        hasSeenOnboarding: false,
      })
    })

    it('falls back to defaults when localStorage has corrupted JSON', () => {
      localStorage.setItem(STORAGE_KEY, '{not valid json')
      loadFromLocalStorage()
      expect(get(playerSave).levels).toEqual({})
    })
  })
})
