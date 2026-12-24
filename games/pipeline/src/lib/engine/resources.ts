export type StageStatus = 'pending' | 'running' | 'success' | 'failed' | 'waiting-approval' | 'cancelled'

export interface Stage {
  name: string
  status: StageStatus
  logs: string[]
  requiresApproval: boolean
  willFailOnce: boolean
  dependsOn?: string[]
  producesArtifact?: string
  requiresArtifacts?: string[]
  requiredApprovals?: number
  approvalsGranted?: number
  cached?: boolean
  optional?: boolean
  startedAt?: number
  duration?: number
}

export interface PipelineState {
  stages: Stage[]
  artifacts?: Record<string, boolean>
  time?: number
}

export type PipelineVerb = 'trigger' | 'status' | 'logs' | 'retry' | 'approve' | 'cancel' | 'skip' | 'artifacts'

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
