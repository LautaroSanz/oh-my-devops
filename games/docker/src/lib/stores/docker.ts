import { writable } from 'svelte/store'
import type { DockerState } from '../engine/resources'
import { createDockerState } from '../engine/simulator'

export const dockerState = writable<DockerState>(createDockerState())

export function resetDockerState(initial?: DockerState): void {
  dockerState.set(initial ?? createDockerState())
}
