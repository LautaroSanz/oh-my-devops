export type InstanceStatus = 'running' | 'stopped'

export interface InstanceState {
  name: string
  zone: string
  size: string
  status: InstanceStatus
  tags?: Record<string, string>
}

export const STORAGE_CLASSES = ['standard', 'nearline', 'coldline', 'archive'] as const
export type StorageClass = (typeof STORAGE_CLASSES)[number]

export interface BucketLifecycleRule {
  targetClass: StorageClass
  ticksRemaining: number
}

export interface BucketState {
  name: string
  region: string
  storageClass?: StorageClass
  lifecycleRule?: BucketLifecycleRule
  tags?: Record<string, string>
}

export type IamEffect = 'allow' | 'deny'

export interface IamGrant {
  principal: string
  role: string
  effect?: IamEffect
}

export interface AutoscaleConfig {
  min: number
  max: number
  currentInstances?: number
}

export interface CloudState {
  instances: Record<string, InstanceState>
  buckets: Record<string, BucketState>
  iamGrants: IamGrant[]
  autoscale: AutoscaleConfig | null
  load?: number
}

export type CloudVerb =
  | 'instance-create'
  | 'instance-stop'
  | 'instance-list'
  | 'storage-create'
  | 'iam-grant'
  | 'autoscale-set'
  | 'storage-set-class'
  | 'storage-lifecycle'
  | 'clock-tick'
  | 'instance-resize'
  | 'cost-estimate'
  | 'load-set'
  | 'iam-deny'
  | 'iam-check'
  | 'instance-tag'
  | 'storage-tag'

export interface ParsedCommand {
  verb: CloudVerb
  name?: string
  zone?: string
  region?: string
  principal?: string
  role?: string
  min?: number
  max?: number
  storageClass?: string
  ticks?: number
  size?: string
  load?: number
  action?: string
  key?: string
  value?: string
}

export interface CommandResult {
  state: CloudState
  output: string
  error?: boolean
  clear?: boolean
}
