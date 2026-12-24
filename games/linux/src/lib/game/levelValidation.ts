import type { Level } from './objectives'

export class LevelValidationError extends Error {
  constructor(levelId: string, field: string, reason: string) {
    super(`Invalid level "${levelId}": field "${field}" ${reason}`)
    this.name = 'LevelValidationError'
  }
}

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges', 'advanced'])
const VALID_ENTRY_TYPES: ReadonlySet<string> = new Set(['file', 'dir', 'symlink'])
const VALID_PROCESS_STATUSES: ReadonlySet<string> = new Set(['running', 'killed'])
const VALID_VERBS: ReadonlySet<string> = new Set([
  'ls', 'cd', 'cat', 'chmod', 'ps', 'kill', 'export',
  'grep', 'find', 'ln', 'echo',
])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'cwdEquals', 'commandRan', 'processStatus', 'envVar',
  'fileContentEquals', 'symlinkTarget',
])
const PERMISSIONS_PATTERN = /^[r-][w-][x-][r-][w-][x-][r-][w-][x-]$/

function fail(levelId: string, field: string, reason: string): never {
  const error = new LevelValidationError(levelId, field, reason)
  console.error(error.message)
  throw error
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireRecord(value: unknown, levelId: string, field: string): Record<string, unknown> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  return value
}

function requireNonEmptyString(value: unknown, levelId: string, field: string): string {
  if (typeof value !== 'string') fail(levelId, field, `must be a string, got ${JSON.stringify(value)}`)
  if (value.length === 0) fail(levelId, field, 'must not be empty')
  return value
}

function validateFileSystemEntry(value: unknown, levelId: string, path: string): void {
  const field = `initialState.filesystem["${path}"]`
  const entry = requireRecord(value, levelId, field)

  const type = entry.type
  if (typeof type !== 'string') fail(levelId, `${field}.type`, `must be a string, got ${JSON.stringify(type)}`)
  if (!VALID_ENTRY_TYPES.has(type)) {
    fail(levelId, `${field}.type`, `must be "file", "dir", or "symlink", got ${JSON.stringify(type)}`)
  }

  const permissions = entry.permissions
  if (typeof permissions !== 'string') {
    fail(levelId, `${field}.permissions`, `must be a string, got ${JSON.stringify(permissions)}`)
  }
  if (!PERMISSIONS_PATTERN.test(permissions)) {
    fail(levelId, `${field}.permissions`, `must be a 9-character rwx string, got ${JSON.stringify(permissions)}`)
  }

  const content = entry.content
  if (content !== undefined && typeof content !== 'string') {
    fail(levelId, `${field}.content`, 'must be a string when present')
  }

  if (type === 'symlink') {
    requireNonEmptyString(entry.linkTarget, levelId, `${field}.linkTarget`)
  }
}

function validateProcessEntry(value: unknown, levelId: string, pid: string): void {
  const field = `initialState.processes["${pid}"]`
  const entry = requireRecord(value, levelId, field)

  const name = entry.name
  if (typeof name !== 'string') fail(levelId, `${field}.name`, `must be a string, got ${JSON.stringify(name)}`)
  if (name.length === 0) fail(levelId, `${field}.name`, 'must not be empty')

  const status = entry.status
  if (typeof status !== 'string') fail(levelId, `${field}.status`, `must be a string, got ${JSON.stringify(status)}`)
  if (!VALID_PROCESS_STATUSES.has(status)) {
    fail(levelId, `${field}.status`, `must be "running" or "killed", got ${JSON.stringify(status)}`)
  }
}

function validateInitialState(value: unknown, levelId: string): void {
  const state = requireRecord(value, levelId, 'initialState')

  const filesystem = requireRecord(state.filesystem, levelId, 'initialState.filesystem')
  for (const [path, entry] of Object.entries(filesystem)) {
    validateFileSystemEntry(entry, levelId, path)
  }
  if (!('/' in filesystem)) {
    fail(levelId, 'initialState.filesystem', 'must include the root path "/"')
  }

  const cwd = state.cwd
  if (typeof cwd !== 'string') fail(levelId, 'initialState.cwd', `must be a string, got ${JSON.stringify(cwd)}`)
  if (cwd.length === 0) fail(levelId, 'initialState.cwd', 'must not be empty')
  if (!(cwd in filesystem)) {
    fail(levelId, 'initialState.cwd', `path "${cwd}" must exist in initialState.filesystem`)
  }

  const processes = requireRecord(state.processes, levelId, 'initialState.processes')
  for (const [pid, entry] of Object.entries(processes)) {
    validateProcessEntry(entry, levelId, pid)
  }

  const env = requireRecord(state.env, levelId, 'initialState.env')
  for (const [key, val] of Object.entries(env)) {
    if (typeof val !== 'string') fail(levelId, `initialState.env["${key}"]`, 'must be a string')
  }
}

