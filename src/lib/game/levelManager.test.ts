import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import { createMonitoringState } from '../engine/simulator'
import type { MonitoringState, ParsedCommand, AlertRule } from '../engine/monitoring'
import type { Level, ObjectiveCheck } from './objectives'

function alertRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing', ...overrides }
}

describe('checkObjective', () => {
  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'logs', name: 'checkout' }]
    const state: MonitoringState = { metrics: {}, labeledMetrics: [], alerts: {}, slos: {}, logs: [], tick: 0 }
    expect(checkObjective({ type: 'commandRan', verb: 'logs' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'checkout' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'logs', name: 'auth' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'ack' }, state, ranCommands)).toBe(false)
  })

  it('alertStatus matches a rule in the expected status', () => {
    const state: MonitoringState = { metrics: {}, labeledMetrics: [], alerts: { high_cpu: alertRule({ status: 'firing' }) }, slos: {}, logs: [], tick: 0 }
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'firing' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'acked' }, state, [])).toBe(false)
  })

  it('alertStatus is false when the rule does not exist', () => {
    const state: MonitoringState = { metrics: {}, labeledMetrics: [], alerts: {}, slos: {}, logs: [], tick: 0 }
    expect(checkObjective({ type: 'alertStatus', name: 'high_cpu', status: 'firing' }, state, [])).toBe(false)
  })

  it('metricValue objective is satisfied when the metric equals the expected value', () => {
    const state = { ...createMonitoringState(), metrics: { error_ratio: 0.05 } }
    const check: ObjectiveCheck = { type: 'metricValue', name: 'error_ratio', value: 0.05 }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('metricValue objective is not satisfied when the metric differs', () => {
    const state = { ...createMonitoringState(), metrics: { error_ratio: 0.2 } }
    const check: ObjectiveCheck = { type: 'metricValue', name: 'error_ratio', value: 0.05 }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('metricValue objective is not satisfied when the metric does not exist', () => {
    const state = createMonitoringState()
    const check: ObjectiveCheck = { type: 'metricValue', name: 'ghost', value: 0.05 }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('sloBudget objective is satisfied when remaining budget meets the minimum', () => {
    const state = {
      ...createMonitoringState(),
      metrics: { success_rate: 99.95 },
      slos: { checkout_slo: { name: 'checkout_slo', metric: 'success_rate', target: 99.9 } },
    }
    const check: ObjectiveCheck = { type: 'sloBudget', name: 'checkout_slo', minBudget: 0 }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('sloBudget objective is not satisfied when remaining budget is below the minimum', () => {
    const state = {
      ...createMonitoringState(),
      metrics: { success_rate: 99.5 },
      slos: { checkout_slo: { name: 'checkout_slo', metric: 'success_rate', target: 99.9 } },
    }
    const check: ObjectiveCheck = { type: 'sloBudget', name: 'checkout_slo', minBudget: 0 }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('sloBudget objective is not satisfied when the slo does not exist', () => {
    const state = createMonitoringState()
    const check: ObjectiveCheck = { type: 'sloBudget', name: 'ghost', minBudget: 0 }
    expect(checkObjective(check, state, [])).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: { metrics: {}, labeledMetrics: [], alerts: { high_cpu: alertRule({ status: 'firing' }) }, slos: {}, logs: [], tick: 0 },
      objectives: [
        { description: 'a', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } },
        { description: 'b', check: { type: 'alertStatus', name: 'high_cpu', status: 'acked' } },
      ],
      hints: [],
    }
    const state = level.initialState
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = {
      id: 'registry-test', title: 'RT', description: '', category: 'basics',
      initialState: { metrics: {}, labeledMetrics: [], alerts: {}, slos: {}, logs: [], tick: 0 }, objectives: [], hints: [],
    }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = {
      id: 'registry-test-2', title: 'RT2', description: '', category: 'basics',
      initialState: { metrics: {}, labeledMetrics: [], alerts: {}, slos: {}, logs: [], tick: 0 }, objectives: [], hints: [],
    }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
