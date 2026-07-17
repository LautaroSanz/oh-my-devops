import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  updateLevelProgress,
  incrementFilesRead,
  incrementPermissionsChanged,
  incrementProcessesKilled,
  incrementEnvVarsSet,
  setHasSeenOnboarding,
  saveToStorage,
  loadFromStorage,
} from './player'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
    clear: () => {
      store.clear()
    },
    key: () => null,
    get length() {
      return store.size
    },
  } as Storage
}

function resetPlayerSave(): void {
  playerSave.set({
    levels: {},
    totalScore: 0,
    stats: { filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0 },
    hasSeenOnboarding: false,
  })
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage())
  resetPlayerSave()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('updateLevelProgress', () => {
  it('stores a new level progress entry', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 2, hintsUsed: 1 })
  })

  it('keeps the best stars across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 2, hintsUsed: 1 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 2 })
    expect(get(playerSave).levels['basics-01'].stars).toBe(2)
  })

  it('keeps the lowest hintsUsed across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 3 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0 })
    expect(get(playerSave).levels['basics-01'].hintsUsed).toBe(0)
  })

  it('keeps the lowest bestCommands across repeated completions', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 10 })
    updateLevelProgress('basics-01', { completed: true, stars: 1, hintsUsed: 0, bestCommands: 4 })
    expect(get(playerSave).levels['basics-01'].bestCommands).toBe(4)
  })

  it('recomputes totalScore from stars across all levels', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    updateLevelProgress('basics-02', { completed: true, stars: 2, hintsUsed: 0 })
    expect(get(playerSave).totalScore).toBe(500)
  })
})

describe('stat incrementers', () => {
  it('incrementFilesRead increases stats.filesRead by 1', () => {
    incrementFilesRead()
    incrementFilesRead()
    expect(get(playerSave).stats.filesRead).toBe(2)
  })

  it('incrementPermissionsChanged increases stats.permissionsChanged by 1', () => {
    incrementPermissionsChanged()
    expect(get(playerSave).stats.permissionsChanged).toBe(1)
  })

  it('incrementProcessesKilled increases stats.processesKilled by 1', () => {
    incrementProcessesKilled()
    expect(get(playerSave).stats.processesKilled).toBe(1)
  })

  it('incrementEnvVarsSet increases stats.envVarsSet by 1', () => {
    incrementEnvVarsSet()
    expect(get(playerSave).stats.envVarsSet).toBe(1)
  })
})

describe('setHasSeenOnboarding', () => {
  it('updates the flag and persists immediately', () => {
    setHasSeenOnboarding(true)
    expect(get(playerSave).hasSeenOnboarding).toBe(true)
    expect(localStorage.getItem('oh-my-linux-save')).not.toBeNull()
  })
})

describe('saveToStorage / loadFromStorage', () => {
  it('round-trips the current save through localStorage', () => {
    updateLevelProgress('basics-01', { completed: true, stars: 3, hintsUsed: 0 })
    saveToStorage()

    resetPlayerSave()
    loadFromStorage()

    expect(get(playerSave).levels['basics-01']).toEqual({ completed: true, stars: 3, hintsUsed: 0 })
  })

  it('does nothing when there is no saved data', () => {
    loadFromStorage()
    expect(get(playerSave).levels).toEqual({})
  })

  it('falls back to defaults when the stored JSON is corrupted', () => {
    localStorage.setItem('oh-my-linux-save', '{not valid json')
    loadFromStorage()
    expect(get(playerSave).levels).toEqual({})
  })

  it('merges a partial saved object with defaults, filling missing stats', () => {
    localStorage.setItem('oh-my-linux-save', JSON.stringify({ hasSeenOnboarding: true }))
    loadFromStorage()

    const saved = get(playerSave)
    expect(saved.hasSeenOnboarding).toBe(true)
    expect(saved.stats).toEqual({ filesRead: 0, permissionsChanged: 0, processesKilled: 0, envVarsSet: 0 })
  })
})
