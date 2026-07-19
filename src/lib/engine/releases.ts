export type RevisionStatus = 'deployed' | 'superseded'
export type ReleaseStatus = 'deployed' | 'uninstalled'

export interface Revision {
  number: number
  chart: string
  values: Record<string, string>
  status: RevisionStatus
  hooksRun?: string[]
  /** The value of `HelmState.time` when this revision became the deployed one. Optional
   * because hand-authored level JSON revisions predate this field; treated as `0` wherever
   * elapsed time is computed (see `./time`'s `currentTime`). */
  deployedAt?: number
}

export interface ReleaseState {
  name: string
  status: ReleaseStatus
  revisions: Revision[]
  namespace?: string
}

export interface ChartHooks {
  preInstall?: string
  postUpgrade?: string
}

export interface HelmState {
  releases: Record<string, ReleaseState>
  availableCharts: Record<string, string[]>
  repositories?: Record<string, string>
  chartDependencies?: Record<string, string[]>
  chartHooks?: Record<string, ChartHooks>
  /** Simulated clock, in ticks. Optional because hand-authored level JSON `initialState` predates
   * this field; missing values are always treated as `0` via `currentTime()` (see `./time`). */
  time?: number
}

export type HelmVerb =
  | 'install'
  | 'upgrade'
  | 'rollback'
  | 'uninstall'
  | 'list'
  | 'history'
  | 'repoAdd'
  | 'repoList'
  | 'repoRemove'

export interface ParsedCommand {
  verb: HelmVerb
  name?: string
  chart?: string
  revision?: number
  values?: Record<string, string>
  namespace?: string
  allNamespaces?: boolean
  url?: string
}

export interface CommandResult {
  state: HelmState
  output: string
  error?: boolean
  clear?: boolean
}
