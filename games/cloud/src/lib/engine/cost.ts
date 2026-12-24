import type { CloudState, StorageClass } from './cloud'

export const SIZE_COST_PER_HOUR: Record<string, number> = {
  small: 1,
  medium: 3,
  large: 8,
}

export const STORAGE_CLASS_COST_PER_HOUR: Record<StorageClass, number> = {
  standard: 0.5,
  nearline: 0.2,
  coldline: 0.1,
  archive: 0.05,
}

export function estimateHourlyCost(state: CloudState): number {
  const instanceCost = Object.values(state.instances)
    .filter((instance) => instance.status === 'running')
    .reduce((sum, instance) => sum + (SIZE_COST_PER_HOUR[instance.size] ?? 0), 0)

  const bucketCost = Object.values(state.buckets).reduce(
    (sum, bucket) => sum + STORAGE_CLASS_COST_PER_HOUR[bucket.storageClass ?? 'standard'],
    0,
  )

  return Math.round((instanceCost + bucketCost) * 100) / 100
}
