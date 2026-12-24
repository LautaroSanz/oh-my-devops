import type { Level, ObjectiveCheck } from './objectives'

const VALID_STATUSES: ReadonlySet<string> = new Set(['planned', 'applied', 'drifted', 'unmanaged'])
const VALID_VERBS: ReadonlySet<string> = new Set([
  'plan', 'apply', 'destroy', 'state', 'show', 'import',
  'varSet', 'varList', 'workspaceNew', 'workspaceSelect', 'workspaceList', 'stateLock', 'stateUnlock',
])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'resourceStatus',
  'allSynced',
  'resourceNotExists',
  'commandRan',
  'moduleSynced',
  'variableEquals',
  'workspaceIs',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((v) => typeof v === 'string')
}

function isVariableState(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (typeof value.value !== 'string') return false
  if (value.allowedValues !== undefined) {
    if (!Array.isArray(value.allowedValues) || !value.allowedValues.every((v) => typeof v === 'string')) return false
  }
  return true
}

function validateVariables(value: unknown, errors: string[]): void {
  if (value === undefined) return
  if (!isRecord(value)) {
    errors.push('initialState.variables must be an object when present')
    return
  }
  for (const [key, v] of Object.entries(value)) {
    if (!isVariableState(v)) errors.push(`initialState.variables.${key} must be { value: string; allowedValues?: string[] }`)
  }
}

function validateResourceState(value: unknown, key: string, errors: string[], labelPrefix = 'resources'): void {
  if (!isRecord(value)) {
    errors.push(`${labelPrefix}.${key} must be an object`)
    return
  }

  const type = value.type
  const name = value.name

  if (typeof type !== 'string' || type === '') errors.push(`${labelPrefix}.${key}.type must be a non-empty string`)
  if (typeof name !== 'string' || name === '') errors.push(`${labelPrefix}.${key}.name must be a non-empty string`)
  if (!isStringRecord(value.attributes)) {
    errors.push(`${labelPrefix}.${key}.attributes must be a Record<string, string>`)
  }
  if (!isStringRecord(value.desiredAttributes)) {
    errors.push(`${labelPrefix}.${key}.desiredAttributes must be a Record<string, string>`)
  }
  if (typeof value.status !== 'string' || !VALID_STATUSES.has(value.status)) {
    errors.push(`${labelPrefix}.${key}.status must be one of: ${[...VALID_STATUSES].join(', ')}`)
  }
  if (value.dependsOn !== undefined) {
    if (!Array.isArray(value.dependsOn) || !value.dependsOn.every((d) => typeof d === 'string')) {
      errors.push(`${labelPrefix}.${key}.dependsOn must be an array of strings when present`)
    }
  }
  if (value.module !== undefined && (typeof value.module !== 'string' || value.module === '')) {
    errors.push(`${labelPrefix}.${key}.module must be a non-empty string when present`)
  }
  if (typeof type === 'string' && typeof name === 'string') {
    const expectedKey = `${type}.${name}`
    if (expectedKey !== key) errors.push(`${labelPrefix}.${key} key does not match type.name ("${expectedKey}")`)
  }
}

function validateInitialState(value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push('initialState must be an object')
    return
  }

  const resources = value.resources
  if (!isRecord(resources)) {
    errors.push('initialState.resources must be an object')
    return
  }

  for (const [key, resource] of Object.entries(resources)) {
    validateResourceState(resource, key, errors)
  }

  validateVariables(value.variables, errors)

  if (value.currentWorkspace !== undefined && (typeof value.currentWorkspace !== 'string' || value.currentWorkspace === '')) {
    errors.push('initialState.currentWorkspace must be a non-empty string when present')
  }
  validateWorkspaces(value.workspaces, errors)
  validateLock(value.lock, errors, 'initialState.lock')
  validateWorkspaceLocks(value.workspaceLocks, errors)
}

function validateLock(value: unknown, errors: string[], label: string): void {
  if (value === undefined || value === null) return
  if (!isRecord(value) || typeof value.holder !== 'string' || value.holder === '') {
    errors.push(`${label} must be null or { holder: string } when present`)
  }
}

