import type { PipelineState, Stage, StageStatus, ParsedCommand, CommandResult } from './resources'

export function createPipelineState(): PipelineState {
  return { stages: [] }
}

const CANCELLABLE: ReadonlySet<StageStatus> = new Set(['pending', 'running', 'waiting-approval'])

function findStage(state: PipelineState, name: string): Stage | undefined {
  return state.stages.find((s) => s.name === name)
}

function replaceStage(state: PipelineState, name: string, updater: (s: Stage) => Stage): PipelineState {
  return { stages: state.stages.map((s) => (s.name === name ? updater(s) : s)) }
}

function formatStatus(state: PipelineState): string {
  if (state.stages.length === 0) return 'No stages defined.'
  return state.stages.map((s) => `${s.name.padEnd(12)}${s.status}`).join('\n')
}

// Advances stages in order starting from the first non-'success' stage.
// Stops at the first stage that fails, needs approval, or was already
// cancelled. Every resolution is immediate and deterministic.
function advance(state: PipelineState): PipelineState {
  const stages = state.stages.map((s) => ({ ...s }))

  for (let i = 0; i < stages.length; i++) {
    const s = stages[i]
    if (s.status === 'success') continue
    if (s.status === 'cancelled') break

    if (s.willFailOnce) {
      stages[i] = { ...s, status: 'failed' }
      break
    }

    if (s.requiresApproval) {
      stages[i] = { ...s, status: 'waiting-approval' }
      break
    }

    stages[i] = { ...s, status: 'success' }
  }

  return { stages }
}

function handleTrigger(state: PipelineState): CommandResult {
  const blocked = state.stages.some((s) => s.status === 'failed' || s.status === 'waiting-approval')
  if (blocked) {
    return {
      state,
      output: 'Pipeline is waiting on a failed or pending stage. Use retry or approve.',
      error: true,
    }
  }

  const alreadyDone = state.stages.length > 0 && state.stages.every((s) => s.status === 'success' || s.status === 'cancelled')
  if (alreadyDone) {
    return { state, output: 'Pipeline already finished. Nothing to trigger.', error: true }
  }

  const nextState = advance(state)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleStatus(state: PipelineState): CommandResult {
  return { state, output: formatStatus(state) }
}

function handleLogs(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: '"pipeline logs" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  return { state, output: stage.logs.join('\n') }
}

function handleRetry(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: '"pipeline retry" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  if (stage.status !== 'failed') {
    return { state, output: `Error: stage '${cmd.stage}' is not in a failed state.`, error: true }
  }

  const resetState = replaceStage(state, cmd.stage, (s) => ({ ...s, status: 'pending', willFailOnce: false }))
  const nextState = advance(resetState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleApprove(state: PipelineState): CommandResult {
  const pending = state.stages.find((s) => s.status === 'waiting-approval')
  if (!pending) return { state, output: 'Error: no stage is waiting for approval.', error: true }

  const approvedState = replaceStage(state, pending.name, (s) => ({ ...s, status: 'pending', requiresApproval: false }))
  const nextState = advance(approvedState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleCancel(state: PipelineState): CommandResult {
  const hasActive = state.stages.some((s) => CANCELLABLE.has(s.status))
  if (!hasActive) return { state, output: 'Error: nothing to cancel.', error: true }

  const stages = state.stages.map((s) => (CANCELLABLE.has(s.status) ? { ...s, status: 'cancelled' as StageStatus } : s))
  return { state: { stages }, output: 'Pipeline cancelled.' }
}

export function applyCommand(state: PipelineState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'trigger': return handleTrigger(state)
    case 'status': return handleStatus(state)
    case 'logs': return handleLogs(state, cmd)
    case 'retry': return handleRetry(state, cmd)
    case 'approve': return handleApprove(state)
    case 'cancel': return handleCancel(state)
  }
}
