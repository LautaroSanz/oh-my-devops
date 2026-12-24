import type { GitState, Commit, Tag, ParsedCommand, CommandResult } from './repo'

export function createGitState(): GitState {
  return { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
}

function nextCommitId(commits: Record<string, Commit>): string {
  // Derived from the highest existing numeric suffix rather than `Object.keys(commits).length`:
  // a count-based id would silently collide with an existing commit if `commits` ever had a gap
  // (e.g. { c1, c3 }, count 2 -> next "c3", clobbering the real c3). Every id in every shipped
  // level is contiguous today, so this produces identical output for all of them -- it only
  // changes behavior for a state that was never valid to begin with.
  const maxN = Object.keys(commits).reduce((max, id) => {
    const n = Number(id.slice(1))
    return Number.isFinite(n) && n > max ? n : max
  }, 0)
  return `c${maxN + 1}`
}

function isAncestor(commits: Record<string, Commit>, ancestorId: string, descendantId: string): boolean {
  let cursor: string | null = descendantId
  while (cursor) {
    if (cursor === ancestorId) return true
    cursor = commits[cursor]?.parent ?? null
  }
  return false
}

function handleAdd(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: '"git add" requires a file path.', error: true }
  }

  const status = state.files[cmd.path]
  if (status === undefined) {
    return { state, output: `error: pathspec '${cmd.path}' did not match any files`, error: true }
  }

  if (status === 'staged' || status === 'committed') {
    return { state, output: `"${cmd.path}" is already up to date.` }
  }

  return {
    state: { ...state, files: { ...state.files, [cmd.path]: 'staged' } },
    output: `Added "${cmd.path}" to the staging area.`,
  }
}

function handleCommit(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.message) {
    return { state, output: '"git commit" requires a message (-m "...").', error: true }
  }

  const stagedPaths = Object.entries(state.files)
    .filter(([, status]) => status === 'staged')
    .map(([path]) => path)

  if (stagedPaths.length === 0) {
    return { state, output: 'nothing to commit, staging area is empty', error: true }
  }

  const parent = state.branches[state.currentBranch] ?? null
  const id = nextCommitId(state.commits)
  const commit: Commit = { id, message: cmd.message, parent }

  const files = { ...state.files }
  for (const path of stagedPaths) files[path] = 'committed'

  return {
    state: {
      ...state,
      files,
      commits: { ...state.commits, [id]: commit },
      branches: { ...state.branches, [state.currentBranch]: id },
    },
    output: `[${state.currentBranch} ${id}] ${cmd.message}`,
  }
}

function handleBranch(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git branch" requires a branch name.', error: true }
  }

  const head = state.branches[state.currentBranch]
  if (head === undefined) {
    return { state, output: 'Error: no commits yet on the current branch.', error: true }
  }

  if (state.branches[cmd.name] !== undefined) {
    return { state, output: `Error: branch "${cmd.name}" already exists.`, error: true }
  }

  return {
    state: { ...state, branches: { ...state.branches, [cmd.name]: head } },
    output: `Branch "${cmd.name}" created.`,
  }
}

function handleCheckout(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git checkout" requires a branch name.', error: true }
  }

  if (state.branches[cmd.name] === undefined) {
    return { state, output: `error: pathspec '${cmd.name}' did not match any branch`, error: true }
  }

  return {
    state: { ...state, currentBranch: cmd.name },
    output: `Switched to branch '${cmd.name}'`,
  }
}

function handleMerge(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git merge" requires a branch name.', error: true }
  }

  const targetHead = state.branches[cmd.name]
  if (targetHead === undefined) {
    return { state, output: `Error: branch "${cmd.name}" does not exist.`, error: true }
  }

  const currentHead = state.branches[state.currentBranch]
  if (currentHead === targetHead) {
    return { state, output: 'Already up to date.' }
  }

  if (currentHead !== undefined && isAncestor(state.commits, targetHead, currentHead)) {
    return { state, output: 'Already up to date.' }
  }

  if (currentHead !== undefined && !isAncestor(state.commits, currentHead, targetHead)) {
    return {
      state,
      output: `Error: cannot fast-forward "${state.currentBranch}" to "${cmd.name}" — the branches have diverged (not supported in this MVP).`,
      error: true,
    }
  }

  return {
    state: { ...state, branches: { ...state.branches, [state.currentBranch]: targetHead } },
    output: `Fast-forward: "${state.currentBranch}" now at ${targetHead}.`,
  }
}

