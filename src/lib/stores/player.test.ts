import { describe, it, expect, beforeEach, afterEach } from 'vitest'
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

describe('loadFromFile — legacy save migration', () => {
  afterEach(() => {
    localStorage.removeItem('oh-my-kube-save')
  })

  it('fills in fields missing from a save written before they existed', async () => {
    // Earlier tests trigger fire-and-forget saveToFile() calls (via setLearningMode
    // etc.) that write to localStorage asynchronously. Yield once so any write still
    // in flight from a prior test settles before this test seeds its own fixture —
    // otherwise that stale write can land after ours and clobber it.
    await new Promise((resolve) => setTimeout(resolve, 0))

    const legacy = {
      levels: {},
      achievements: [],
      totalScore: 0,
      stats: { totalPodsCreated: 5 },
      settings: { theme: 'light', fontSize: 16, locale: 'en' },
    }
    localStorage.setItem('oh-my-kube-save', JSON.stringify(legacy))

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
