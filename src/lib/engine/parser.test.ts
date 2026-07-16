import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-mon commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('helm install web nginx')).toBeNull()
  })

  it('rejects unknown mon verbs', () => {
    expect(parseCommand('mon init')).toBeNull()
    expect(parseCommand('mon trace')).toBeNull()
  })

  it('rejects an unknown or missing alert subcommand', () => {
    expect(parseCommand('mon alert delete high_cpu')).toBeNull()
    expect(parseCommand('mon alert')).toBeNull()
  })

  it('parses mon metrics with a metric name', () => {
    expect(parseCommand('mon metrics cpu_usage')).toEqual({ verb: 'metrics', name: 'cpu_usage' })
  })

  it('parses mon metrics with a missing name, leaving it undefined', () => {
    expect(parseCommand('mon metrics')).toEqual({ verb: 'metrics', name: undefined })
  })

  it('parses mon logs with a service name', () => {
    expect(parseCommand('mon logs checkout')).toEqual({ verb: 'logs', name: 'checkout' })
  })

  it('parses mon alert create with a name, a metric and a numeric threshold', () => {
    expect(parseCommand('mon alert create high_cpu cpu_usage 80')).toEqual({
      verb: 'alertCreate',
      name: 'high_cpu',
      metric: 'cpu_usage',
      threshold: 80,
    })
  })

  it('parses mon alert create with a non-numeric threshold as undefined', () => {
    expect(parseCommand('mon alert create high_cpu cpu_usage abc')).toEqual({
      verb: 'alertCreate',
      name: 'high_cpu',
      metric: 'cpu_usage',
      threshold: undefined,
    })
  })

  it('parses mon alert list with no arguments', () => {
    expect(parseCommand('mon alert list')).toEqual({ verb: 'alertList' })
  })

  it('parses mon ack with a rule name', () => {
    expect(parseCommand('mon ack high_cpu')).toEqual({ verb: 'ack', name: 'high_cpu' })
  })

  it('handles quoted names', () => {
    expect(parseCommand('mon logs "checkout service"')).toEqual({ verb: 'logs', name: 'checkout service' })
  })
})
