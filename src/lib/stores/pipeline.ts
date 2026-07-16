import { writable } from 'svelte/store'
import type { PipelineState } from '../engine/resources'
import { createPipelineState } from '../engine/simulator'

export const pipelineState = writable<PipelineState>(createPipelineState())

export function resetPipelineState(initial?: PipelineState): void {
  pipelineState.set(initial ?? createPipelineState())
}
