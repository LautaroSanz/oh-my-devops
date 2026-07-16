export type RevisionStatus = 'deployed' | 'superseded'
export type ReleaseStatus = 'deployed' | 'uninstalled'

export interface Revision {
  number: number
  chart: string
  values: Record<string, string>
  status: RevisionStatus
}

export interface ReleaseState {
  name: string
  status: ReleaseStatus
  revisions: Revision[]
}

export interface HelmState {
  releases: Record<string, ReleaseState>
  availableCharts: Record<string, string[]>
}

export type HelmVerb = 'install' | 'upgrade' | 'rollback' | 'uninstall' | 'list' | 'history'

export interface ParsedCommand {
  verb: HelmVerb
  name?: string
  chart?: string
  revision?: number
}

export interface CommandResult {
  state: HelmState
  output: string
  error?: boolean
  clear?: boolean
}
