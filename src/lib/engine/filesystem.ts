export type EntryType = 'file' | 'dir'

export interface FileSystemEntry {
  type: EntryType
  permissions: string
  content?: string
}

export type ProcessStatus = 'running' | 'killed'

export interface ProcessEntry {
  name: string
  status: ProcessStatus
}

export interface LinuxState {
  filesystem: Record<string, FileSystemEntry>
  cwd: string
  processes: Record<string, ProcessEntry>
  env: Record<string, string>
}

export type LinuxVerb = 'ls' | 'cd' | 'cat' | 'chmod' | 'ps' | 'kill' | 'export'

export interface ParsedCommand {
  verb: LinuxVerb
  path?: string
  mode?: string
  pid?: number
  varName?: string
  varValue?: string
}

export interface CommandResult {
  state: LinuxState
  output: string
  error?: boolean
  clear?: boolean
}
