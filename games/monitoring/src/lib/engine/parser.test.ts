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

  it('parses alert create with an optional --for flag', () => {
    const cmd = parseCommand('mon alert create slow_burn error_rate 5 --for 3')
    expect(cmd).toEqual({ verb: 'alertCreate', name: 'slow_burn', metric: 'error_rate', threshold: 5, forCycles: 3 })
  })

  it('alert create without --for has forCycles undefined', () => {
    const cmd = parseCommand('mon alert create high_cpu cpu_usage 80')
    expect(cmd?.forCycles).toBeUndefined()
  })

  it('parses mon tick', () => {
    expect(parseCommand('mon tick')).toEqual({ verb: 'tick' })
  })

  it('parses metrics set', () => {
    const cmd = parseCommand('mon metrics set cpu_usage 42')
    expect(cmd).toEqual({ verb: 'metricsSet', name: 'cpu_usage', value: 42 })
  })

  it('parses a labeled metric query', () => {
    const cmd = parseCommand('mon metrics http_requests_total{status=500}')
    expect(cmd?.verb).toBe('metrics')
    expect(cmd?.name).toBe('http_requests_total')
    expect(cmd?.labels).toEqual({ status: '500' })
  })

  it('parses a labeled metric query with a missing closing brace without truncating the label value', () => {
    const cmd = parseCommand('mon metrics http_error_rate{region=us-east')
    expect(cmd?.verb).toBe('metrics')
    expect(cmd?.name).toBe('http_error_rate')
    expect(cmd?.labels).toEqual({ region: 'us-east' })
  })

  it('parses record', () => {
    const cmd = parseCommand('mon record error_ratio http_errors_total / http_requests_total')
    expect(cmd).toEqual({ verb: 'record', name: 'error_ratio', metricA: 'http_errors_total', op: '/', metricB: 'http_requests_total' })
  })

  it('parses slo create', () => {
    const cmd = parseCommand('mon slo create checkout_slo success_rate 99.9')
    expect(cmd).toEqual({ verb: 'sloCreate', name: 'checkout_slo', metric: 'success_rate', target: 99.9 })
  })

  it('parses slo read', () => {
    const cmd = parseCommand('mon slo checkout_slo')
    expect(cmd).toEqual({ verb: 'sloRead', name: 'checkout_slo' })
  })

  it('parses silence', () => {
    const cmd = parseCommand('mon silence noisy_check 5')
    expect(cmd).toEqual({ verb: 'silence', name: 'noisy_check', cycles: 5 })
  })
})
