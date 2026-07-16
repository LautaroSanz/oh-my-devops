export type InstanceStatus = 'running' | 'stopped'

export interface InstanceState {
  name: string
  zone: string
  size: string
  status: InstanceStatus
}

export interface BucketState {
  name: string
  region: string
}

export interface IamGrant {
  principal: string
  role: string
}

export interface AutoscaleConfig {
  min: number
  max: number
}

export interface CloudState {
  instances: Record<string, InstanceState>
  buckets: Record<string, BucketState>
  iamGrants: IamGrant[]
  autoscale: AutoscaleConfig | null
}

export type CloudVerb =
  | 'instance-create'
  | 'instance-stop'
  | 'instance-list'
  | 'storage-create'
  | 'iam-grant'
  | 'autoscale-set'

export interface ParsedCommand {
  verb: CloudVerb
  name?: string
  zone?: string
  region?: string
  principal?: string
  role?: string
  min?: number
  max?: number
}

export interface CommandResult {
  state: CloudState
  output: string
  error?: boolean
  clear?: boolean
}
