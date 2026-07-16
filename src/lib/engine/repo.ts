export type FileStatus = 'untracked' | 'staged' | 'committed' | 'modified'

export interface Commit {
  id: string
  message: string
  parent: string | null
}

export interface GitState {
  files: Record<string, FileStatus>
  commits: Record<string, Commit>
  branches: Record<string, string>
  currentBranch: string
}

export type GitVerb = 'add' | 'commit' | 'branch' | 'checkout' | 'merge' | 'log'

export interface ParsedCommand {
  verb: GitVerb
  path?: string
  message?: string
  name?: string
}

export interface CommandResult {
  state: GitState
  output: string
  error?: boolean
  clear?: boolean
}
