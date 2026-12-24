import type { MonitoringState, AlertRule, ParsedCommand, CommandResult, SloRule } from './monitoring'

// Guards Record lookups against Object.prototype's own properties (constructor,
// toString, hasOwnProperty, etc.) so a player typing one of those names as a
// metric or alert-rule name can't get a false "exists" hit off the inherited
// value instead of the expected "not found" error.
function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key)
}

function formatLabels(labels: Record<string, string>): string {
  return Object.entries(labels).map(([k, v]) => `${k}="${v}"`).join(',')
}

function conditionHolds(rule: AlertRule, state: MonitoringState): boolean {
  const primary = hasOwn(state.metrics, rule.metric) ? state.metrics[rule.metric] : undefined
  if (primary === undefined || !(primary > rule.threshold)) return false
  for (const cond of rule.additionalConditions ?? []) {
    const value = hasOwn(state.metrics, cond.metric) ? state.metrics[cond.metric] : undefined
    if (value === undefined || !(value > cond.threshold)) return false
  }
  return true
}

// Single source of truth for alert-status transitions. Reused by `alert create`'s initial
// computation (called with currentTick = state.tick, i.e. 0) and by every subsequent `mon tick`.
//
// State machine:
//   ok/resolved -> pending (if forCycles set) or firing (if not) -> resolved (once condition clears)
//   pending -> firing (once forCycles have elapsed) or back to ok (if condition clears first)
//   firing/acked -> resolved (once condition clears); otherwise unchanged
//   silenced -> unchanged until silencedUntil is reached, then re-evaluated as if freshly 'ok'
//               (falls through to firing/pending immediately if the condition still holds)
function reevaluateAlert(rule: AlertRule, state: MonitoringState, currentTick: number): AlertRule {
  if (rule.status === 'silenced') {
    if (rule.silencedUntil !== undefined && currentTick >= rule.silencedUntil) {
      return reevaluateAlert({ ...rule, status: 'ok', silencedUntil: undefined }, state, currentTick)
    }
    return rule
  }

  const holds = conditionHolds(rule, state)

  if (rule.status === 'ok' || rule.status === 'resolved') {
    if (!holds) return { ...rule, status: 'ok' }
    if (!rule.forCycles) return { ...rule, status: 'firing' }
    return { ...rule, status: 'pending', pendingSince: currentTick }
  }

  if (rule.status === 'pending') {
    if (!holds) return { ...rule, status: 'ok', pendingSince: undefined }
    const since = rule.pendingSince ?? currentTick
    if (currentTick - since >= (rule.forCycles ?? 0)) return { ...rule, status: 'firing', pendingSince: undefined }
    return rule
  }

  if (rule.status === 'firing' || rule.status === 'acked') {
    if (!holds) return { ...rule, status: 'resolved' }
    return rule
  }

  return rule
}

export function createMonitoringState(): MonitoringState {
  return { metrics: {}, labeledMetrics: [], alerts: {}, slos: {}, logs: [], tick: 0 }
}

function handleMetrics(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon metrics" requires a metric name.', error: true }
  }

  if (cmd.labels) {
    const matches = state.labeledMetrics.filter(
      (m) => m.name === cmd.name && Object.entries(cmd.labels!).every(([k, v]) => m.labels[k] === v),
    )
    if (matches.length === 0) {
      return { state, output: `Error: no series found for ${cmd.name}{${formatLabels(cmd.labels)}}`, error: true }
    }
    if (matches.length > 1) {
      return { state, output: `Error: ambiguous selector, ${matches.length} series match ${cmd.name}{${formatLabels(cmd.labels)}}`, error: true }
    }
    return { state, output: `${cmd.name}{${formatLabels(matches[0].labels)}} = ${matches[0].value}` }
  }

  if (!hasOwn(state.metrics, cmd.name)) {
    return { state, output: `Error: metric not found: ${cmd.name}`, error: true }
  }

  const value = state.metrics[cmd.name]
  return { state, output: `${cmd.name} = ${value}` }
}

