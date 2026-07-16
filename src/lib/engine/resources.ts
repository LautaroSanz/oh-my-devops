export type ResourceStatus = 'planned' | 'applied' | 'drifted' | 'unmanaged'

export interface ResourceState {
  type: string
  name: string
  attributes: Record<string, string>
  status: ResourceStatus
  desiredAttributes: Record<string, string>
}

export interface IacState {
  resources: Record<string, ResourceState>
}

export type IacVerb = 'plan' | 'apply' | 'destroy' | 'state' | 'show' | 'import'

export interface ParsedCommand {
  verb: IacVerb
  name?: string
  flags: Record<string, string | boolean>
  args: string[]
}

export interface CommandResult {
  state: IacState
  output: string
  error?: boolean
  clear?: boolean
}
