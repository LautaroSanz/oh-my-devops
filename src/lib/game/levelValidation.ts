import { STORAGE_CLASSES } from '../engine/cloud'
import { VALID_VERBS } from '../engine/parser'
import { LEVEL_CATEGORIES } from './objectives'
import type { Level, ObjectiveCheck } from './objectives'

const VALID_CATEGORIES: ReadonlySet<string> = new Set(LEVEL_CATEGORIES)
const VALID_INSTANCE_STATUSES: ReadonlySet<string> = new Set(['running', 'stopped'])
const VALID_STORAGE_CLASSES: ReadonlySet<string> = new Set(STORAGE_CLASSES)
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'instanceStatus',
  'iamGrantExists',
  'autoscaleConfig',
  'commandRan',
  'bucketStorageClass',
  'costUnderBudget',
  'autoscaleCurrentInstances',
  'iamAccessCheck',
  'resourceTagged',
])
const VALID_RESOURCE_KINDS: ReadonlySet<string> = new Set(['instance', 'bucket'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((v) => typeof v === 'string')
}

function describeLevel(level: Record<string, unknown>): string {
  return typeof level.id === 'string' && level.id.length > 0 ? level.id : '<no id>'
}

function validateInstance(id: string, name: string, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': instance '${name}' is not an object`)
    return
  }
  if (typeof value.name !== 'string') errors.push(`level '${id}': instance '${name}'.name must be a string`)
  if (typeof value.zone !== 'string') errors.push(`level '${id}': instance '${name}'.zone must be a string`)
  if (typeof value.size !== 'string') errors.push(`level '${id}': instance '${name}'.size must be a string`)
  if (typeof value.status !== 'string' || !VALID_INSTANCE_STATUSES.has(value.status)) {
    errors.push(`level '${id}': instance '${name}'.status must be 'running' or 'stopped'`)
  }
  if (value.tags !== undefined && !isStringRecord(value.tags)) {
    errors.push(`level '${id}': instance '${name}'.tags must be a Record<string, string> when present`)
  }
}

function validateBucket(id: string, name: string, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': bucket '${name}' is not an object`)
    return
  }
  if (typeof value.name !== 'string') errors.push(`level '${id}': bucket '${name}'.name must be a string`)
  if (typeof value.region !== 'string') errors.push(`level '${id}': bucket '${name}'.region must be a string`)
  if (value.storageClass !== undefined && (typeof value.storageClass !== 'string' || !VALID_STORAGE_CLASSES.has(value.storageClass))) {
    errors.push(`level '${id}': bucket '${name}'.storageClass must be one of ${[...STORAGE_CLASSES].join(', ')} when present`)
  }
  if (value.lifecycleRule !== undefined) {
    const rule = value.lifecycleRule
    const validRule =
      isRecord(rule) &&
      typeof rule.ticksRemaining === 'number' &&
      typeof rule.targetClass === 'string' &&
      VALID_STORAGE_CLASSES.has(rule.targetClass)
    if (!validRule) {
      errors.push(`level '${id}': bucket '${name}'.lifecycleRule must be { targetClass, ticksRemaining } when present`)
    }
  }
  if (value.tags !== undefined && !isStringRecord(value.tags)) {
    errors.push(`level '${id}': bucket '${name}'.tags must be a Record<string, string> when present`)
  }
}

function validateIamGrant(id: string, index: number, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': iamGrants[${index}] is not an object`)
    return
  }
  if (typeof value.principal !== 'string') errors.push(`level '${id}': iamGrants[${index}].principal must be a string`)
  if (typeof value.role !== 'string') errors.push(`level '${id}': iamGrants[${index}].role must be a string`)
  if (value.effect !== undefined && value.effect !== 'allow' && value.effect !== 'deny') {
    errors.push(`level '${id}': iamGrants[${index}].effect must be 'allow' or 'deny' when present`)
  }
}

function validateInitialState(id: string, value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`level '${id}': 'initialState' must be an object`)
    return
  }

  if (!isRecord(value.instances)) {
    errors.push(`level '${id}': 'initialState.instances' must be an object`)
  } else {
    for (const [name, instance] of Object.entries(value.instances)) {
      validateInstance(id, name, instance, errors)
    }
  }

  if (!isRecord(value.buckets)) {
    errors.push(`level '${id}': 'initialState.buckets' must be an object`)
  } else {
    for (const [name, bucket] of Object.entries(value.buckets)) {
      validateBucket(id, name, bucket, errors)
    }
  }

  if (!Array.isArray(value.iamGrants)) {
    errors.push(`level '${id}': 'initialState.iamGrants' must be an array`)
  } else {
    value.iamGrants.forEach((grant, index) => validateIamGrant(id, index, grant, errors))
  }

  if (value.autoscale !== null) {
    const autoscale = value.autoscale
    if (!isRecord(autoscale) || typeof autoscale.min !== 'number' || typeof autoscale.max !== 'number') {
      errors.push(`level '${id}': 'initialState.autoscale' must be null or { min: number, max: number }`)
    } else if (autoscale.currentInstances !== undefined && typeof autoscale.currentInstances !== 'number') {
      errors.push(`level '${id}': 'initialState.autoscale.currentInstances' must be a number when present`)
    }
  }

  if (value.load !== undefined && typeof value.load !== 'number') {
    errors.push(`level '${id}': 'initialState.load' must be a number when present`)
  }
}

