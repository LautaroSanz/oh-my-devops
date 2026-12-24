import { writable } from 'svelte/store'
import type { NetState } from '../engine/network'
import { createNetState } from '../engine/simulator'

export const netState = writable<NetState>(createNetState())

export function resetNetState(initial?: NetState): void {
  netState.set(initial ?? createNetState())
}
