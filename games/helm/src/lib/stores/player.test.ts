import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  recordCommandRun,
  setHasSeenOnboarding,
  setHelmView,
  saveToFile,
  loadFromFile,
} from './player'

const STORAGE_KEY = 'oh-my-helm-save'

const defaultSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { installsRun: 0, upgradesRun: 0, rollbacksRun: 0, uninstallsRun: 0 },
  hasSeenOnboarding: false,
  settings: { helmView: 'history' },
}

beforeEach(() => {
  localStorage.removeItem(STORAGE_KEY)
  playerSave.set(JSON.parse(JSON.stringify(defaultSave)))
})

describe('playerSave defaults', () => {
  it('starts with no progress, no achievements, and zero stats', () => {
    expect(get(playerSave)).toEqual(defaultSave)
  })
})

describe('updateLevelProgress', () => {
  it('stores a first-time completion as-is', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, bestCommands: 3, hintsUsed: 1 })
  })

  it('keeps the best stars seen across attempts', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('never downgrades stars on a worse retry', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
  })

  it('keeps the lowest bestCommands and hintsUsed seen', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 5, hintsUsed: 1 })
    updateLevelProgress('basics-01', { completed: true, stars: 2, bestCommands: 2, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(2)
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('keeps completed true once achieved, even if a later call reports false', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    updateLevelProgress('basics-01', { completed: false, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].completed).toBe(true)
  })

  it('recomputes totalScore as the sum of stars * 100 across all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('recordCommandRun', () => {
  it('increments installsRun on install', () => {
    recordCommandRun('install')
    expect(get(playerSave).stats.installsRun).toBe(1)
  })

  it('increments upgradesRun on upgrade', () => {
    recordCommandRun('upgrade')
    expect(get(playerSave).stats.upgradesRun).toBe(1)
  })

  it('increments rollbacksRun on rollback', () => {
    recordCommandRun('rollback')
    expect(get(playerSave).stats.rollbacksRun).toBe(1)
  })

  it('increments uninstallsRun on uninstall', () => {
    recordCommandRun('uninstall')
    expect(get(playerSave).stats.uninstallsRun).toBe(1)
  })

  it('does not touch stats for list or history', () => {
    recordCommandRun('list')
    recordCommandRun('history')
    expect(get(playerSave).stats).toEqual(defaultSave.stats)
  })

  it('accumulates across repeated calls', () => {
    recordCommandRun('install')
    recordCommandRun('install')
    recordCommandRun('install')
    expect(get(playerSave).stats.installsRun).toBe(3)
  })
})

describe('setHelmView', () => {
  it('switches the panel view mode', () => {
    setHelmView('lineage')
    expect(get(playerSave).settings.helmView).toBe('lineage')
  })

  it('switches back', () => {
    setHelmView('lineage')
    setHelmView('history')
    expect(get(playerSave).settings.helmView).toBe('history')
  })
})

describe('setHasSeenOnboarding', () => {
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

describe('saveToFile / loadFromFile', () => {
  it('round-trips the current playerSave through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    recordCommandRun('install')
    saveToFile()

    playerSave.set(JSON.parse(JSON.stringify(defaultSave)))
    loadFromFile()

    expect(get(playerSave).levels['basics-01'].stars).toBe(3)
    expect(get(playerSave).stats.installsRun).toBe(1)
  })

  it('keeps defaults when there is nothing saved yet', () => {
    loadFromFile()
    expect(get(playerSave)).toEqual(defaultSave)
  })

  it('keeps defaults when the saved data is corrupted JSON', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json')
    loadFromFile()
    expect(get(playerSave)).toEqual(defaultSave)
  })

  it('round-trips the panel view mode', () => {
    setHelmView('lineage')
    saveToFile()

    playerSave.set(JSON.parse(JSON.stringify(defaultSave)))
    loadFromFile()

    expect(get(playerSave).settings.helmView).toBe('lineage')
  })

  it('falls back to the default view mode when the saved one is not a real mode', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: { helmView: 'zapallo' } }))

    loadFromFile()

    expect(get(playerSave).settings.helmView).toBe('history')
  })

  it('falls back to the default view mode when settings is not an object', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: 'nope' }))

    loadFromFile()

    expect(get(playerSave).settings).toEqual({ helmView: 'history' })
  })

  it('fills in fields missing from a save written before they existed', () => {
    const legacy = { levels: { 'basics-01': { completed: true, stars: 2, hintsUsed: 0 } } }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy))

    loadFromFile()

    const p = get(playerSave)
    expect(p.levels['basics-01'].stars).toBe(2)
    expect(p.stats).toEqual(defaultSave.stats)
    expect(p.hasSeenOnboarding).toBe(false)
    expect(p.achievements).toEqual([])
    expect(p.settings).toEqual(defaultSave.settings)
  })
})
