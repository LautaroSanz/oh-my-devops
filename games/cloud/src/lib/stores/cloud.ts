import { writable } from 'svelte/store'
import type { CloudState } from '../engine/cloud'
import { createCloudState } from '../engine/simulator'

export const cloudState = writable<CloudState>(createCloudState())

export function resetCloudState(initial?: CloudState): void {
  cloudState.set(initial ?? createCloudState())
}
