import { describe, it, expect } from 'vitest'
import { currentTime, tickIfMutating, formatElapsed, TICK_SECONDS } from './time'
import type { HelmState } from './releases'

function emptyState(overrides: Partial<HelmState> = {}): HelmState {
  return { releases: {}, availableCharts: {}, ...overrides }
}

describe('currentTime', () => {
  it('returns 0 when state.time is undefined', () => {
    expect(currentTime(emptyState())).toBe(0)
  })

  it('returns the stored value otherwise', () => {
    expect(currentTime(emptyState({ time: 120 }))).toBe(120)
  })
})

describe('tickIfMutating', () => {
  const mutating = ['install', 'upgrade', 'rollback', 'uninstall'] as const
  const readOnly = ['list', 'history', 'repoAdd', 'repoList', 'repoRemove'] as const

  for (const verb of mutating) {
    it(`advances time by TICK_SECONDS for "${verb}"`, () => {
      const state = emptyState({ time: 60 })
      const result = tickIfMutating(state, verb)
      expect(result.time).toBe(60 + TICK_SECONDS)
    })
  }

  for (const verb of readOnly) {
    it(`leaves time unchanged for "${verb}"`, () => {
      const state = emptyState({ time: 60 })
      const result = tickIfMutating(state, verb)
      expect(result.time).toBe(60)
    })
  }

  it('defaults an undefined time to 0 before ticking', () => {
    const result = tickIfMutating(emptyState(), 'install')
    expect(result.time).toBe(TICK_SECONDS)
  })

  it('never mutates the input state', () => {
    const state = emptyState({ time: 0 })
    tickIfMutating(state, 'install')
    expect(state.time).toBe(0)
  })

  it('returns the exact same reference for a read-only verb (no allocation needed)', () => {
    const state = emptyState({ time: 0 })
    const result = tickIfMutating(state, 'list')
    expect(result).toBe(state)
  })
})

describe('formatElapsed', () => {
  it('renders 0 as "0s"', () => {
    expect(formatElapsed(0)).toBe('0s')
  })

  it('renders negative or missing elapsed time as "0s" (never a negative display)', () => {
    expect(formatElapsed(-30)).toBe('0s')
  })

  it('renders sub-minute values in seconds', () => {
    expect(formatElapsed(45)).toBe('45s')
  })

  it('renders whole minutes without a seconds remainder', () => {
    expect(formatElapsed(60)).toBe('1m')
    expect(formatElapsed(180)).toBe('3m')
  })

  it('renders whole hours once past 60 minutes', () => {
    expect(formatElapsed(3600)).toBe('1h')
    expect(formatElapsed(7200)).toBe('2h')
  })
})
