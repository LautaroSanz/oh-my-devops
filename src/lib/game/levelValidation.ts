import type { Level, Objective, ObjectiveCheck, LevelCategory } from './objectives'
import type {
  MonitoringState,
  AlertRule,
  LogLine,
  MonVerb,
  AlertStatus,
  MetricType,
  LabeledMetric,
  SloRule,
  AlertCondition,
} from '../engine/monitoring'

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges', 'advanced'])
const VALID_VERBS: ReadonlySet<string> = new Set([
  'metrics',
  'metricsSet',
  'logs',
  'alertCreate',
  'alertList',
  'ack',
  'tick',
  'record',
  'sloCreate',
  'sloRead',
  'silence',
])
const VALID_ALERT_STATUSES: ReadonlySet<string> = new Set(['ok', 'pending', 'firing', 'acked', 'resolved', 'silenced'])

function fail(levelId: string, field: string, reason: string): never {
  const message = `Invalid level "${levelId}": field "${field}" ${reason}`
  console.error(message)
  throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

function requireNonEmptyString(value: unknown, levelId: string, field: string): string {
  if (typeof value !== 'string') fail(levelId, field, 'must be a non-empty string')
  if (value.length === 0) fail(levelId, field, 'must be a non-empty string')
  return value
}

function requireCategory(value: unknown, levelId: string, field: string): LevelCategory {
  const allowed = `must be one of: ${[...VALID_CATEGORIES].join(', ')}`
  if (typeof value !== 'string') fail(levelId, field, allowed)
  if (!VALID_CATEGORIES.has(value)) fail(levelId, field, allowed)
  return value as LevelCategory
}

function requireAlertStatus(value: unknown, levelId: string, field: string): AlertStatus {
  const allowed = `must be one of: ${[...VALID_ALERT_STATUSES].join(', ')}`
  if (typeof value !== 'string') fail(levelId, field, allowed)
  if (!VALID_ALERT_STATUSES.has(value)) fail(levelId, field, allowed)
  return value as AlertStatus
}

function validateMetrics(value: unknown, levelId: string, field: string): Record<string, number> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object of metric name to number')
  for (const [key, metricValue] of Object.entries(value)) {
    if (typeof metricValue !== 'number') fail(levelId, `${field}.${key}`, 'must be a number')
  }
  return value as Record<string, number>
}

function validateAlertCondition(value: unknown, levelId: string, field: string): AlertCondition {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.threshold !== 'number') fail(levelId, `${field}.threshold`, 'must be a number')
  return { metric, threshold: value.threshold }
}

function validateAlertRule(value: unknown, levelId: string, field: string): AlertRule {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.threshold !== 'number') fail(levelId, `${field}.threshold`, 'must be a number')
  const threshold = value.threshold as number
  const status = requireAlertStatus(value.status, levelId, `${field}.status`)

  const rule: AlertRule = { name, metric, threshold, status }

  if (value.additionalConditions !== undefined) {
    if (!Array.isArray(value.additionalConditions)) fail(levelId, `${field}.additionalConditions`, 'must be an array when present')
    rule.additionalConditions = value.additionalConditions.map((c, i) => validateAlertCondition(c, levelId, `${field}.additionalConditions[${i}]`))
  }
  if (value.forCycles !== undefined) {
    if (typeof value.forCycles !== 'number') fail(levelId, `${field}.forCycles`, 'must be a number when present')
    rule.forCycles = value.forCycles
  }
  if (value.pendingSince !== undefined) {
    if (typeof value.pendingSince !== 'number') fail(levelId, `${field}.pendingSince`, 'must be a number when present')
    rule.pendingSince = value.pendingSince
  }
  if (value.silencedUntil !== undefined) {
    if (typeof value.silencedUntil !== 'number') fail(levelId, `${field}.silencedUntil`, 'must be a number when present')
    rule.silencedUntil = value.silencedUntil
  }

  return rule
}

function validateAlerts(value: unknown, levelId: string, field: string): Record<string, AlertRule> {
  if (!isRecord(value)) fail(levelId, field, 'must be an object of alert name to AlertRule')
  const alerts: Record<string, AlertRule> = {}
  for (const [key, rule] of Object.entries(value)) {
    alerts[key] = validateAlertRule(rule, levelId, `${field}.${key}`)
  }
  return alerts
}

function validateLogLine(value: unknown, levelId: string, field: string): LogLine {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const service = requireNonEmptyString(value.service, levelId, `${field}.service`)
  const message = requireNonEmptyString(value.message, levelId, `${field}.message`)
  return { service, message }
}

function validateLogs(value: unknown, levelId: string, field: string): LogLine[] {
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array')
  return value.map((entry, i) => validateLogLine(entry, levelId, `${field}[${i}]`))
}

const VALID_METRIC_TYPES: ReadonlySet<string> = new Set(['counter', 'gauge', 'histogram'])

function validateLabeledMetric(value: unknown, levelId: string, field: string): LabeledMetric {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const allowedTypes = `must be one of: ${[...VALID_METRIC_TYPES].join(', ')}`
  if (typeof value.type !== 'string' || !VALID_METRIC_TYPES.has(value.type)) fail(levelId, `${field}.type`, allowedTypes)
  if (!isRecord(value.labels)) fail(levelId, `${field}.labels`, 'must be an object of string to string')
  const labels: Record<string, string> = {}
  for (const [k, v] of Object.entries(value.labels)) {
    if (typeof v !== 'string') fail(levelId, `${field}.labels.${k}`, 'must be a string')
    labels[k] = v
  }
  if (typeof value.value !== 'number') fail(levelId, `${field}.value`, 'must be a number')
  return { name, type: value.type as MetricType, labels, value: value.value }
}