function handleTag(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git tag" requires a tag name.', error: true }
  }

  const head = state.branches[state.currentBranch]
  if (head === undefined) {
    return { state, output: 'Error: no commits yet on the current branch.', error: true }
  }

  if (state.tags?.[cmd.name] !== undefined) {
    return { state, output: `Error: tag "${cmd.name}" already exists.`, error: true }
  }

  const tag: Tag = cmd.annotated
    ? { name: cmd.name, commitId: head, message: cmd.message }
    : { name: cmd.name, commitId: head }

  return {
    state: { ...state, tags: { ...state.tags, [cmd.name]: tag } },
    output: `Tag "${cmd.name}" created at ${head}.`,
  }
}

function handleCherryPick(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.commitId) {
    return { state, output: '"git cherry-pick" requires a commit id.', error: true }
  }

  const picked = state.commits[cmd.commitId]
  if (!picked) {
    return { state, output: `error: commit "${cmd.commitId}" not found.`, error: true }
  }

  const currentHead = state.branches[state.currentBranch]
  if (currentHead !== undefined && isAncestor(state.commits, cmd.commitId, currentHead)) {
    return {
      state,
      output: `error: nothing to cherry-pick — "${cmd.commitId}" is already part of the current branch history.`,
      error: true,
    }
  }

  const id = nextCommitId(state.commits)
  const commit: Commit = { id, message: picked.message, parent: currentHead ?? null, replayedFrom: cmd.commitId }

  return {
    state: {
      ...state,
      commits: { ...state.commits, [id]: commit },
      branches: { ...state.branches, [state.currentBranch]: id },
    },
    output: `[${state.currentBranch} ${id}] ${picked.message} (cherry picked from ${cmd.commitId})`,
  }
}

function handleReset(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.commitId) {
    return { state, output: '"git reset" requires a commit id.', error: true }
  }

  const currentHead = state.branches[state.currentBranch]
  if (!state.commits[cmd.commitId] || !isAncestor(state.commits, cmd.commitId, currentHead ?? '')) {
    return {
      state,
      output: `error: "${cmd.commitId}" is not an ancestor of the current branch — reset only supports moving backward in history in this simulator.`,
      error: true,
    }
  }

  const mode = cmd.mode ?? 'mixed'
  const files = { ...state.files }
  const unstagedPaths: string[] = []
  for (const [path, status] of Object.entries(files)) {
    if (mode === 'mixed' && status === 'staged') {
      files[path] = 'modified'
      unstagedPaths.push(path)
    }
    if (mode === 'hard' && (status === 'staged' || status === 'modified')) files[path] = 'committed'
  }

  // Real git's three reset modes have three genuinely different output conventions (verified
  // empirically against a real git binary), not one generic message differing only by a mode word:
  // --soft is silent; --mixed reports which files left the index, only when at least one did;
  // --hard reports where HEAD landed, naming the target commit's message.
  const output =
    mode === 'soft'
      ? ''
      : mode === 'hard'
        ? `HEAD is now at ${cmd.commitId} ${state.commits[cmd.commitId].message}`
        : unstagedPaths.length > 0
          ? `Unstaged changes after reset:\n${unstagedPaths.map((p) => `M\t${p}`).join('\n')}`
          : ''

  return {
    state: { ...state, files, branches: { ...state.branches, [state.currentBranch]: cmd.commitId } },
    output,
  }
}

function handleRebase(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git rebase" requires a branch name.', error: true }
  }

  const targetHead = state.branches[cmd.name]
  if (targetHead === undefined) {
    return { state, output: `Error: branch "${cmd.name}" does not exist.`, error: true }
  }

  const currentHead = state.branches[state.currentBranch]

  // Case A: identical heads -- nothing to do.
  if (currentHead === targetHead) {
    return { state, output: `Current branch ${state.currentBranch} is up to date.` }
  }

  // Case B: the target is already fully contained in the current branch -- the
  // symmetric no-op case (same shape as the historical merge bug: this must be
  // checked independently of Case C below, not assumed to fall out of it).
  if (currentHead !== undefined && isAncestor(state.commits, targetHead, currentHead)) {
    return { state, output: `Current branch ${state.currentBranch} is up to date.` }
  }

  // Case C: current has no unique commits (no commits at all yet, or it is a
  // strict ancestor of the target) -- fast-forward, nothing to replay.
  if (currentHead === undefined || isAncestor(state.commits, currentHead, targetHead)) {
    return {
      state: { ...state, branches: { ...state.branches, [state.currentBranch]: targetHead } },
      output: `Fast-forwarded "${state.currentBranch}" to ${targetHead}.`,
    }
  }

  // Case D: true divergence -- collect current's unique commits since the
  // merge-base (oldest first) and replay each as a new commit on top of the target.
  const uniqueIds: string[] = []
  let cursor: string | null = currentHead
  while (cursor && !isAncestor(state.commits, cursor, targetHead)) {
    uniqueIds.push(cursor)
    cursor = state.commits[cursor]?.parent ?? null
  }
  uniqueIds.reverse()

  let commits = state.commits
  let parentId = targetHead
  for (const originalId of uniqueIds) {
    const original = commits[originalId]
    const newId = nextCommitId(commits)
    const replayed: Commit = { id: newId, message: original.message, parent: parentId, replayedFrom: originalId }
    commits = { ...commits, [newId]: replayed }
    parentId = newId
  }

  return {
    state: { ...state, commits, branches: { ...state.branches, [state.currentBranch]: parentId } },
    output: `Rebased ${uniqueIds.length} commit(s) onto "${cmd.name}" (now at ${parentId}).`,
  }
}

