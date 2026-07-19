import type { MonitoringState, AlertRule, ParsedCommand, CommandResult } from './monitoring'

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

  const value = state.metrics[cmd.metric]

  const rule: AlertRule = {
    name: cmd.name,
    metric: cmd.metric,
    threshold: cmd.threshold,
    status: value > cmd.threshold ? 'firing' : 'ok',
  }

  return {
    state: { ...state, alerts: { ...state.alerts, [cmd.name]: rule } },
    output: `Alert rule "${cmd.name}" created on ${cmd.metric} (threshold ${cmd.threshold}) — status: ${rule.status}.`,
  }
}

function handleAlertList(state: MonitoringState): CommandResult {
  const rules = Object.values(state.alerts)
  if (rules.length === 0) return { state, output: 'No hay reglas de alerta creadas.' }

  const lines = rules.map(
    (r) => `${r.name.padEnd(20)}${r.metric.padEnd(20)}threshold ${String(r.threshold).padEnd(10)}${r.status}`,
  )
  return { state, output: lines.join('\n') }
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

export function applyCommand(state: MonitoringState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'metrics': return handleMetrics(state, cmd)
    case 'logs': return handleLogs(state, cmd)
    case 'alertCreate': return handleAlertCreate(state, cmd)
    case 'alertList': return handleAlertList(state)
    case 'ack': return handleAck(state, cmd)
    case 'metricsSet': return { state, output: 'not yet implemented', error: true }
    case 'tick': return { state, output: 'not yet implemented', error: true }
    case 'record': return { state, output: 'not yet implemented', error: true }
    case 'sloCreate': return { state, output: 'not yet implemented', error: true }
    case 'sloRead': return { state, output: 'not yet implemented', error: true }
    case 'silence': return { state, output: 'not yet implemented', error: true }
  }
}