function validateLabeledMetrics(value: unknown, levelId: string, field: string): LabeledMetric[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array when present')
  return value.map((entry, i) => validateLabeledMetric(entry, levelId, `${field}[${i}]`))
}

function validateSloRule(value: unknown, levelId: string, field: string): SloRule {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
  const metric = requireNonEmptyString(value.metric, levelId, `${field}.metric`)
  if (typeof value.target !== 'number') fail(levelId, `${field}.target`, 'must be a number')
  return { name, metric, target: value.target }
}

function validateSlos(value: unknown, levelId: string, field: string): Record<string, SloRule> {
  if (value === undefined) return {}
  if (!isRecord(value)) fail(levelId, field, 'must be an object of slo name to SloRule when present')
  const slos: Record<string, SloRule> = {}
  for (const [key, rule] of Object.entries(value)) {
    slos[key] = validateSloRule(rule, levelId, `${field}.${key}`)
  }
  return slos
}

function validateInitialState(value: unknown, levelId: string): MonitoringState {
  const field = 'initialState'
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const tick = value.tick
  if (tick !== undefined && typeof tick !== 'number') fail(levelId, `${field}.tick`, 'must be a number when present')
  return {
    metrics: validateMetrics(value.metrics, levelId, `${field}.metrics`),
    labeledMetrics: validateLabeledMetrics(value.labeledMetrics, levelId, `${field}.labeledMetrics`),
    alerts: validateAlerts(value.alerts, levelId, `${field}.alerts`),
    slos: validateSlos(value.slos, levelId, `${field}.slos`),
    logs: validateLogs(value.logs, levelId, `${field}.logs`),
    tick: typeof tick === 'number' ? tick : 0,
  }
}

function validateObjectiveCheck(value: unknown, levelId: string, field: string): ObjectiveCheck {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')

  if (value.type === 'commandRan') {
    const allowedVerbs = `must be one of: ${[...VALID_VERBS].join(', ')}`
    if (typeof value.verb !== 'string') fail(levelId, `${field}.verb`, allowedVerbs)
    if (!VALID_VERBS.has(value.verb)) fail(levelId, `${field}.verb`, allowedVerbs)
    if (value.name !== undefined && typeof value.name !== 'string') {
      fail(levelId, `${field}.name`, 'must be a string when present')
    }
    return { type: 'commandRan', verb: value.verb as MonVerb, name: value.name as string | undefined }
  }

  if (value.type === 'alertStatus') {
    const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
    const status = requireAlertStatus(value.status, levelId, `${field}.status`)
    return { type: 'alertStatus', name, status }
  }

  if (value.type === 'metricValue') {
    const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
    if (typeof value.value !== 'number') fail(levelId, `${field}.value`, 'must be a number')
    return { type: 'metricValue', name, value: value.value }
  }

  if (value.type === 'sloBudget') {
    const name = requireNonEmptyString(value.name, levelId, `${field}.name`)
    if (typeof value.minBudget !== 'number') fail(levelId, `${field}.minBudget`, 'must be a number')
    return { type: 'sloBudget', name, minBudget: value.minBudget }
  }

  return fail(levelId, `${field}.type`, 'must be one of: commandRan, alertStatus, metricValue, sloBudget')
}

function validateObjective(value: unknown, levelId: string, field: string): Objective {
  if (!isRecord(value)) fail(levelId, field, 'must be an object')
  const description = requireNonEmptyString(value.description, levelId, `${field}.description`)
  const check = validateObjectiveCheck(value.check, levelId, `${field}.check`)
  return { description, check }
}

function validateObjectives(value: unknown, levelId: string): Objective[] {
  const field = 'objectives'
  if (!Array.isArray(value)) fail(levelId, field, 'must be a non-empty array')
  if (value.length === 0) fail(levelId, field, 'must be a non-empty array')
  return value.map((entry, i) => validateObjective(entry, levelId, `${field}[${i}]`))
}

function validateMaxCommands(value: unknown, levelId: string, field: string): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number') fail(levelId, field, 'must be a positive number when present')
  if (value <= 0) fail(levelId, field, 'must be a positive number when present')
  return value
}

export function validateLevel(data: unknown): Level {
  if (!isRecord(data)) {
    const message = `Invalid level: expected an object, got ${typeof data}`
    console.error(message)
    throw new Error(message)
  }

  const rawId = data.id
  if (typeof rawId !== 'string') fail('(unknown id)', 'id', 'must be a non-empty string')
  if (rawId.length === 0) fail('(unknown id)', 'id', 'must be a non-empty string')
  const id = rawId

  const title = requireNonEmptyString(data.title, id, 'title')
  const description = requireNonEmptyString(data.description, id, 'description')
  const category = requireCategory(data.category, id, 'category')
  const initialState = validateInitialState(data.initialState, id)
  const objectives = validateObjectives(data.objectives, id)
  if (!isStringArray(data.hints)) fail(id, 'hints', 'must be an array of strings')
  const hints = data.hints
  const maxCommands = validateMaxCommands(data.maxCommands, id, 'maxCommands')

  return { id, title, description, category, initialState, objectives, hints, maxCommands }
}
