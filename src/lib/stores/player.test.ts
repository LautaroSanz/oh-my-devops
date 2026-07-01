import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { playerSave, setLearningMode, setHasSeenOnboarding, markConceptsSeen } from './player'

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
