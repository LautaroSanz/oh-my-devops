import type { Level } from './objectives'

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges', 'advanced'])
const VALID_RELEASE_STATUSES: ReadonlySet<string> = new Set(['deployed', 'uninstalled'])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'releaseStatus', 'releaseRevision', 'commandRan', 'releaseValue', 'hookRan',
])
const VALID_HOOKS: ReadonlySet<string> = new Set(['pre-install', 'post-upgrade'])
const VALID_VERBS: ReadonlySet<string> = new Set([
  'install', 'upgrade', 'rollback', 'uninstall', 'list', 'history',
  'repoAdd', 'repoList', 'repoRemove',
])

export class LevelValidationError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(levelId: string, field: string, reason: string): never {
  throw new LevelValidationError(`Invalid level "${levelId}": field "${field}" ${reason}`)
}

function validateObjectiveCheck(check: unknown, levelId: string, index: number): void {
  if (!isRecord(check)) {
    fail(levelId, `objectives[${index}].check`, 'must be an object')
  }

  const type = check.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    fail(
      levelId,
      `objectives[${index}].check.type`,
      `must be one of releaseStatus|releaseRevision|commandRan|releaseValue|hookRan (got ${JSON.stringify(type)})`,
    )
  }

  if (type === 'releaseStatus') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (typeof check.status !== 'string' || !VALID_RELEASE_STATUSES.has(check.status)) {
      fail(
        levelId,
        `objectives[${index}].check.status`,
        `must be one of deployed|uninstalled (got ${JSON.stringify(check.status)})`,
      )
    }
    if (check.namespace !== undefined && (typeof check.namespace !== 'string' || check.namespace.length === 0)) {
      fail(levelId, `objectives[${index}].check.namespace`, 'must be a non-empty string when present')
    }
  }

  if (type === 'releaseRevision') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (typeof check.revision !== 'number') {
      fail(levelId, `objectives[${index}].check.revision`, `must be a number (got ${JSON.stringify(check.revision)})`)
    }
    if (check.namespace !== undefined && (typeof check.namespace !== 'string' || check.namespace.length === 0)) {
      fail(levelId, `objectives[${index}].check.namespace`, 'must be a non-empty string when present')
    }
  }

  if (type === 'commandRan') {
    if (typeof check.verb !== 'string' || !VALID_VERBS.has(check.verb)) {
      fail(levelId, `objectives[${index}].check.verb`, `must be a valid helm verb (got ${JSON.stringify(check.verb)})`)
    }
  }

  if (type === 'releaseValue') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (typeof check.key !== 'string' || check.key.length === 0) {
      fail(levelId, `objectives[${index}].check.key`, 'must be a non-empty string')
    }
    if (typeof check.value !== 'string') {
      fail(levelId, `objectives[${index}].check.value`, `must be a string (got ${JSON.stringify(check.value)})`)
    }
  }

  if (type === 'hookRan') {
    if (typeof check.name !== 'string' || check.name.length === 0) {
      fail(levelId, `objectives[${index}].check.name`, 'must be a non-empty string')
    }
    if (typeof check.hook !== 'string' || !VALID_HOOKS.has(check.hook)) {
      fail(
        levelId,
        `objectives[${index}].check.hook`,
        `must be one of pre-install|post-upgrade (got ${JSON.stringify(check.hook)})`,
      )
    }
  }
}

export function assertValidLevel(data: unknown): asserts data is Level {
  if (!isRecord(data)) {
    throw new LevelValidationError('Invalid level: expected an object')
  }

  const id = data.id
  if (typeof id !== 'string' || id.length === 0) {
    throw new LevelValidationError(`Invalid level: field "id" must be a non-empty string (got ${JSON.stringify(id)})`)
  }

  if (typeof data.title !== 'string' || data.title.length === 0) {
    fail(id, 'title', 'must be a non-empty string')
  }

  if (typeof data.description !== 'string') {
    fail(id, 'description', 'must be a string')
  }

  if (typeof data.category !== 'string' || !VALID_CATEGORIES.has(data.category)) {
    fail(id, 'category', `must be one of basics|challenges|advanced (got ${JSON.stringify(data.category)})`)
  }

  const initialState = data.initialState
  if (!isRecord(initialState)) {
    fail(id, 'initialState', 'must be an object')
  }
  if (!isRecord(initialState.releases)) {
    fail(id, 'initialState.releases', 'must be an object')
  }
  if (!isRecord(initialState.availableCharts)) {
    fail(id, 'initialState.availableCharts', 'must be an object')
  }
  if (initialState.repositories !== undefined && !isRecord(initialState.repositories)) {
    fail(id, 'initialState.repositories', 'must be an object when present')
  }
  if (initialState.chartDependencies !== undefined && !isRecord(initialState.chartDependencies)) {
    fail(id, 'initialState.chartDependencies', 'must be an object when present')
  }
  if (initialState.chartHooks !== undefined && !isRecord(initialState.chartHooks)) {
    fail(id, 'initialState.chartHooks', 'must be an object when present')
  }

  const objectives = data.objectives
  if (!Array.isArray(objectives) || objectives.length === 0) {
    fail(id, 'objectives', 'must be a non-empty array')
  }
  objectives.forEach((obj: unknown, index: number) => {
    if (!isRecord(obj)) {
      fail(id, `objectives[${index}]`, 'must be an object')
    }
    if (typeof obj.description !== 'string' || obj.description.length === 0) {
      fail(id, `objectives[${index}].description`, 'must be a non-empty string')
    }
    validateObjectiveCheck(obj.check, id, index)
  })

  const hints = data.hints
  if (!Array.isArray(hints) || hints.some((h: unknown) => typeof h !== 'string')) {
    fail(id, 'hints', 'must be an array of strings')
  }

  if (data.maxCommands !== undefined && (typeof data.maxCommands !== 'number' || data.maxCommands <= 0)) {
    fail(id, 'maxCommands', `must be a positive number when present (got ${JSON.stringify(data.maxCommands)})`)
  }
}
