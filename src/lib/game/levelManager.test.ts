import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { MonitoringState, ParsedCommand, AlertRule } from '../engine/monitoring'
import type { Level } from './objectives'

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
