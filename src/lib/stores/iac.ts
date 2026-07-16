import { writable } from 'svelte/store'
import type { IacState } from '../engine/resources'
import { createIacState } from '../engine/simulator'

export const iacState = writable<IacState>(createIacState())

export function resetIacState(initial?: IacState): void {
  iacState.set(initial ?? createIacState())
}
