import { describe, it, expect } from 'vitest'
import { estimateHourlyCost, SIZE_COST_PER_HOUR, STORAGE_CLASS_COST_PER_HOUR } from './cost'
import type { CloudState } from './cloud'

function emptyState(overrides: Partial<CloudState> = {}): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null, ...overrides }
}

describe('estimateHourlyCost', () => {
  it('is zero for an empty state', () => {
    expect(estimateHourlyCost(emptyState())).toBe(0)
  })

  it('charges the size rate for a running instance', () => {
    const state = emptyState({
      instances: { web: { name: 'web', zone: 'us-east1', size: 'medium', status: 'running' } },
    })
    expect(estimateHourlyCost(state)).toBe(SIZE_COST_PER_HOUR.medium)
  })

  it('charges nothing for a stopped instance', () => {
    const state = emptyState({
      instances: { web: { name: 'web', zone: 'us-east1', size: 'large', status: 'stopped' } },
    })
    expect(estimateHourlyCost(state)).toBe(0)
  })

  it('charges the storage class rate for a bucket', () => {
    const state = emptyState({
      buckets: { data: { name: 'data', region: 'us-east1', storageClass: 'nearline' } },
    })
    expect(estimateHourlyCost(state)).toBe(STORAGE_CLASS_COST_PER_HOUR.nearline)
  })

  it('treats a bucket with no storageClass as standard', () => {
    const state = emptyState({ buckets: { data: { name: 'data', region: 'us-east1' } } })
    expect(estimateHourlyCost(state)).toBe(STORAGE_CLASS_COST_PER_HOUR.standard)
  })

  it('sums cost across multiple instances and buckets', () => {
    const state = emptyState({
      instances: {
        api: { name: 'api', zone: 'us-east1', size: 'small', status: 'running' },
        worker: { name: 'worker', zone: 'us-east1', size: 'large', status: 'running' },
        idle: { name: 'idle', zone: 'us-east1', size: 'medium', status: 'stopped' },
      },
      buckets: {
        archive: { name: 'archive', region: 'us-east1', storageClass: 'archive' },
        logs: { name: 'logs', region: 'us-east1' },
      },
    })
    const expected =
      SIZE_COST_PER_HOUR.small + SIZE_COST_PER_HOUR.large + STORAGE_CLASS_COST_PER_HOUR.archive + STORAGE_CLASS_COST_PER_HOUR.standard
    expect(estimateHourlyCost(state)).toBeCloseTo(expected, 5)
  })

  it('rounds to 2 decimal places', () => {
    const state = emptyState({
      buckets: {
        a: { name: 'a', region: 'us-east1', storageClass: 'coldline' },
        b: { name: 'b', region: 'us-east1', storageClass: 'archive' },
      },
    })
    const cost = estimateHourlyCost(state)
    expect(cost).toBe(Math.round(cost * 100) / 100)
  })
})