function handleLogs(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon logs" requires a service name.', error: true }
  }

  const matches = state.logs.filter((line) => line.service === cmd.name)
  if (matches.length === 0) {
    return { state, output: `No hay logs para el servicio "${cmd.name}".` }
  }

  return { state, output: matches.map((line) => `[${line.service}] ${line.message}`).join('\n') }
}

function handleAlertCreate(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.metric || cmd.threshold === undefined) {
    return { state, output: '"mon alert create" requires a name, a metric and a threshold.', error: true }
  }

  if (hasOwn(state.alerts, cmd.name)) {
    return { state, output: `Error: alert rule "${cmd.name}" already exists.`, error: true }
  }

  if (!hasOwn(state.metrics, cmd.metric)) {
    return { state, output: `Error: metric not found: ${cmd.metric}`, error: true }
  }

  const draft: AlertRule = {
    name: cmd.name,
    metric: cmd.metric,
    threshold: cmd.threshold,
    status: 'ok',
    forCycles: cmd.forCycles,
  }
  const rule = reevaluateAlert(draft, state, state.tick)

  return {
    state: { ...state, alerts: { ...state.alerts, [cmd.name]: rule } },
    output: `Alert rule "${cmd.name}" created on ${cmd.metric} (threshold ${cmd.threshold}) — status: ${rule.status}.`,
  }
}

function formatAlertSince(rule: AlertRule): string {
  if (rule.status === 'pending') {
    return rule.pendingSince !== undefined ? `pending since tick ${rule.pendingSince}` : '<none>'
  }
  if (rule.status === 'silenced') {
    return rule.silencedUntil !== undefined ? `until tick ${rule.silencedUntil}` : '<none>'
  }
  return '<none>'
}

function handleAlertList(state: MonitoringState): CommandResult {
  const rules = Object.values(state.alerts)
  if (rules.length === 0) return { state, output: 'No hay reglas de alerta creadas.' }

  const header = `${'NAME'.padEnd(20)}${'METRIC'.padEnd(20)}${'THRESHOLD'.padEnd(11)}${'STATUS'.padEnd(11)}SINCE`
  const lines = rules.map(
    (r) => `${r.name.padEnd(20)}${r.metric.padEnd(20)}${String(r.threshold).padEnd(11)}${r.status.padEnd(11)}${formatAlertSince(r)}`,
  )
  return { state, output: [header, ...lines].join('\n') }
}

function handleAck(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"mon ack" requires an alert rule name.', error: true }
  }

  if (!hasOwn(state.alerts, cmd.name)) {
    return { state, output: `Error: alert rule "${cmd.name}" not found.`, error: true }
  }

  const existing = state.alerts[cmd.name]

  if (existing.status !== 'firing') {
    return { state, output: `Error: alert rule "${cmd.name}" is not firing (status: ${existing.status}).`, error: true }
  }

  const rule: AlertRule = { ...existing, status: 'acked' }

  return {
    state: { ...state, alerts: { ...state.alerts, [cmd.name]: rule } },
    output: `Alert rule "${cmd.name}" acknowledged.`,
  }
}

// `mon metrics set` and `mon silence` are pulled forward from their own later tasks in the
// plan (Task 4 and Task 6) because `mon tick`'s own test cases exercise them — see
// task-3-report.md for details. Implementations match the plan's spec for those tasks verbatim.
function handleMetricsSet(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || cmd.value === undefined) {
    return { state, output: '"mon metrics set" requires a metric name and a value.', error: true }
  }
  return {
    state: { ...state, metrics: { ...state.metrics, [cmd.name]: cmd.value } },
    output: `${cmd.name} = ${cmd.value}`,
  }
}

function handleSilence(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || cmd.cycles === undefined) {
    return { state, output: '"mon silence" requires an alert name and a cycle count.', error: true }
  }
  if (!hasOwn(state.alerts, cmd.name)) {
    return { state, output: `Error: alert rule "${cmd.name}" not found.`, error: true }
  }
  const existing = state.alerts[cmd.name]
  const rule: AlertRule = { ...existing, status: 'silenced', silencedUntil: state.tick + cmd.cycles }
  return {
    state: { ...state, alerts: { ...state.alerts, [cmd.name]: rule } },
    output: `Alert rule "${cmd.name}" silenced for ${cmd.cycles} cycle(s).`,
  }
}

