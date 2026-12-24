export type EntryType = 'file' | 'dir' | 'symlink'

export interface FileSystemEntry {
  type: EntryType
  permissions: string
  content?: string
  linkTarget?: string // only present when type === 'symlink'; absolute path resolved at creation time
  modifiedAt?: number // simulated mtime: value of LinuxState.time when content was last created/modified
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
  time?: number // simulated clock in seconds, advanced only by applyCommandLine's single tick point
}

export type LinuxVerb =
  | 'ls' | 'cd' | 'cat' | 'chmod' | 'ps' | 'kill' | 'export'
  | 'grep' | 'find' | 'ln' | 'echo'

export interface ParsedCommand {
  verb: LinuxVerb
  path?: string
  mode?: string
  pid?: number
  varName?: string
  varValue?: string
  pattern?: string // grep <pattern>, find -name <pattern>
  linkTarget?: string // ln -s <linkTarget> <path>
  text?: string // echo <text>
}

export interface RedirectSpec {
  mode: 'overwrite' | 'append' // '>' | '>>'
  path: string
}

export interface CommandLine {
  stages: ParsedCommand[] // length 1 for a plain command; >1 when piped
  redirect?: RedirectSpec
}

export interface CommandResult {
  state: LinuxState
  output: string
  error?: boolean
  clear?: boolean
}
