import { describe, it, expect } from 'vitest'
import { createMonitoringState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { MonitoringState, AlertRule } from './monitoring'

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
})
