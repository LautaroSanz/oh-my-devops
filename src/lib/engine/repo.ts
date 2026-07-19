export type FileStatus = 'untracked' | 'staged' | 'committed' | 'modified'

export interface Commit {
  id: string
  message: string
  parent: string | null
  /** Set when this commit was created by replaying another commit's message
   *  elsewhere in the graph (`cherry-pick`, or a `rebase` replay). Optional,
   *  purely informational -- no existing code reads it. */
  replayedFrom?: string
}

export interface Tag {
  name: string
  commitId: string
  /** Present only for annotated tags (`git tag -a`). */
  message?: string
}

export interface GitState {
  files: Record<string, FileStatus>
  commits: Record<string, Commit>
  branches: Record<string, string>
  currentBranch: string
  /** Lightweight/annotated tags, keyed by tag name. Optional -- absent/`{}`
   *  on every level that doesn't use tags. */
  tags?: Record<string, Tag>
  /** Simulated remotes: remote name -> (branch name -> commit id). Optional
   *  -- absent/`{}` on every level that doesn't use remotes. A remote must
   *  be pre-seeded in `initialState.remotes` (no `git remote add` verb). */
  remotes?: Record<string, Record<string, string>>
}

export type GitVerb =
  | 'add' | 'commit' | 'branch' | 'checkout' | 'merge' | 'log'
  | 'tag' | 'cherry-pick' | 'reset' | 'rebase' | 'push' | 'fetch' | 'pull'

export interface ParsedCommand {
  verb: GitVerb
  path?: string
  message?: string
  name?: string
  /** commit id argument: `cherry-pick <commitId>`, `reset [mode] <commitId>`. */
  commitId?: string
  /** `reset` mode; defaults to `'mixed'` when `--soft`/`--hard` are absent. */
  mode?: 'soft' | 'mixed' | 'hard'
  /** remote name for `push`/`fetch`/`pull`; defaults to `'origin'` when omitted. */
  remote?: string
  /** true for `git tag -a`. */
  annotated?: boolean
}

export interface CommandResult {
  state: GitState
  output: string
  error?: boolean
  clear?: boolean
}