function handlePush(state: GitState, cmd: ParsedCommand): CommandResult {
  const remote = cmd.remote ?? 'origin'
  const branch = cmd.name ?? state.currentBranch

  if (state.remotes?.[remote] === undefined) {
    return { state, output: `Error: remote "${remote}" does not exist.`, error: true }
  }

  const localHead = state.branches[branch]
  if (localHead === undefined) {
    return { state, output: `Error: branch "${branch}" does not exist.`, error: true }
  }

  const remoteHead = state.remotes[remote][branch]

  if (remoteHead === localHead) {
    return { state, output: 'Everything up-to-date.' }
  }

  // Real git's push confirmation is always `To <remote>` followed by a marker line using plain
  // `branch -> branch` (verified against a real git binary) -- never a "remote/branch" right-hand
  // side (that prefix is a local remote-tracking-ref convention, unrelated to this message). All
  // three outcomes below share that one shape instead of three different, inconsistent templates.
  if (remoteHead !== undefined && !isAncestor(state.commits, remoteHead, localHead)) {
    return {
      state,
      output: `To ${remote}\n ! [rejected]        ${branch} -> ${branch} (non-fast-forward, fetch first)`,
      error: true,
    }
  }

  return {
    state: {
      ...state,
      remotes: { ...state.remotes, [remote]: { ...state.remotes[remote], [branch]: localHead } },
    },
    output:
      remoteHead === undefined
        ? `To ${remote}\n * [new branch]      ${branch} -> ${branch}`
        : `To ${remote}\n   ${remoteHead}..${localHead}  ${branch} -> ${branch}`,
  }
}

function handleFetch(state: GitState, cmd: ParsedCommand): CommandResult {
  const remote = cmd.remote ?? 'origin'

  const remoteBranches = state.remotes?.[remote]
  if (remoteBranches === undefined) {
    return { state, output: `Error: remote "${remote}" does not exist.`, error: true }
  }

  const branches = { ...state.branches }
  for (const [branchName, commitId] of Object.entries(remoteBranches)) {
    branches[`${remote}/${branchName}`] = commitId
  }

  return {
    state: { ...state, branches },
    output: `Fetched from ${remote}.`,
  }
}

function handlePull(state: GitState, cmd: ParsedCommand): CommandResult {
  const remote = cmd.remote ?? 'origin'
  const branch = cmd.name ?? state.currentBranch

  const fetchResult = handleFetch(state, cmd)
  if (fetchResult.error) return fetchResult

  return handleMerge(fetchResult.state, { verb: 'merge', name: `${remote}/${branch}` })
}

function handleLog(state: GitState): CommandResult {
  const head = state.branches[state.currentBranch]
  if (head === undefined) {
    return { state, output: 'No commits yet.' }
  }

  const lines: string[] = []
  let cursor: string | null = head
  while (cursor) {
    const commit: Commit | undefined = state.commits[cursor]
    if (!commit) break
    lines.push(`${commit.id} ${commit.message}`)
    cursor = commit.parent
  }

  return { state, output: lines.join('\n') }
}

export function applyCommand(state: GitState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'add': return handleAdd(state, cmd)
    case 'commit': return handleCommit(state, cmd)
    case 'branch': return handleBranch(state, cmd)
    case 'checkout': return handleCheckout(state, cmd)
    case 'merge': return handleMerge(state, cmd)
    case 'log': return handleLog(state)
    case 'tag': return handleTag(state, cmd)
    case 'cherry-pick': return handleCherryPick(state, cmd)
    case 'reset': return handleReset(state, cmd)
    case 'rebase': return handleRebase(state, cmd)
    case 'push': return handlePush(state, cmd)
    case 'fetch': return handleFetch(state, cmd)
    case 'pull': return handlePull(state, cmd)
  }
}
