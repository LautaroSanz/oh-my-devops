import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { get } from 'svelte/store'
import {
  playerSave,
  setLearningMode,
  setHasSeenOnboarding,
  markConceptsSeen,
  loadFromFile,
  incrementPodsCreated,
  recordNamespaceUsed,
  recordMaxReplicas,
  incrementSandboxResources,
  updateLevelProgress,
  mergeWithDefaults,
  recordDailyActivity,
} from './player'

describe('player store defaults', () => {
  it('learningMode defaults to true', () => {
    expect(get(playerSave).settings.learningMode).toBe(true)
  })

  it('hasSeenOnboarding defaults to false', () => {
    expect(get(playerSave).hasSeenOnboarding).toBe(false)
  })

  it('seenConcepts defaults to an empty array', () => {
    expect(get(playerSave).seenConcepts).toEqual([])
  })
})

describe('setLearningMode', () => {
  it('updates settings.learningMode without touching other settings', () => {
    const before = get(playerSave).settings
    setLearningMode(false)
    const after = get(playerSave).settings
    expect(after.learningMode).toBe(false)
    expect(after.theme).toBe(before.theme)
    expect(after.fontSize).toBe(before.fontSize)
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

describe('markConceptsSeen', () => {
  beforeEach(() => {
    playerSave.update((p) => ({ ...p, seenConcepts: [] }))
  })

  it('appends new concept ids', () => {
    markConceptsSeen(['pod', 'namespace'])
    expect(get(playerSave).seenConcepts).toEqual(['pod', 'namespace'])
  })

  it('does not duplicate ids already seen', () => {
    markConceptsSeen(['pod'])
    markConceptsSeen(['pod', 'deployment'])
    expect(get(playerSave).seenConcepts).toEqual(['pod', 'deployment'])
  })
})

describe('incrementPodsCreated', () => {
  beforeEach(() => {
    playerSave.update((p) => ({ ...p, stats: { ...p.stats, totalPodsCreated: 0 } }))
  })

  it('adds the given count to totalPodsCreated', () => {
    incrementPodsCreated(2)
    expect(get(playerSave).stats.totalPodsCreated).toBe(2)
    incrementPodsCreated(1)
    expect(get(playerSave).stats.totalPodsCreated).toBe(3)
  })

  it('ignores a zero or negative count', () => {
    incrementPodsCreated(0)
    incrementPodsCreated(-5)
    expect(get(playerSave).stats.totalPodsCreated).toBe(0)
  })
})

describe('recordNamespaceUsed', () => {
  beforeEach(() => {
    playerSave.update((p) => ({ ...p, stats: { ...p.stats, totalNamespacesUsed: 0 } }))
  })

  it('increments totalNamespacesUsed by 1', () => {
    recordNamespaceUsed()
    expect(get(playerSave).stats.totalNamespacesUsed).toBe(1)
    recordNamespaceUsed()
    expect(get(playerSave).stats.totalNamespacesUsed).toBe(2)
  })
})

describe('recordMaxReplicas', () => {
  beforeEach(() => {
    playerSave.update((p) => ({ ...p, stats: { ...p.stats, maxReplicasScaled: 0 } }))
  })

  it('keeps the highest value seen', () => {
    recordMaxReplicas(5)
    expect(get(playerSave).stats.maxReplicasScaled).toBe(5)
    recordMaxReplicas(3)
    expect(get(playerSave).stats.maxReplicasScaled).toBe(5)
    recordMaxReplicas(10)
    expect(get(playerSave).stats.maxReplicasScaled).toBe(10)
  })
})

describe('incrementSandboxResources', () => {
  beforeEach(() => {
    playerSave.update((p) => ({ ...p, stats: { ...p.stats, totalSandboxResources: 0 } }))
  })

  it('adds the given count to totalSandboxResources', () => {
    incrementSandboxResources(3)
    expect(get(playerSave).stats.totalSandboxResources).toBe(3)
    incrementSandboxResources(2)
    expect(get(playerSave).stats.totalSandboxResources).toBe(5)
  })

  it('ignores a zero or negative count', () => {
    incrementSandboxResources(0)
    incrementSandboxResources(-5)
    expect(get(playerSave).stats.totalSandboxResources).toBe(0)
  })
})

describe('updateLevelProgress — underTimeLimit merge', () => {
  beforeEach(() => {
    playerSave.update((p) => ({ ...p, levels: {} }))
  })

  it('keeps underTimeLimit true once achieved even if a later completion is not', () => {
    updateLevelProgress('lvl-1', { completed: true, stars: 1, hintsUsed: 0, underTimeLimit: true })
    updateLevelProgress('lvl-1', { completed: true, stars: 2, hintsUsed: 0, underTimeLimit: false })
    expect(get(playerSave).levels['lvl-1'].underTimeLimit).toBe(true)
  })

  it('stays false when no completion has been under the time limit', () => {
    updateLevelProgress('lvl-2', { completed: true, stars: 1, hintsUsed: 0, underTimeLimit: false })
    expect(get(playerSave).levels['lvl-2'].underTimeLimit).toBe(false)
  })
})

describe('mergeWithDefaults — malformed / corrupted save data', () => {
  // Pure-function tests: no localStorage, no async loadFromFile() round trip.
  // (loadFromFile()'s fire-and-forget saveToFile() calls elsewhere in this
  // suite write to a shared jsdom localStorage on their own schedule, so
  // asserting on that key here would be racy — see the "legacy save
  // migration" tests below for the one end-to-end example of that path.)

  it('falls back to an empty levels object when "levels" is explicitly null', () => {
    const p = mergeWithDefaults({ levels: null })

    expect(p.levels).toEqual({})
    // The exact crash from the reviewed bug: getUnlockedLevels/checkAchievements
    // call Object.entries/Object.keys on progress — must not throw.
    expect(() => Object.entries(p.levels)).not.toThrow()
  })

  it('drops individual level entries with the wrong shape instead of crashing', () => {
    const p = mergeWithDefaults({
      levels: {
        'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
        'basics-02': 'not-an-object',
        'basics-03': { completed: 'yes', stars: 1, hintsUsed: 0 },
      },
    })

    expect(p.levels['basics-01']).toEqual({ completed: true, stars: 1, hintsUsed: 0 })
    expect(p.levels['basics-02']).toBeUndefined()
    expect(p.levels['basics-03']).toBeUndefined()
  })

  it('ignores a non-array "achievements" field and falls back to an empty array', () => {
    expect(mergeWithDefaults({ achievements: 'first-pod' }).achievements).toEqual([])
  })

  it('ignores non-numeric stats fields and falls back to defaults', () => {
    const p = mergeWithDefaults({ stats: { totalPodsCreated: 'lots', totalNamespacesUsed: 2 } })

    expect(p.stats.totalPodsCreated).toBe(0)
    expect(p.stats.totalNamespacesUsed).toBe(2)
  })

  it('ignores an invalid settings.theme value and falls back to the default', () => {
    expect(mergeWithDefaults({ settings: { theme: 'rainbow' } }).settings.theme).toBe('dark')
  })

  it('falls back to defaults entirely when the save is a JSON array', () => {
    const p = mergeWithDefaults([1, 2, 3])

    expect(p.levels).toEqual({})
    expect(p.achievements).toEqual([])
  })

  it('falls back to defaults entirely when the save is null', () => {
    const p = mergeWithDefaults(null)

    expect(p.levels).toEqual({})
    expect(p.settings.learningMode).toBe(true)
    expect(p.hasSeenOnboarding).toBe(false)
  })
})

describe('loadFromFile — legacy save migration', () => {
  afterEach(() => {
    // Restores Storage.prototype.getItem to its real implementation so the stub
    // below can never leak into other tests/files.
    vi.restoreAllMocks()
  })

  it('fills in fields missing from a save written before they existed', async () => {
    const legacy = {
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { totalPodsCreated: 5 },
      settings: { theme: 'light', fontSize: 16, locale: 'en' },
    }

    // Earlier tests trigger fire-and-forget saveToFile() calls (via setLearningMode
    // etc.) whose dynamic import() of '@tauri-apps/plugin-fs' can still be pending,
    // meaning their fallback `localStorage.setItem('oh-my-kube-save', ...)` write can
    // land at an arbitrary, unpredictable point — including during or after this
    // test. Rather than trying to out-wait that race, sidestep it: stub the exact
    // read loadFromFile()'s catch-path performs so it deterministically sees this
    // test's fixture no matter what a dangling write does to the real localStorage
    // concurrently. Falling through to `null` for any other key is fine here since
    // loadFromFile() only ever reads the 'oh-my-kube-save' key.
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) =>
      key === 'oh-my-kube-save' ? JSON.stringify(legacy) : null,
    )

    await loadFromFile()

    const p = get(playerSave)
    expect(p.settings.learningMode).toBe(true)
    expect(p.settings.theme).toBe('light')
    expect(p.hasSeenOnboarding).toBe(false)
    expect(p.seenConcepts).toEqual([])
    expect(p.stats.totalPodsCreated).toBe(5)
    expect(p.stats.totalApplyUsed).toBe(0)
  })
})

describe('daily streak', () => {
  beforeEach(() => {
    playerSave.set(mergeWithDefaults({}))
  })

  it('starts a streak at 1 on first activity', () => {
    recordDailyActivity(new Date('2026-01-01T10:00:00'))
    expect(get(playerSave).streak).toEqual({
      current: 1,
      longest: 1,
      lastActiveDate: '2026-01-01',
    })
  })

  it('does not double-count the same day', () => {
    recordDailyActivity(new Date('2026-01-01T08:00:00'))
    recordDailyActivity(new Date('2026-01-01T20:00:00'))
    expect(get(playerSave).streak.current).toBe(1)
  })

  it('increments on consecutive days', () => {
    recordDailyActivity(new Date('2026-01-01T10:00:00'))
    recordDailyActivity(new Date('2026-01-02T10:00:00'))
    expect(get(playerSave).streak.current).toBe(2)
    expect(get(playerSave).streak.longest).toBe(2)
  })

  it('resets after a gap but keeps the longest', () => {
    recordDailyActivity(new Date('2026-01-01T10:00:00'))
    recordDailyActivity(new Date('2026-01-02T10:00:00'))
    recordDailyActivity(new Date('2026-01-05T10:00:00'))
    expect(get(playerSave).streak.current).toBe(1)
    expect(get(playerSave).streak.longest).toBe(2)
  })

  it('a completed level feeds the streak', () => {
    updateLevelProgress('basics-01', {
      completed: true,
      stars: 3,
      hintsUsed: 0,
    })
    expect(get(playerSave).streak.current).toBe(1)
  })
})
