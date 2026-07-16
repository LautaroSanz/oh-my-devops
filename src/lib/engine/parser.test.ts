import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-helm commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('iac plan')).toBeNull()
  })

  it('rejects unknown helm verbs', () => {
    expect(parseCommand('helm init')).toBeNull()
    expect(parseCommand('helm repo')).toBeNull()
  })

  it('parses helm install with a release name and a chart', () => {
    expect(parseCommand('helm install web nginx')).toEqual({ verb: 'install', name: 'web', chart: 'nginx' })
  })

  it('parses helm install with a missing chart, leaving it undefined', () => {
    expect(parseCommand('helm install web')).toEqual({ verb: 'install', name: 'web', chart: undefined })
  })

  it('parses helm upgrade with a release name and a chart', () => {
    expect(parseCommand('helm upgrade web nginx')).toEqual({ verb: 'upgrade', name: 'web', chart: 'nginx' })
  })

  it('parses helm rollback with a release name and a revision number', () => {
    expect(parseCommand('helm rollback web 1')).toEqual({ verb: 'rollback', name: 'web', revision: 1 })
  })

  it('parses helm rollback with a non-numeric revision as undefined', () => {
    expect(parseCommand('helm rollback web abc')).toEqual({ verb: 'rollback', name: 'web', revision: undefined })
  })

  it('parses helm uninstall with a release name', () => {
    expect(parseCommand('helm uninstall web')).toEqual({ verb: 'uninstall', name: 'web' })
  })

  it('parses helm list with no arguments', () => {
    expect(parseCommand('helm list')).toEqual({ verb: 'list' })
  })

  it('parses helm history with a release name', () => {
    expect(parseCommand('helm history web')).toEqual({ verb: 'history', name: 'web' })
  })

  it('handles quoted release names', () => {
    expect(parseCommand('helm history "web prod"')).toEqual({ verb: 'history', name: 'web prod' })
  })
})
