import type { PipelineState, Stage, StageStatus, ParsedCommand, CommandResult } from './resources'

export function createPipelineState(): PipelineState {
  return { stages: [], time: 0 }
}

const CANCELLABLE: ReadonlySet<StageStatus> = new Set(['pending', 'running', 'waiting-approval'])
const DEFAULT_REQUIRED_APPROVALS = 1
const TICK_SECONDS = 30
const MUTATING_VERBS: ReadonlySet<string> = new Set(['trigger', 'retry', 'approve', 'cancel', 'skip'])

function findStage(state: PipelineState, name: string): Stage | undefined {
  return state.stages.find((s) => s.name === name)
}

function replaceStage(state: PipelineState, name: string, updater: (s: Stage) => Stage): PipelineState {
  return { ...state, stages: state.stages.map((s) => (s.name === name ? updater(s) : s)) }
}

const STATUS_TABLE_HEADERS = ['STAGE', 'STATUS', 'DEPENDS ON', 'ARTIFACT', 'CACHE', 'APPROVALS', 'DURATION']
const COLUMN_GAP = 2

// Ticks are always a multiple of 30s, so the seconds-remainder is always 0 or
// 30 -- no sub-minute precision handling is needed.
function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes === 0) return `${seconds}s`
  if (seconds === 0) return `${minutes}m`
  return `${minutes}m ${seconds}s`
}

// '-' if the stage never started (including skip); a live, growing value
// while still waiting-approval (still in flight); the frozen duration for
// any terminal status.
// Exported so `lib/view/dag.ts` renders the exact same per-stage timing the
// `pipeline status` table shows — one formatter, no chance of the graph and
// the terminal disagreeing.
export function formatStageDuration(stage: Stage, time: number): string {
  if (stage.startedAt === undefined) return '-'
  if (stage.status === 'waiting-approval') return formatDuration(time - stage.startedAt)
  return formatDuration(stage.duration ?? 0)
}

function formatStatus(state: PipelineState): string {
  if (state.stages.length === 0) return 'No stages defined.'
  const time = state.time ?? 0

  const rows = state.stages.map((s, i) => {
    const deps = effectiveDependencies(s, i, state.stages)
    return [
      s.optional ? `${s.name} (optional)` : s.name,
      s.status,
      deps.length > 0 ? deps.join(',') : '-',
      s.producesArtifact ?? '-',
      s.cached ? 'hit' : '-',
      s.requiredApprovals !== undefined ? `${s.approvalsGranted ?? 0}/${s.requiredApprovals}` : '-',
      formatStageDuration(s, time),
    ]
  })

  const table = [STATUS_TABLE_HEADERS, ...rows]
  const columnWidths = STATUS_TABLE_HEADERS.map((_, col) => Math.max(...table.map((row) => row[col].length)))

  return table
    .map((row) =>
      row.map((cell, col) => (col === row.length - 1 ? cell : cell.padEnd(columnWidths[col] + COLUMN_GAP))).join(''),
    )
    .join('\n')
}

// A stage's effective prerequisite list: its explicit `dependsOn` if declared,
// otherwise the previous stage in the array (or none, for the first stage) —
// this reproduces the old strictly-sequential behavior for every level that
// doesn't opt into explicit dependencies.
//
// Exported because this — not `stage.dependsOn` — is the rule that actually
// orders execution, so it is also the only honest source for the edges of the
// DAG view (`lib/view/dag.ts`). Reading `dependsOn` directly would draw a
// three-node pipeline with no `dependsOn` as three independent stages, when the
// engine in fact runs them strictly one after the other.
export function effectiveDependencies(stage: Stage, index: number, stages: Stage[]): string[] {
  if (stage.dependsOn) return stage.dependsOn
  return index === 0 ? [] : [stages[index - 1].name]
}

function dependenciesSatisfied(stage: Stage, index: number, stages: Stage[]): boolean {
  return effectiveDependencies(stage, index, stages).every(
    (depName) => stages.find((s) => s.name === depName)?.status === 'success',
  )
}

