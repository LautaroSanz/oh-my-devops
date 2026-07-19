import { describe, it, expect, vi } from 'vitest'
import { validateLevel } from './levelValidation'
import type { Level } from './objectives'

function validRawLevel(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: 'test-level',
    title: 'Nivel de prueba',
    description: 'Una descripción',
    category: 'basics',
    initialState: {
      metrics: { cpu_usage: 92 },
      alerts: {
        high_cpu: { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'firing' },
      },
      logs: [{ service: 'checkout', message: 'ERROR retry exhausted' }],
    },
    objectives: [
      { description: 'Reconocé la alerta', check: { type: 'alertStatus', name: 'high_cpu', status: 'firing' } },
    ],
    hints: ['Probá mon ack high_cpu'],
    ...overrides,
  }
}

describe('validateLevel', () => {
  it('returns the level unchanged when every field is valid', () => {
    const raw = validRawLevel() as Level
    // initialState is normalized: labeledMetrics/slos/tick are always present in
    // the returned MonitoringState, defaulted here since the fixture omits them
    // (mirroring how the 8 shipped level JSON files omit them too).
    const { initialState, ...rest } = raw
    expect(validateLevel(raw)).toEqual({
      ...rest,
      initialState: { ...initialState, labeledMetrics: [], slos: {}, tick: 0 },
    })
  })

  it('accepts a level without maxCommands', () => {
    expect(validateLevel(validRawLevel()).maxCommands).toBeUndefined()
  })

  it('accepts a level with a valid maxCommands', () => {
    expect(validateLevel(validRawLevel({ maxCommands: 5 })).maxCommands).toBe(5)
  })

  it('throws mentioning the field when id is missing', () => {
    const raw = validRawLevel({ id: undefined })
    expect(() => validateLevel(raw)).toThrow(/field "id"/)
  })

  it('throws mentioning the level id and field when title is missing', () => {
    const raw = validRawLevel({ title: '' })
    expect(() => validateLevel(raw)).toThrow(/"test-level".*field "title"/)
  })

  it('throws when category is not one of the valid values', () => {
    const raw = validRawLevel({ category: 'advanced' })
    expect(() => validateLevel(raw)).toThrow(/field "category"/)
  })

  it('throws when a metric value is not a number', () => {
    const raw = validRawLevel({
      initialState: { metrics: { cpu_usage: 'high' }, alerts: {}, logs: [] },
    })
    expect(() => validateLevel(raw)).toThrow(/initialState\.metrics\.cpu_usage/)
  })

  it('throws when an alert rule has an invalid status', () => {
    const raw = validRawLevel({
      initialState: {
        metrics: { cpu_usage: 92 },
        alerts: { high_cpu: { name: 'high_cpu', metric: 'cpu_usage', threshold: 80, status: 'exploding' } },
        logs: [],
      },
    })
    expect(() => validateLevel(raw)).toThrow(/initialState\.alerts\.high_cpu\.status/)
  })

  it('throws when a log line is missing its message', () => {
    const raw = validRawLevel({
      initialState: { metrics: {}, alerts: {}, logs: [{ service: 'checkout' }] },
    })
    expect(() => validateLevel(raw)).toThrow(/initialState\.logs\[0\]\.message/)
  })

  it('throws when objectives is empty', () => {
    const raw = validRawLevel({ objectives: [] })
    expect(() => validateLevel(raw)).toThrow(/field "objectives"/)
  })

  it('throws when an objective check has an invalid verb', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'delete' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/objectives\[0\]\.check\.verb/)
  })

  it('throws when an objective check has an invalid type', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'somethingElse' } }],
    })
    expect(() => validateLevel(raw)).toThrow(/objectives\[0\]\.check\.type/)
  })

  it('throws when hints is not an array of strings', () => {
    const raw = validRawLevel({ hints: ['ok', 42] })
    expect(() => validateLevel(raw)).toThrow(/field "hints"/)
  })

  it('throws when maxCommands is not positive', () => {
    const raw = validRawLevel({ maxCommands: 0 })
    expect(() => validateLevel(raw)).toThrow(/field "maxCommands"/)
  })

  it('logs to console.error before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const raw = validRawLevel({ title: '' })

    expect(() => validateLevel(raw)).toThrow()
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('field "title"'))

    spy.mockRestore()
  })

  it('throws when the level itself is not an object', () => {
    expect(() => validateLevel('not an object')).toThrow(/expected an object/)
  })

  it('accepts an alert rule with the new optional lifecycle fields', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: {
        metrics: { m: 1 },
        alerts: { a: { name: 'a', metric: 'm', threshold: 0, status: 'pending', forCycles: 3, pendingSince: 0 } },
        logs: [],
      },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'metrics' } }],
      hints: [],
    })
    expect(level.initialState.alerts.a.forCycles).toBe(3)
    expect(level.initialState.alerts.a.pendingSince).toBe(0)
  })

  it('accepts an alert rule with additionalConditions and silencedUntil', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: {
        metrics: { m: 1 },
        alerts: {
          a: {
            name: 'a',
            metric: 'm',
            threshold: 0,
            status: 'silenced',
            additionalConditions: [{ metric: 'latency_p99', threshold: 500 }],
            silencedUntil: 10,
          },
        },
        logs: [],
      },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'metrics' } }],
      hints: [],
    })
    expect(level.initialState.alerts.a.additionalConditions).toEqual([{ metric: 'latency_p99', threshold: 500 }])
    expect(level.initialState.alerts.a.silencedUntil).toBe(10)
  })

  it('defaults tick to 0 when absent from initialState', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'metrics' } }],
      hints: [],
    })
    expect(level.initialState.tick).toBe(0)
  })

  it('defaults labeledMetrics to an empty array when absent', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'metrics' } }],
      hints: [],
    })
    expect(level.initialState.labeledMetrics).toEqual([])
  })

  it('accepts the new alertStatus values (pending/resolved/silenced)', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'alertStatus', name: 'a', status: 'silenced' } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'alertStatus', name: 'a', status: 'silenced' })
  })

  it('accepts a metricValue objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'metricValue', name: 'error_ratio', value: 0.5 } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'metricValue', name: 'error_ratio', value: 0.5 })
  })

  it('accepts a sloBudget objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd', category: 'basics',
      initialState: { metrics: {}, alerts: {}, logs: [] },
      objectives: [{ description: 'd', check: { type: 'sloBudget', name: 'checkout_slo', minBudget: 0 } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'sloBudget', name: 'checkout_slo', minBudget: 0 })
  })
})
