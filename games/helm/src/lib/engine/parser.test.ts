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

  it('parses helm install with a --set value', () => {
    const cmd = parseCommand('helm install web nginx --set replicas=3')
    expect(cmd?.values).toEqual({ replicas: '3' })
  })

  it('parses helm install with multiple --set values', () => {
    const cmd = parseCommand('helm install web nginx --set replicas=3 --set tier=frontend')
    expect(cmd?.values).toEqual({ replicas: '3', tier: 'frontend' })
  })

  it('parses helm install with a namespace flag', () => {
    const cmd = parseCommand('helm install web nginx -n staging')
    expect(cmd?.namespace).toBe('staging')
  })

  it('parses helm list with --all-namespaces', () => {
    const cmd = parseCommand('helm list --all-namespaces')
    expect(cmd?.allNamespaces).toBe(true)
  })

  it('parses helm list with -A', () => {
    const cmd = parseCommand('helm list -A')
    expect(cmd?.allNamespaces).toBe(true)
  })

  it('leaves values and namespace undefined when no flags are given', () => {
    const cmd = parseCommand('helm install web nginx')
    expect(cmd?.values).toBeUndefined()
    expect(cmd?.namespace).toBeUndefined()
  })

  it('parses helm repo add with a name and url', () => {
    const cmd = parseCommand('helm repo add bitnami https://charts.bitnami.com/bitnami')
    expect(cmd).toEqual({ verb: 'repoAdd', name: 'bitnami', url: 'https://charts.bitnami.com/bitnami' })
  })

  it('parses helm repo list', () => {
    expect(parseCommand('helm repo list')).toEqual({ verb: 'repoList' })
  })

  it('parses helm repo remove', () => {
    expect(parseCommand('helm repo remove bitnami')).toEqual({ verb: 'repoRemove', name: 'bitnami' })
  })

  it('still rejects bare "helm repo" with no subcommand', () => {
    expect(parseCommand('helm repo')).toBeNull()
  })
})