function missingArtifacts(stage: Stage, artifacts: Record<string, boolean>): string[] {
  if (!stage.requiresArtifacts) return []
  return stage.requiresArtifacts.filter((a) => artifacts[a] !== true)
}

// Repeatedly sweeps the stage array, advancing any stage whose dependencies
// are satisfied, until a full pass produces no change (bounded by
// stages.length + 1 passes — sufficient for any acyclic dependency set
// regardless of declaration order; cycles are undefined behavior, matching
// the fact that nothing validates DAG-acyclicity at registration time).
// Every resolution is immediate and deterministic — no timers, no randomness.
function advance(state: PipelineState): PipelineState {
  const stages = state.stages.map((s) => ({ ...s }))
  const artifacts: Record<string, boolean> = { ...(state.artifacts ?? {}) }
  const time = state.time ?? 0

  let changed = true
  let iterations = 0
  while (changed && iterations <= stages.length) {
    changed = false
    iterations++

    for (let i = 0; i < stages.length; i++) {
      const s = stages[i]
      if (s.status !== 'pending') continue
      if (!dependenciesSatisfied(s, i, stages)) continue

      // Stamped once per attempt: only on first examination (startedAt unset).
      // Reused across later advance() calls otherwise (e.g. a stage still
      // waiting-approval keeps its original startedAt).
      const startedAt = s.startedAt ?? time

      if (s.cached) {
        stages[i] = { ...s, status: 'success', startedAt, duration: time - startedAt }
        if (s.producesArtifact) artifacts[s.producesArtifact] = true
        changed = true
        continue
      }

      if (s.requiresApproval) {
        stages[i] = { ...s, status: 'waiting-approval', startedAt }
        changed = true
        continue
      }

      const missing = missingArtifacts(s, artifacts)
      if (missing.length > 0) {
        stages[i] = {
          ...s,
          status: 'failed',
          startedAt,
          duration: time - startedAt,
          logs: [...s.logs, `Missing artifact: ${missing.join(', ')}`],
        }
        changed = true
        continue
      }

      if (s.willFailOnce) {
        stages[i] = { ...s, status: 'failed', startedAt, duration: time - startedAt }
        changed = true
        continue
      }

      stages[i] = { ...s, status: 'success', startedAt, duration: time - startedAt }
      if (s.producesArtifact) artifacts[s.producesArtifact] = true
      changed = true
    }
  }

  return { stages, artifacts, time }
}