function validateObjectiveCheck(value: unknown, levelId: string, index: number): void {
  const field = `objectives[${index}].check`
  const check = requireRecord(value, levelId, field)

  const type = check.type
  if (typeof type !== 'string') fail(levelId, `${field}.type`, `must be a string, got ${JSON.stringify(type)}`)
  if (!VALID_CHECK_TYPES.has(type)) {
    fail(
      levelId,
      `${field}.type`,
      `must be one of cwdEquals/commandRan/processStatus/envVar/fileContentEquals/symlinkTarget, got ${JSON.stringify(type)}`,
    )
  }

  if (type === 'cwdEquals') {
    if (typeof check.path !== 'string') fail(levelId, `${field}.path`, 'must be a string for cwdEquals')
    return
  }

  if (type === 'commandRan') {
    const verb = check.verb
    if (typeof verb !== 'string') fail(levelId, `${field}.verb`, `must be a string, got ${JSON.stringify(verb)}`)
    if (!VALID_VERBS.has(verb)) fail(levelId, `${field}.verb`, `must be a known verb, got ${JSON.stringify(verb)}`)
    return
  }

  if (type === 'processStatus') {
    if (typeof check.pid !== 'number') {
      fail(levelId, `${field}.pid`, `must be a number for processStatus, got ${JSON.stringify(check.pid)}`)
    }
    const status = check.status
    if (typeof status !== 'string') fail(levelId, `${field}.status`, `must be a string, got ${JSON.stringify(status)}`)
    if (!VALID_PROCESS_STATUSES.has(status)) {
      fail(levelId, `${field}.status`, `must be "running" or "killed", got ${JSON.stringify(status)}`)
    }
    return
  }

  if (type === 'envVar') {
    if (typeof check.name !== 'string') fail(levelId, `${field}.name`, 'must be a string for envVar')
    if (typeof check.value !== 'string') fail(levelId, `${field}.value`, 'must be a string for envVar')
    return
  }

  if (type === 'fileContentEquals') {
    if (typeof check.path !== 'string') fail(levelId, `${field}.path`, 'must be a string for fileContentEquals')
    if (typeof check.content !== 'string') fail(levelId, `${field}.content`, 'must be a string for fileContentEquals')
    return
  }

  // type === 'symlinkTarget'
  if (typeof check.path !== 'string') fail(levelId, `${field}.path`, 'must be a string for symlinkTarget')
  if (typeof check.target !== 'string') fail(levelId, `${field}.target`, 'must be a string for symlinkTarget')
}

function validateObjective(value: unknown, levelId: string, index: number): void {
  const field = `objectives[${index}]`
  const objective = requireRecord(value, levelId, field)
  requireNonEmptyString(objective.description, levelId, `${field}.description`)
  validateObjectiveCheck(objective.check, levelId, index)
}

export function validateLevel(raw: unknown, source: string): Level {
  const level = requireRecord(raw, source, '(root)')

  const id = requireNonEmptyString(level.id, source, 'id')
  requireNonEmptyString(level.title, id, 'title')
  requireNonEmptyString(level.description, id, 'description')

  const category = level.category
  if (typeof category !== 'string') fail(id, 'category', `must be a string, got ${JSON.stringify(category)}`)
  if (!VALID_CATEGORIES.has(category)) {
    fail(id, 'category', `must be "basics" or "challenges", got ${JSON.stringify(category)}`)
  }

  const maxCommands = level.maxCommands
  if (maxCommands !== undefined) {
    if (typeof maxCommands !== 'number') fail(id, 'maxCommands', 'must be a number when present')
    if (maxCommands <= 0) fail(id, 'maxCommands', 'must be a positive number when present')
  }

  validateInitialState(level.initialState, id)

  const objectives = level.objectives
  if (!Array.isArray(objectives)) fail(id, 'objectives', 'must be an array')
  if (objectives.length === 0) fail(id, 'objectives', 'must not be empty')
  objectives.forEach((objective, index) => validateObjective(objective, id, index))

  const hints = level.hints
  if (!Array.isArray(hints)) fail(id, 'hints', 'must be an array')
  if (hints.some((h) => typeof h !== 'string')) fail(id, 'hints', 'must be an array of strings')

  return level as unknown as Level
}