function validateWorkspaceLocks(value: unknown, errors: string[]): void {
  if (value === undefined) return
  if (!isRecord(value)) {
    errors.push('initialState.workspaceLocks must be an object when present')
    return
  }
  for (const [wsName, lock] of Object.entries(value)) {
    validateLock(lock, errors, `initialState.workspaceLocks.${wsName}`)
  }
}

function validateWorkspaces(value: unknown, errors: string[]): void {
  if (value === undefined) return
  if (!isRecord(value)) {
    errors.push('initialState.workspaces must be an object when present')
    return
  }
  for (const [wsName, resources] of Object.entries(value)) {
    if (!isRecord(resources)) {
      errors.push(`initialState.workspaces.${wsName} must be an object`)
      continue
    }
    for (const [key, resource] of Object.entries(resources)) {
      validateResourceState(resource, key, errors, `workspaces.${wsName}`)
    }
  }
}

function validateObjectiveCheck(value: unknown, index: number, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`objectives[${index}].check must be an object`)
    return
  }

  const type = value.type
  if (typeof type !== 'string' || !VALID_CHECK_TYPES.has(type)) {
    errors.push(`objectives[${index}].check.type must be one of: ${[...VALID_CHECK_TYPES].join(', ')}`)
    return
  }

  const checkType = type as ObjectiveCheck['type']

  if (checkType === 'resourceStatus') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
    if (typeof value.status !== 'string' || !VALID_STATUSES.has(value.status)) {
      errors.push(`objectives[${index}].check.status must be one of: ${[...VALID_STATUSES].join(', ')}`)
    }
  } else if (checkType === 'resourceNotExists') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
  } else if (checkType === 'commandRan') {
    if (typeof value.verb !== 'string' || !VALID_VERBS.has(value.verb)) {
      errors.push(`objectives[${index}].check.verb must be one of: ${[...VALID_VERBS].join(', ')}`)
    }
    if (value.name !== undefined && typeof value.name !== 'string') {
      errors.push(`objectives[${index}].check.name must be a string when present`)
    }
  } else if (checkType === 'variableEquals') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
    if (typeof value.value !== 'string') {
      errors.push(`objectives[${index}].check.value must be a string`)
    }
  } else if (checkType === 'moduleSynced') {
    if (typeof value.module !== 'string' || value.module === '') {
      errors.push(`objectives[${index}].check.module must be a non-empty string`)
    }
  } else if (checkType === 'workspaceIs') {
    if (typeof value.name !== 'string' || value.name === '') {
      errors.push(`objectives[${index}].check.name must be a non-empty string`)
    }
  }
}

function validateObjectives(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push('objectives must be an array')
    return
  }

  value.forEach((obj, index) => {
    if (!isRecord(obj)) {
      errors.push(`objectives[${index}] must be an object`)
      return
    }
    if (typeof obj.description !== 'string' || obj.description === '') {
      errors.push(`objectives[${index}].description must be a non-empty string`)
    }
    validateObjectiveCheck(obj.check, index, errors)
  })
}

export function validateLevel(data: unknown): string[] {
  const errors: string[] = []

  if (!isRecord(data)) {
    return ['level must be an object']
  }

  if (typeof data.id !== 'string' || data.id === '') errors.push('id must be a non-empty string')
  if (typeof data.title !== 'string' || data.title === '') errors.push('title must be a non-empty string')
  if (typeof data.description !== 'string') errors.push('description must be a string')

  validateInitialState(data.initialState, errors)
  validateObjectives(data.objectives, errors)

  const hints = data.hints
  if (!Array.isArray(hints) || !hints.every((h) => typeof h === 'string')) {
    errors.push('hints must be an array of strings')
  }

  const maxCommands = data.maxCommands
  if (maxCommands !== undefined && (typeof maxCommands !== 'number' || maxCommands <= 0)) {
    errors.push('maxCommands must be a positive number when present')
  }

  return errors
}

export function isValidLevel(data: unknown): data is Level {
  return validateLevel(data).length === 0
}

export function assertValidLevel(data: unknown, sourceLabel?: string): Level {
  const errors = validateLevel(data)
  if (errors.length > 0) {
    const label = sourceLabel ?? (isRecord(data) && typeof data.id === 'string' ? data.id : 'unknown')
    const message = `Invalid level "${label}": ${errors.join('; ')}`
    console.error(message)
    throw new Error(message)
  }
  return data as Level
}
