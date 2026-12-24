import { writable } from 'svelte/store'
import type { LinuxState } from '../engine/filesystem'
import { createLinuxState } from '../engine/simulator'

export const linuxState = writable<LinuxState>(createLinuxState())

export function resetLinuxState(initial?: LinuxState): void {
  linuxState.set(initial ?? createLinuxState())
}
