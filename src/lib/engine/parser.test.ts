import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-kubectl commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('docker ps')).toBeNull()
  })

  it('parses kubectl get pods', () => {
    const cmd = parseCommand('kubectl get pods')
    expect(cmd).toEqual({
      verb: 'get', resource: 'pods', name: undefined,
      flags: {}, args: [],
    })
  })

  it('parses kubectl get pod nginx', () => {
    const cmd = parseCommand('kubectl get pod nginx')
    expect(cmd).toEqual({
      verb: 'get', resource: 'pod', name: 'nginx',
      flags: {}, args: [],
    })
  })

  it('parses flags with = syntax', () => {
    const cmd = parseCommand('kubectl scale deployment nginx --replicas=3')
    expect(cmd?.flags['replicas']).toBe('3')
  })

  it('parses flags with space syntax', () => {
    const cmd = parseCommand('kubectl get pods -n kube-system')
    expect(cmd?.flags['n']).toBe('kube-system')
  })

  it('parses long flags with space syntax', () => {
    const cmd = parseCommand('kubectl get pods --namespace kube-system')
    expect(cmd?.flags['namespace']).toBe('kube-system')
  })

  it('parses kubectl run with --image', () => {
    const cmd = parseCommand('kubectl run nginx --image=nginx:latest')
    expect(cmd).toEqual({
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    })
  })

  it('parses kubectl delete pod nginx', () => {
    const cmd = parseCommand('kubectl delete pod nginx')
    expect(cmd).toEqual({
      verb: 'delete', resource: 'pod', name: 'nginx',
      flags: {}, args: [],
    })
  })

  it('parses kubectl create namespace prod', () => {
    const cmd = parseCommand('kubectl create namespace prod')
    expect(cmd).toEqual({
      verb: 'create', resource: 'namespace', name: 'prod',
      flags: {}, args: [],
    })
  })

  it('parses kubectl config set-context', () => {
    const cmd = parseCommand('kubectl config set-context --namespace=prod')
    expect(cmd).toEqual({
      verb: 'config', resource: 'set-context', name: undefined,
      flags: { namespace: 'prod' }, args: [],
    })
  })

  it('parses boolean flags (-it)', () => {
    const cmd = parseCommand('kubectl exec -it nginx -- /bin/sh')
    expect(cmd?.flags['i']).toBe('true')
    expect(cmd?.flags['t']).toBe('true')
    expect(cmd?.args).toEqual(['/bin/sh'])
  })

  it('parses -o flag', () => {
    const cmd = parseCommand('kubectl get pod nginx -o yaml')
    expect(cmd?.flags['o']).toBe('yaml')
  })

  it('parses kubectl expose', () => {
    const cmd = parseCommand('kubectl expose deployment nginx --port=80 --type=NodePort')
    expect(cmd).toEqual({
      verb: 'expose', resource: 'deployment', name: 'nginx',
      flags: { port: '80', type: 'NodePort' }, args: [],
    })
  })

  it('parses "kubectl create secret generic NAME", treating "generic" as a subcommand rather than the name', () => {
    const cmd = parseCommand('kubectl create secret generic db-creds --from-literal=password=s3cr3t')
    expect(cmd).toEqual({
      verb: 'create', resource: 'secret', name: 'db-creds',
      flags: { 'from-literal': 'password=s3cr3t' }, args: [],
    })
  })

  it('parses "kubectl create secret tls NAME" the same way', () => {
    const cmd = parseCommand('kubectl create secret tls my-tls --cert=cert.pem')
    expect(cmd?.name).toBe('my-tls')
    expect(cmd?.args).toEqual([])
  })

  it('does not mistake a real secret name for a type keyword', () => {
    const cmd = parseCommand('kubectl create secret my-secret --from-literal=password=s3cr3t')
    expect(cmd?.name).toBe('my-secret')
  })

  it('parses "kubectl set resources deployment NAME", treating "resources" as a subcommand rather than the resource type', () => {
    const cmd = parseCommand(
      'kubectl set resources deployment web --requests=cpu=100m,memory=128Mi --limits=cpu=200m,memory=256Mi',
    )
    expect(cmd).toEqual({
      verb: 'set', resource: 'deployment', name: 'web',
      flags: { requests: 'cpu=100m,memory=128Mi', limits: 'cpu=200m,memory=256Mi' }, args: [],
    })
  })
})
