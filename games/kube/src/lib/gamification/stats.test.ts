import { describe, it, expect } from 'vitest'
import { countPods, countNamespaces, countSandboxResources, maxDeploymentReplicas } from './stats'
import { createClusterState, applyCommand } from '../engine/simulator'

describe('countPods', () => {
  it('returns 0 for a fresh cluster', () => {
    expect(countPods(createClusterState())).toBe(0)
  })

  it('counts pods across all namespaces', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'a', flags: { image: 'nginx' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'dev', flags: {}, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'b', flags: { image: 'nginx', namespace: 'dev' }, args: [],
    }).state
    expect(countPods(state)).toBe(2)
  })

  it('counts pods created indirectly through a deployment', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web', flags: { image: 'nginx', replicas: '3' }, args: [],
    }).state
    expect(countPods(state)).toBe(3)
  })
})

describe('countNamespaces', () => {
  it('counts the two default namespaces on a fresh cluster', () => {
    expect(countNamespaces(createClusterState())).toBe(2)
  })

  it('increases when a namespace is created', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'dev', flags: {}, args: [],
    }).state
    expect(countNamespaces(state)).toBe(3)
  })

  it('does not increase when creating a namespace that already exists fails', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'default', flags: {}, args: [],
    }).state
    expect(countNamespaces(state)).toBe(2)
  })
})

describe('countSandboxResources', () => {
  it('returns 0 for a fresh cluster', () => {
    expect(countSandboxResources(createClusterState())).toBe(0)
  })

  it('sums pods, deployments, services, configmaps, and secrets', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'a', flags: { image: 'nginx' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'cfg', flags: { 'from-literal': 'K=v' }, args: [],
    }).state
    expect(countSandboxResources(state)).toBe(2)
  })

  it('does not count namespaces themselves as resources', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'dev', flags: {}, args: [],
    }).state
    expect(countSandboxResources(state)).toBe(0)
  })
})

describe('maxDeploymentReplicas', () => {
  it('returns 0 when there are no deployments', () => {
    expect(maxDeploymentReplicas(createClusterState())).toBe(0)
  })

  it('returns the highest replica count across all deployments', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web', flags: { image: 'nginx', replicas: '3' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'web', flags: { replicas: '10' }, args: [],
    }).state
    expect(maxDeploymentReplicas(state)).toBe(10)
  })
})
