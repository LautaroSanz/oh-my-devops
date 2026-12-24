export type ResourceStatus = 'planned' | 'applied' | 'drifted' | 'unmanaged'

export interface ResourceState {
  type: string
  name: string
  attributes: Record<string, string>
  status: ResourceStatus
  desiredAttributes: Record<string, string>
  dependsOn?: string[]
  module?: string
}

export interface VariableState {
  value: string
  allowedValues?: string[]
}

export interface IacState {
  resources: Record<string, ResourceState>
  variables?: Record<string, VariableState>
  workspaces?: Record<string, Record<string, ResourceState>>
  currentWorkspace?: string
  lock?: { holder: string } | null
  workspaceLocks?: Record<string, { holder: string } | null>
}

export type IacVerb =
  | 'plan' | 'apply' | 'destroy' | 'state' | 'show' | 'import'
  | 'varSet' | 'varList'
  | 'workspaceNew' | 'workspaceSelect' | 'workspaceList'
  | 'stateLock' | 'stateUnlock'

export interface ParsedCommand {
  verb: IacVerb
  name?: string
  value?: string
  flags: Record<string, string | boolean>
  args: string[]
}

export interface CommandResult {
  state: IacState
  output: string
  error?: boolean
  clear?: boolean
}
