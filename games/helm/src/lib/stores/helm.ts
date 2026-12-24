import { writable } from 'svelte/store'
import type { HelmState } from '../engine/releases'
import { createHelmState } from '../engine/simulator'

export const helmState = writable<HelmState>(createHelmState())

export function resetHelmState(initial?: HelmState): void {
  helmState.set(initial ?? createHelmState())
}
