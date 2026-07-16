export type StageStatus = 'pending' | 'running' | 'success' | 'failed' | 'waiting-approval' | 'cancelled'

export interface Stage {
  name: string
  status: StageStatus
  logs: string[]
  requiresApproval: boolean
  willFailOnce: boolean
}

export interface PipelineState {
  stages: Stage[]
}

export type PipelineVerb = 'trigger' | 'status' | 'logs' | 'retry' | 'approve' | 'cancel'

export interface ParsedCommand {
  verb: PipelineVerb
  stage?: string
  flags: Record<string, string | boolean>
  args: string[]
}

export interface CommandResult {
  state: PipelineState
  output: string
  error?: boolean
  clear?: boolean
}