function handleTick(state: MonitoringState): CommandResult {
  const tick = state.tick + 1
  const alerts: Record<string, AlertRule> = {}
  for (const [key, rule] of Object.entries(state.alerts)) {
    alerts[key] = reevaluateAlert(rule, state, tick)
  }
  return { state: { ...state, tick, alerts }, output: `tick ${tick}` }
}

function handleRecord(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.metricA || !cmd.op || !cmd.metricB) {
    return { state, output: '"mon record" requires a name, two metrics, and an operator (+, -, *, /).', error: true }
  }
  if (!hasOwn(state.metrics, cmd.metricA)) {
    return { state, output: `Error: metric not found: ${cmd.metricA}`, error: true }
  }
  if (!hasOwn(state.metrics, cmd.metricB)) {
    return { state, output: `Error: metric not found: ${cmd.metricB}`, error: true }
  }

  const a = state.metrics[cmd.metricA]
  const b = state.metrics[cmd.metricB]
  let value: number
  switch (cmd.op) {
    case '+': value = a + b; break
    case '-': value = a - b; break
    case '*': value = a * b; break
    case '/': value = b === 0 ? NaN : a / b; break
  }

  return {
    state: { ...state, metrics: { ...state.metrics, [cmd.name]: value } },
    output: `${cmd.name} = ${value}`,
  }
}

// Exported so Task 7's levelManager.ts (checkObjective's sloBudget check) can reuse the exact
// same formula instead of duplicating the error-budget math.
export function computeSloBudgetRemaining(rule: SloRule, state: MonitoringState): number {
  const metricValue = hasOwn(state.metrics, rule.metric) ? state.metrics[rule.metric] : 0
  const errorBudgetAllowed = 100 - rule.target
  const errorBudgetUsed = 100 - metricValue
  return errorBudgetAllowed - errorBudgetUsed
}

function handleSloCreate(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.metric || cmd.target === undefined) {
    return { state, output: '"mon slo create" requires a name, a metric and a target percent.', error: true }
  }

  if (hasOwn(state.slos, cmd.name)) {
    return { state, output: `Error: SLO "${cmd.name}" already exists.`, error: true }
  }

  if (!hasOwn(state.metrics, cmd.metric)) {
    return { state, output: `Error: metric not found: ${cmd.metric}`, error: true }
  }

  const rule: SloRule = { name: cmd.name, metric: cmd.metric, target: cmd.target }
  return {
    state: { ...state, slos: { ...state.slos, [cmd.name]: rule } },
    output: `SLO "${cmd.name}" created on ${cmd.metric} (target ${cmd.target}%).`,
  }
}

function handleSloRead(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"mon slo" requires an SLO name.', error: true }
  if (!hasOwn(state.slos, cmd.name)) {
    return { state, output: `Error: SLO not found: ${cmd.name}`, error: true }
  }
  const rule = state.slos[cmd.name]
  const budgetRemaining = computeSloBudgetRemaining(rule, state)
  const current = hasOwn(state.metrics, rule.metric) ? state.metrics[rule.metric] : 0
  const status = budgetRemaining >= 0 ? 'OK' : 'BREACHED'
  return { state, output: `${cmd.name}: budget remaining ${budgetRemaining.toFixed(2)} (target ${rule.target}%, current ${current.toFixed(2)}%) — ${status}` }
}

export function applyCommand(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'metrics': return handleMetrics(state, cmd)
    case 'logs': return handleLogs(state, cmd)
    case 'alertCreate': return handleAlertCreate(state, cmd)
    case 'alertList': return handleAlertList(state)
    case 'ack': return handleAck(state, cmd)
    case 'metricsSet': return handleMetricsSet(state, cmd)
    case 'tick': return handleTick(state)
    case 'record': return handleRecord(state, cmd)
    case 'sloCreate': return handleSloCreate(state, cmd)
    case 'sloRead': return handleSloRead(state, cmd)
    case 'silence': return handleSilence(state, cmd)
  }
}
