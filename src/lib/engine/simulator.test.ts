import { describe, it, expect } from 'vitest'
import { createMonitoringState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { MonitoringState, AlertRule, ParsedCommand } from './monitoring'

function alertRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing', ...overrides }
}

function stateWith(
  metrics: Record<string, number> = { cpu_usage: 92 },
  alerts: Record<string, AlertRule> = {},
  logs: MonitoringState['logs'] = [],
): MonitoringState {
  return { metrics, labeledMetrics: [], alerts, slos: {}, logs, tick: 0 }
}

describe('applyCommand', () => {
  describe('metrics', () => {
    it('prints the current value of an existing metric', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon metrics cpu_usage')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('92')
    })

    it('errors when the metric does not exist', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon metrics memory_usage')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ cpu_usage: 92 })
      applyCommand(state, parseCommand('mon metrics cpu_usage')!)
      expect(state.metrics.cpu_usage).toBe(92)
    })

    it('reads a labeled metric by exact label match', () => {
      const state = { ...createMonitoringState(), labeledMetrics: [
        { name: 'http_requests_total', type: 'counter' as const, labels: { status: '500' }, value: 12 },
        { name: 'http_requests_total', type: 'counter' as const, labels: { status: '200' }, value: 943 },
      ] }
      const result = applyCommand(state, { verb: 'metrics', name: 'http_requests_total', labels: { status: '500' } })
      expect(result.error).toBeFalsy()
      expect(result.output).toContain('12')
    })

    it('errors when no labeled series matches', () => {
      const state = { ...createMonitoringState(), labeledMetrics: [
        { name: 'http_requests_total', type: 'counter' as const, labels: { status: '200' }, value: 943 },
      ] }
      const result = applyCommand(state, { verb: 'metrics', name: 'http_requests_total', labels: { status: '500' } })
      expect(result.error).toBe(true)
    })

    it('errors when more than one labeled series matches (ambiguous selector)', () => {
      const state = { ...createMonitoringState(), labeledMetrics: [
        { name: 'http_requests_total', type: 'counter' as const, labels: { status: '500', method: 'GET' }, value: 5 },
        { name: 'http_requests_total', type: 'counter' as const, labels: { status: '500', method: 'POST' }, value: 7 },
      ] }
      const result = applyCommand(state, { verb: 'metrics', name: 'http_requests_total', labels: { status: '500' } })
      expect(result.error).toBe(true)
    })
  })

  describe('logs', () => {
    it('prints only the log lines for the requested service', () => {
      const state = stateWith({}, {}, [
        { service: 'checkout', message: 'ERROR retry exhausted' },
        { service: 'auth', message: 'INFO token refreshed' },
      ])
      const result = applyCommand(state, parseCommand('mon logs checkout')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('retry exhausted')
      expect(result.output).not.toContain('token refreshed')
    })

    it('reports when there are no logs for the service, without erroring', () => {
      const state = stateWith({}, {}, [{ service: 'auth', message: 'INFO token refreshed' }])
      const result = applyCommand(state, parseCommand('mon logs checkout')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('checkout')
    })
  })

  describe('alert create', () => {
    it('creates a rule as firing when the metric already exceeds the threshold', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon alert create high_cpu cpu_usage 80')!)
      expect(result.error).toBeUndefined()
      expect(result.state.alerts['high_cpu']).toEqual({ name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing' })
    })

    it('creates a rule as ok when the metric is under the threshold', () => {
      const state = stateWith({ cpu_usage: 40 })
      const result = applyCommand(state, parseCommand('mon alert create low_cpu cpu_usage 80')!)
      expect(result.state.alerts['low_cpu'].status).toBe('ok')
    })

    it('errors when a rule with the same name already exists', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule() })
      const result = applyCommand(state, parseCommand('mon alert create high_cpu cpu_usage 80')!)
      expect(result.error).toBe(true)
    })

    it('errors when the metric does not exist', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon alert create high_mem memory_usage 80')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ cpu_usage: 92 })
      applyCommand(state, parseCommand('mon alert create high_cpu cpu_usage 80')!)
      expect(state.alerts['high_cpu']).toBeUndefined()
    })
  })

  describe('alert list', () => {
    it('lists every existing rule with its status', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule() })
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.output).toContain('high_cpu')
      expect(result.output).toContain('cpu_usage')
      expect(result.output).toContain('firing')
    })

    it('reports when there are no rules, without erroring', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.error).toBeUndefined()
    })

    it('includes a header row naming its columns', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule() })
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.output).toContain('NAME')
      expect(result.output).toContain('METRIC')
      expect(result.output).toContain('THRESHOLD')
      expect(result.output).toContain('STATUS')
      expect(result.output).toContain('SINCE')
    })

    it('shows when a pending rule started, in ticks', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'pending', pendingSince: 2 }) })
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.output).toContain('pending since tick 2')
    })

    it("shows when a silenced rule's silence expires, in ticks", () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'silenced', silencedUntil: 5 }) })
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.output).toContain('until tick 5')
    })

    it('shows <none> for the SINCE column on rules with no tracked timing', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'firing' }) })
      const result = applyCommand(state, parseCommand('mon alert list')!)
      expect(result.output).toContain('<none>')
    })
  })

  describe('ack', () => {
    it('acknowledges a firing rule', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'firing' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBeUndefined()
      expect(result.state.alerts['high_cpu'].status).toBe('acked')
    })

    it('does not touch the underlying metric', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'firing' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.state.metrics.cpu_usage).toBe(92)
    })

    it('errors when the rule does not exist', () => {
      const state = stateWith({ cpu_usage: 92 })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBe(true)
    })

    it('errors when the rule is not firing', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'ok' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBe(true)
    })

    it('errors when the rule was already acked', () => {
      const state = stateWith({ cpu_usage: 92 }, { high_cpu: alertRule({ status: 'acked' }) })
      const result = applyCommand(state, parseCommand('mon ack high_cpu')!)
      expect(result.error).toBe(true)
    })
  })

  it('createMonitoringState returns empty metrics, alerts and logs', () => {
    expect(createMonitoringState()).toEqual({
      metrics: {},
      labeledMetrics: [],
      alerts: {},
      slos: {},
      logs: [],
      tick: 0,
    })
  })

  // `mon metrics set` and `mon silence` are consumed by the tick/lifecycle tests below
  // (a silenced alert or a resolved-via-metric-change alert both need these to actually
  // mutate state). Pulled forward from their own later tasks in the plan — see task-3-report.md.
  describe('metrics set', () => {
    it('metrics set updates an existing metric', () => {
      const state = { ...createMonitoringState(), metrics: { cpu_usage: 90 } }
      const result = applyCommand(state, { verb: 'metricsSet', name: 'cpu_usage', value: 40 })
      expect(result.error).toBeFalsy()
      expect(result.state.metrics.cpu_usage).toBe(40)
    })

    it('metrics set creates a new metric if it does not exist yet', () => {
      const state = createMonitoringState()
      const result = applyCommand(state, { verb: 'metricsSet', name: 'new_metric', value: 5 })
      expect(result.error).toBeFalsy()
      expect(result.state.metrics.new_metric).toBe(5)
    })
  })

  describe('record', () => {
    it('record computes a derived metric from two existing ones', () => {
      const state = { ...createMonitoringState(), metrics: { errors: 5, requests: 100 } }
      const result = applyCommand(state, { verb: 'record', name: 'error_ratio', metricA: 'errors', op: '/', metricB: 'requests' })
      expect(result.error).toBeFalsy()
      expect(result.state.metrics.error_ratio).toBe(0.05)
    })

    it('record errors when a referenced metric does not exist', () => {
      const state = { ...createMonitoringState(), metrics: { errors: 5 } }
      const result = applyCommand(state, { verb: 'record', name: 'error_ratio', metricA: 'errors', op: '/', metricB: 'requests' })
      expect(result.error).toBe(true)
    })

    it('record adds two metrics', () => {
      const state = { ...createMonitoringState(), metrics: { a: 5, b: 3 } }
      const result = applyCommand(state, { verb: 'record', name: 'total', metricA: 'a', op: '+', metricB: 'b' })
      expect(result.state.metrics.total).toBe(8)
    })

    it('record subtracts two metrics', () => {
      const state = { ...createMonitoringState(), metrics: { a: 5, b: 3 } }
      const result = applyCommand(state, { verb: 'record', name: 'diff', metricA: 'a', op: '-', metricB: 'b' })
      expect(result.state.metrics.diff).toBe(2)
    })

    it('record multiplies two metrics', () => {
      const state = { ...createMonitoringState(), metrics: { a: 5, b: 3 } }
      const result = applyCommand(state, { verb: 'record', name: 'product', metricA: 'a', op: '*', metricB: 'b' })
      expect(result.state.metrics.product).toBe(15)
    })

    it('record division by zero yields NaN instead of throwing', () => {
      const state = { ...createMonitoringState(), metrics: { a: 5, b: 0 } }
      const result = applyCommand(state, { verb: 'record', name: 'ratio', metricA: 'a', op: '/', metricB: 'b' })
      expect(result.error).toBeFalsy()
      expect(result.state.metrics.ratio).toBeNaN()
    })
  })

  describe('silence', () => {
    it('silence sets an alert to silenced for N cycles', () => {
      let state: MonitoringState = { ...createMonitoringState(), metrics: { m: 90 } }
      state = applyCommand(state, { verb: 'alertCreate', name: 'a', metric: 'm', threshold: 80 }).state
      const result = applyCommand(state, { verb: 'silence', name: 'a', cycles: 3 })
      expect(result.error).toBeFalsy()
      expect(result.state.alerts.a.status).toBe('silenced')
      expect(result.state.alerts.a.silencedUntil).toBe(3)
    })

    it('silence errors when the alert does not exist', () => {
      const result = applyCommand(createMonitoringState(), { verb: 'silence', name: 'ghost', cycles: 3 })
      expect(result.error).toBe(true)
    })
  })

  describe('slo', () => {
    it('slo create registers a new SLO rule', () => {
      const state = { ...createMonitoringState(), metrics: { success_rate: 99.95 } }
      const result = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 })
      expect(result.error).toBeFalsy()
      expect(result.state.slos.checkout_slo).toEqual({ name: 'checkout_slo', metric: 'success_rate', target: 99.9 })
    })

    it('slo read computes the current error budget remaining from the live metric', () => {
      let state: MonitoringState = { ...createMonitoringState(), metrics: { success_rate: 99.95 } }
      state = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 }).state
      const result = applyCommand(state, { verb: 'sloRead', name: 'checkout_slo' })
      expect(result.output).toContain('0.05')
      expect(result.output).toContain('OK')
    })

    it('slo read reflects a metric change without recreating the SLO', () => {
      let state: MonitoringState = { ...createMonitoringState(), metrics: { success_rate: 99.95 } }
      state = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 }).state
      state = applyCommand(state, { verb: 'metricsSet', name: 'success_rate', value: 99.5 }).state
      const result = applyCommand(state, { verb: 'sloRead', name: 'checkout_slo' })
      expect(result.output).toContain('-0.4')
      expect(result.output).toContain('BREACHED')
    })

    it('slo read formats the current metric value with the same precision as the budget figure', () => {
      let state: MonitoringState = { ...createMonitoringState(), metrics: { success_rate: 99.949999 } }
      state = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 }).state
      const result = applyCommand(state, { verb: 'sloRead', name: 'checkout_slo' })
      expect(result.output).not.toContain('99.949999')
      expect(result.output).toContain('99.95')
    })

    it('slo read errors when the slo does not exist', () => {
      const result = applyCommand(createMonitoringState(), { verb: 'sloRead', name: 'ghost' })
      expect(result.error).toBe(true)
    })

    it('slo create errors when an SLO with the same name already exists', () => {
      let state: MonitoringState = { ...createMonitoringState(), metrics: { success_rate: 99.95, other_metric: 50 } }
      state = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 }).state
      const result = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'other_metric', target: 90 })
      expect(result.error).toBe(true)
      expect(result.state.slos.checkout_slo).toEqual({ name: 'checkout_slo', metric: 'success_rate', target: 99.9 })
    })

    it('slo create errors when the referenced metric does not exist', () => {
      const state = createMonitoringState()
      const result = applyCommand(state, { verb: 'sloCreate', name: 'checkout_slo', metric: 'ghost_metric', target: 99.9 })
      expect(result.error).toBe(true)
      expect(result.state.slos.checkout_slo).toBeUndefined()
    })
  })

  describe('tick and alert lifecycle', () => {
    function withMetricAndAlert(metricValue: number, threshold: number, forCycles?: number) {
      let state = { ...createMonitoringState(), metrics: { m: metricValue } }
      const cmd: ParsedCommand = { verb: 'alertCreate', name: 'a', metric: 'm', threshold, forCycles }
      return applyCommand(state, cmd).state
    }

    it('alert create with --for starts pending, not firing, when the condition holds', () => {
      const state = withMetricAndAlert(90, 80, 3)
      expect(state.alerts.a.status).toBe('pending')
      expect(state.alerts.a.pendingSince).toBe(0)
    })

    it('tick promotes pending to firing once forCycles have elapsed', () => {
      let state = withMetricAndAlert(90, 80, 2)
      state = applyCommand(state, { verb: 'tick' }).state
      expect(state.alerts.a.status).toBe('pending')
      state = applyCommand(state, { verb: 'tick' }).state
      expect(state.alerts.a.status).toBe('firing')
    })

    it('without --for, alert create still fires immediately (backward compatible)', () => {
      const state = withMetricAndAlert(90, 80)
      expect(state.alerts.a.status).toBe('firing')
    })

    it('tick resolves a firing alert once the metric drops below threshold via metrics set', () => {
      let state = withMetricAndAlert(90, 80)
      state = applyCommand(state, { verb: 'metricsSet', name: 'm', value: 50 }).state
      state = applyCommand(state, { verb: 'tick' }).state
      expect(state.alerts.a.status).toBe('resolved')
    })

    it('tick resolves an acked alert once the metric clears', () => {
      let state = withMetricAndAlert(90, 80)
      state = applyCommand(state, { verb: 'ack', name: 'a' }).state
      state = applyCommand(state, { verb: 'metricsSet', name: 'm', value: 50 }).state
      state = applyCommand(state, { verb: 'tick' }).state
      expect(state.alerts.a.status).toBe('resolved')
    })

    it('a silenced alert stays silenced until its cycle count expires, regardless of condition', () => {
      let state = withMetricAndAlert(90, 80)
      state = applyCommand(state, { verb: 'silence', name: 'a', cycles: 2 }).state
      state = applyCommand(state, { verb: 'tick' }).state
      expect(state.alerts.a.status).toBe('silenced')
      state = applyCommand(state, { verb: 'tick' }).state
      expect(state.alerts.a.status).not.toBe('silenced')
    })
  })
})
