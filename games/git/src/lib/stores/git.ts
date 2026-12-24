import { writable } from 'svelte/store'
import type { GitState } from '../engine/repo'
import { createGitState } from '../engine/simulator'

export const gitState = writable<GitState>(createGitState())

export function resetGitState(initial?: GitState): void {
  gitState.set(initial ?? createGitState())
}
