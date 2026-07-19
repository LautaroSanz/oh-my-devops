import type { Level, LevelCategory } from './objectives'
import type { FileStatus, GitVerb } from '../engine/repo'

const VALID_CATEGORIES: ReadonlySet<LevelCategory> = new Set(['basics', 'challenges', 'advanced'])
const VALID_FILE_STATUSES: ReadonlySet<FileStatus> = new Set([
  'untracked',
  'staged',
  'committed',
  'modified',
])
const VALID_VERBS: ReadonlySet<GitVerb> = new Set([
  'add',
  'commit',
  'branch',
  'checkout',
  'merge',
  'log',
  'tag',
  'cherry-pick',
  'reset',
  'rebase',
  'push',
  'fetch',
  'pull',
])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'fileStatus',
  'branchExists',
  'currentBranch',
  'branchHead',
  'commandRan',
  'tagExists',
  'tagPoints',
  'remoteBranchHead',
])

export class LevelValidationError extends Error {
  constructor(levelId: string, field: string, reason: string) {
    super(`Invalid level "${levelId}": field "${field}" ${reason}`)
    this.name = 'LevelValidationError'
  }
}

function fail(levelId: string, field: string, reason: string): never {
  const error = new LevelValidationError(levelId, field, reason)
  console.error(error.message)
  throw error
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function validateGitState(raw: unknown, levelId: string): void {
  if (!isRecord(raw)) fail(levelId, 'initialState', 'must be an object')

  const files = raw.files
  if (!isRecord(files)) fail(levelId, 'initialState.files', 'must be an object')
  for (const [path, status] of Object.entries(files)) {
    if (typeof status !== 'string' || !VALID_FILE_STATUSES.has(status as FileStatus)) {
      fail(levelId, `initialState.files["${path}"]`, `must be one of ${[...VALID_FILE_STATUSES].join(', ')}`)
    }
  }

  const commits = raw.commits
  if (!isRecord(commits)) fail(levelId, 'initialState.commits', 'must be an object')
  for (const [id, commit] of Object.entries(commits)) {
    if (
      !isRecord(commit) ||
      !isNonEmptyString(commit.id) ||
      typeof commit.message !== 'string' ||
      !(commit.parent === null || typeof commit.parent === 'string')
    ) {
      fail(levelId, `initialState.commits["${id}"]`, 'must be a Commit object ({ id, message, parent })')
    }
  }

  const branches = raw.branches
  if (!isRecord(branches)) fail(levelId, 'initialState.branches', 'must be an object')
  for (const [name, headId] of Object.entries(branches)) {
    if (typeof headId !== 'string') {
      fail(levelId, `initialState.branches["${name}"]`, 'must be a commit id string')
    }
  }

  if (!isNonEmptyString(raw.currentBranch)) {
    fail(levelId, 'initialState.currentBranch', 'must be a non-empty string')
  }

  if (raw.tags !== undefined) {
    if (!isRecord(raw.tags)) fail(levelId, 'initialState.tags', 'must be an object when present')
    for (const [name, tag] of Object.entries(raw.tags)) {
      if (!isRecord(tag) || !isNonEmptyString(tag.name) || !isNonEmptyString(tag.commitId)) {
        fail(levelId, `initialState.tags["${name}"]`, 'must be a Tag object ({ name, commitId, message? })')
      }
      if (tag.message !== undefined && typeof tag.message !== 'string') {
        fail(levelId, `initialState.tags["${name}"].message`, 'must be a string when present')
      }
    }
  }

  if (raw.remotes !== undefined) {
    if (!isRecord(raw.remotes)) fail(levelId, 'initialState.remotes', 'must be an object when present')
    for (const [remoteName, remoteBranches] of Object.entries(raw.remotes)) {
      if (!isRecord(remoteBranches)) {
        fail(levelId, `initialState.remotes["${remoteName}"]`, 'must be an object of branch name -> commit id')
      }
      for (const [branchName, commitId] of Object.entries(remoteBranches)) {
        if (typeof commitId !== 'string') {
          fail(levelId, `initialState.remotes["${remoteName}"]["${branchName}"]`, 'must be a commit id string')
        }
      }
    }
  }
}

function validateObjectiveCheck(raw: unknown, levelId: string, index: number): void {
  const field = `objectives[${index}].check`
  if (!isRecord(raw)) fail(levelId, field, 'must be an object')

  const type = raw.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be one of ${[...VALID_CHECK_TYPES].join(', ')}`)
  }

  switch (type) {
    case 'fileStatus':
      if (!isNonEmptyString(raw.path)) fail(levelId, `${field}.path`, 'must be a non-empty string')
      if (typeof raw.status !== 'string' || !VALID_FILE_STATUSES.has(raw.status as FileStatus)) {
        fail(levelId, `${field}.status`, `must be one of ${[...VALID_FILE_STATUSES].join(', ')}`)
      }
      return
    case 'branchExists':
    case 'currentBranch':
      if (!isNonEmptyString(raw.name)) fail(levelId, `${field}.name`, 'must be a non-empty string')
      return
    case 'branchHead':
      if (!isNonEmptyString(raw.name)) fail(levelId, `${field}.name`, 'must be a non-empty string')
      if (!isNonEmptyString(raw.commitId)) fail(levelId, `${field}.commitId`, 'must be a non-empty string')
      return
    case 'commandRan':
      if (typeof raw.verb !== 'string' || !VALID_VERBS.has(raw.verb as GitVerb)) {
        fail(levelId, `${field}.verb`, `must be one of ${[...VALID_VERBS].join(', ')}`)
      }
      if (raw.name !== undefined && typeof raw.name !== 'string') {
        fail(levelId, `${field}.name`, 'must be a string when present')
      }
      return
    case 'tagExists':
      if (!isNonEmptyString(raw.name)) fail(levelId, `${field}.name`, 'must be a non-empty string')
      return
    case 'tagPoints':
      if (!isNonEmptyString(raw.name)) fail(levelId, `${field}.name`, 'must be a non-empty string')
      if (!isNonEmptyString(raw.commitId)) fail(levelId, `${field}.commitId`, 'must be a non-empty string')
      return
    case 'remoteBranchHead':
      if (!isNonEmptyString(raw.remote)) fail(levelId, `${field}.remote`, 'must be a non-empty string')
      if (!isNonEmptyString(raw.branch)) fail(levelId, `${field}.branch`, 'must be a non-empty string')
      if (!isNonEmptyString(raw.commitId)) fail(levelId, `${field}.commitId`, 'must be a non-empty string')
      return
  }
}

function validateObjectives(raw: unknown, levelId: string): void {
  if (!Array.isArray(raw)) fail(levelId, 'objectives', 'must be an array')

  raw.forEach((entry, index) => {
    if (!isRecord(entry) || !isNonEmptyString(entry.description)) {
      fail(levelId, `objectives[${index}].description`, 'must be a non-empty string')
    }
    validateObjectiveCheck((entry as Record<string, unknown>).check, levelId, index)
  })
}

/**
 * Validates that `raw` (parsed level JSON, or any hand-built candidate) matches the
 * `Level` shape before it enters the registry. Throws `LevelValidationError` — naming
 * the level id and the offending field — on the first mismatch found, instead of
 * letting a malformed level silently pass through an `as unknown as Level` cast.
 */
export function assertValidLevel(raw: unknown): Level {
  if (!isRecord(raw)) throw new LevelValidationError('(unknown)', 'root', 'must be an object')

  const levelId = isNonEmptyString(raw.id) ? raw.id : '(missing id)'

  if (!isNonEmptyString(raw.id)) fail(levelId, 'id', 'must be a non-empty string')
  if (!isNonEmptyString(raw.title)) fail(levelId, 'title', 'must be a non-empty string')
  if (typeof raw.description !== 'string') fail(levelId, 'description', 'must be a string')
  if (typeof raw.category !== 'string' || !VALID_CATEGORIES.has(raw.category as LevelCategory)) {
    fail(levelId, 'category', `must be one of ${[...VALID_CATEGORIES].join(', ')}`)
  }

  validateGitState(raw.initialState, levelId)
  validateObjectives(raw.objectives, levelId)

  if (!Array.isArray(raw.hints) || !raw.hints.every((h) => typeof h === 'string')) {
    fail(levelId, 'hints', 'must be an array of strings')
  }

  if (raw.maxCommands !== undefined && typeof raw.maxCommands !== 'number') {
    fail(levelId, 'maxCommands', 'must be a number when present')
  }

  return raw as unknown as Level
}