function validateObjectiveCheck(id: string, index: number, check: unknown, errors: string[]): void {
  if (!isRecord(check)) {
    errors.push(`level '${id}': objectives[${index}].check is not an object`)
    return
  }
  if (typeof check.type !== 'string' || !VALID_CHECK_TYPES.has(check.type)) {
    errors.push(`level '${id}': objectives[${index}].check.type is invalid: ${String(check.type)}`)
    return
  }

  switch (check.type as ObjectiveCheck['type']) {
    case 'instanceStatus':
      if (typeof check.name !== 'string') errors.push(`level '${id}': objectives[${index}].check.name must be a string`)
      if (typeof check.status !== 'string' || !VALID_INSTANCE_STATUSES.has(check.status)) {
        errors.push(`level '${id}': objectives[${index}].check.status must be 'running' or 'stopped'`)
      }
      break
    case 'iamGrantExists':
      if (typeof check.principal !== 'string') errors.push(`level '${id}': objectives[${index}].check.principal must be a string`)
      if (typeof check.role !== 'string') errors.push(`level '${id}': objectives[${index}].check.role must be a string`)
      break
    case 'autoscaleConfig':
      if (typeof check.min !== 'number') errors.push(`level '${id}': objectives[${index}].check.min must be a number`)
      if (typeof check.max !== 'number') errors.push(`level '${id}': objectives[${index}].check.max must be a number`)
      break
    case 'commandRan':
      if (typeof check.verb !== 'string' || !VALID_VERBS.has(check.verb)) {
        errors.push(`level '${id}': objectives[${index}].check.verb is invalid: ${String(check.verb)}`)
      }
      if (check.name !== undefined && typeof check.name !== 'string') {
        errors.push(`level '${id}': objectives[${index}].check.name must be a string when present`)
      }
      break
    case 'bucketStorageClass':
      if (typeof check.name !== 'string') errors.push(`level '${id}': objectives[${index}].check.name must be a string`)
      if (typeof check.storageClass !== 'string' || !VALID_STORAGE_CLASSES.has(check.storageClass)) {
        errors.push(`level '${id}': objectives[${index}].check.storageClass must be one of ${[...STORAGE_CLASSES].join(', ')}`)
      }
      break
    case 'costUnderBudget':
      if (typeof check.maxHourlyCost !== 'number') {
        errors.push(`level '${id}': objectives[${index}].check.maxHourlyCost must be a number`)
      }
      break
    case 'autoscaleCurrentInstances':
      if (typeof check.count !== 'number') {
        errors.push(`level '${id}': objectives[${index}].check.count must be a number`)
      }
      break
    case 'iamAccessCheck':
      if (typeof check.principal !== 'string') errors.push(`level '${id}': objectives[${index}].check.principal must be a string`)
      if (typeof check.action !== 'string') errors.push(`level '${id}': objectives[${index}].check.action must be a string`)
      if (typeof check.expected !== 'boolean') errors.push(`level '${id}': objectives[${index}].check.expected must be a boolean`)
      break
    case 'resourceTagged':
      if (typeof check.kind !== 'string' || !VALID_RESOURCE_KINDS.has(check.kind)) {
        errors.push(`level '${id}': objectives[${index}].check.kind must be 'instance' or 'bucket'`)
      }
      if (typeof check.name !== 'string') errors.push(`level '${id}': objectives[${index}].check.name must be a string`)
      if (typeof check.key !== 'string') errors.push(`level '${id}': objectives[${index}].check.key must be a string`)
      if (typeof check.value !== 'string') errors.push(`level '${id}': objectives[${index}].check.value must be a string`)
      break
  }
}

function validateObjectives(id: string, value: unknown, errors: string[]): void {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`level '${id}': 'objectives' must be a non-empty array`)
    return
  }

  value.forEach((objective, index) => {
    if (!isRecord(objective)) {
      errors.push(`level '${id}': objectives[${index}] is not an object`)
      return
    }
    if (typeof objective.description !== 'string' || objective.description.length === 0) {
      errors.push(`level '${id}': objectives[${index}].description must be a non-empty string`)
    }
    validateObjectiveCheck(id, index, objective.check, errors)
  })
}

function validateHints(id: string, value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push(`level '${id}': 'hints' must be an array`)
    return
  }
  value.forEach((hint, index) => {
    if (typeof hint !== 'string') errors.push(`level '${id}': hints[${index}] must be a string`)
  })
}

export function collectLevelErrors(data: unknown): string[] {
  if (!isRecord(data)) return ['level is not an object']

  const errors: string[] = []
  const id = describeLevel(data)

  if (typeof data.id !== 'string' || data.id.length === 0) {
    errors.push(`level '${id}': 'id' must be a non-empty string`)
  }
  if (typeof data.title !== 'string' || data.title.length === 0) {
    errors.push(`level '${id}': 'title' must be a non-empty string`)
  }
  if (typeof data.description !== 'string') {
    errors.push(`level '${id}': 'description' must be a string`)
  }
  if (typeof data.category !== 'string' || !VALID_CATEGORIES.has(data.category)) {
    errors.push(`level '${id}': 'category' must be one of ${LEVEL_CATEGORIES.join(', ')}`)
  }
  if (data.maxCommands !== undefined && (typeof data.maxCommands !== 'number' || data.maxCommands <= 0)) {
    errors.push(`level '${id}': 'maxCommands' must be a positive number when present`)
  }

  validateInitialState(id, data.initialState, errors)
  validateObjectives(id, data.objectives, errors)
  validateHints(id, data.hints, errors)

  return errors
}

export function isValidLevel(data: unknown): data is Level {
  return collectLevelErrors(data).length === 0
}

export function assertValidLevel(data: unknown): Level {
  const errors = collectLevelErrors(data)
  if (errors.length > 0) {
    throw new Error(`Invalid level content:\n${errors.map((e) => `  - ${e}`).join('\n')}`)
  }
  return data as Level
}