function handleTrigger(state: PipelineState): CommandResult {
  const blocked = state.stages.some((s) => s.status === 'failed' || s.status === 'waiting-approval')
  if (blocked) {
    return {
      state,
      output: 'Error: Pipeline is waiting on a failed or waiting-approval stage. Use retry or approve.',
      error: true,
    }
  }

  const alreadyDone = state.stages.length > 0 && state.stages.every((s) => s.status === 'success' || s.status === 'cancelled')
  if (alreadyDone) {
    return { state, output: 'Error: Pipeline already finished. Nothing to trigger.', error: true }
  }

  const nextState = advance(state)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleStatus(state: PipelineState): CommandResult {
  return { state, output: formatStatus(state) }
}

function handleLogs(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: 'Error: "pipeline logs" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  return { state, output: stage.logs.join('\n') }
}

function handleRetry(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: 'Error: "pipeline retry" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  if (stage.status !== 'failed') {
    return { state, output: `Error: stage '${cmd.stage}' is not in a failed state.`, error: true }
  }

  const resetState = replaceStage(state, cmd.stage, (s) => ({
    ...s,
    status: 'pending',
    willFailOnce: false,
    startedAt: undefined,
    duration: undefined,
  }))
  const nextState = advance(resetState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleApprove(state: PipelineState): CommandResult {
  const pending = state.stages.find((s) => s.status === 'waiting-approval')
  if (!pending) return { state, output: 'Error: no stage is waiting for approval.', error: true }

  const required = pending.requiredApprovals ?? DEFAULT_REQUIRED_APPROVALS
  const grantedNow = (pending.approvalsGranted ?? 0) + 1

  if (grantedNow < required) {
    const partialState = replaceStage(state, pending.name, (s) => ({ ...s, approvalsGranted: grantedNow }))
    return {
      state: partialState,
      output: `Approval ${grantedNow}/${required} recorded for '${pending.name}'. Needs ${required - grantedNow} more.`,
    }
  }

  const approvedState = replaceStage(state, pending.name, (s) => ({
    ...s,
    status: 'pending',
    requiresApproval: false,
    approvalsGranted: grantedNow,
  }))
  const nextState = advance(approvedState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleCancel(state: PipelineState): CommandResult {
  const hasActive = state.stages.some((s) => CANCELLABLE.has(s.status))
  if (!hasActive) return { state, output: 'Error: nothing to cancel.', error: true }

  const time = state.time ?? 0
  const stages = state.stages.map((s) => {
    if (!CANCELLABLE.has(s.status)) return s
    // Only a stage that had already begun (has a startedAt) gets its duration
    // frozen; a stage still plain-pending (never started, blocked on a
    // dependency) is cancelled with no timing fields at all.
    const timing = s.startedAt !== undefined ? { duration: time - s.startedAt } : {}
    return { ...s, status: 'cancelled' as StageStatus, ...timing }
  })
  return { state: { ...state, stages }, output: 'Pipeline cancelled.' }
}

function handleSkip(state: PipelineState, cmd: ParsedCommand): CommandResult {
  if (!cmd.stage) return { state, output: 'Error: "pipeline skip" requires a stage name.', error: true }

  const stage = findStage(state, cmd.stage)
  if (!stage) return { state, output: `Error: no such stage: ${cmd.stage}`, error: true }

  if (!stage.optional) {
    return { state, output: `Error: stage '${cmd.stage}' is not optional and cannot be skipped.`, error: true }
  }
  if (stage.status !== 'pending' && stage.status !== 'failed') {
    return {
      state,
      output: `Error: stage '${cmd.stage}' cannot be skipped from its current state (${stage.status}).`,
      error: true,
    }
  }

  const index = state.stages.findIndex((s) => s.name === cmd.stage)
  if (!dependenciesSatisfied(stage, index, state.stages)) {
    return { state, output: `Error: stage '${cmd.stage}' still has unmet dependencies.`, error: true }
  }

  const skippedState = replaceStage(state, cmd.stage, (s) => ({ ...s, status: 'success' }))
  const nextState = advance(skippedState)
  return { state: nextState, output: formatStatus(nextState) }
}

function handleArtifacts(state: PipelineState): CommandResult {
  const names = Object.entries(state.artifacts ?? {})
    .filter(([, present]) => present)
    .map(([name]) => name)
  return { state, output: names.length === 0 ? 'No artifacts produced yet.' : names.join('\n') }
}

export function applyCommand(state: PipelineState, cmd: ParsedCommand): CommandResult {
  // The clock advances exactly once per mutating command, before dispatch,
  // even if the command ultimately errors — status/logs/artifacts are
  // read-only and never tick.
  const tickedState: PipelineState = MUTATING_VERBS.has(cmd.verb)
    ? { ...state, time: (state.time ?? 0) + TICK_SECONDS }
    : state

  switch (cmd.verb) {
    case 'trigger': return handleTrigger(tickedState)
    case 'status': return handleStatus(tickedState)
    case 'logs': return handleLogs(tickedState, cmd)
    case 'retry': return handleRetry(tickedState, cmd)
    case 'approve': return handleApprove(tickedState)
    case 'cancel': return handleCancel(tickedState)
    case 'skip': return handleSkip(tickedState, cmd)
    case 'artifacts': return handleArtifacts(tickedState)
  }
}
