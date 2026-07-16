import { describe, it, expect, vi } from 'vitest'
import { validateLevel } from './levelValidation'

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
    const raw = validRawLevel()
    expect(validateLevel(raw)).toEqual(raw)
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
})
