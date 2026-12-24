import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, getUnlockedLevels } from './levelManager'
import { createClusterState, applyCommand } from '../engine/simulator'
import type { ObjectiveCheck, Level } from './objectives'

describe('checkObjective', () => {
  it('checks podStatus objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'podStatus', namespace: 'default',
      name: 'nginx', status: 'Running',
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails podStatus when pod missing', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = {
      type: 'podStatus', namespace: 'default',
      name: 'nginx', status: 'Running',
    }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks resourceCount objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'web',
      flags: { replicas: '3' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'resourceCount', namespace: 'default',
      resource: 'pods', labelSelector: { app: 'web' }, count: 3,
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks namespaceExists objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'prod',
      flags: {}, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'namespaceExists', name: 'prod',
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks serviceExists objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'api',
      flags: { image: 'node:18' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'expose', resource: 'deployment', name: 'api',
      flags: { port: '3000' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'serviceExists', namespace: 'default', name: 'api',
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails serviceExists when service missing', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = {
      type: 'serviceExists', namespace: 'default', name: 'missing-svc',
    }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks deploymentReplicas objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'myapp',
      flags: { image: 'myapp:1.0', replicas: '5' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'deploymentReplicas', namespace: 'default', name: 'myapp', replicas: 5,
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails deploymentReplicas when deployment missing', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = {
      type: 'deploymentReplicas', namespace: 'default', name: 'noapp', replicas: 1,
    }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks resourceExists objective for a pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'mypod',
      flags: { image: 'busybox' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'resourceExists', namespace: 'default', resource: 'pods', name: 'mypod',
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails resourceExists when resource is absent', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = {
      type: 'resourceExists', namespace: 'default', resource: 'pods', name: 'ghost',
    }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks resourceNotExists objective', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = {
      type: 'resourceNotExists', namespace: 'default', resource: 'pods', name: 'deleted-pod',
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails resourceNotExists when resource is present', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'alive',
      flags: { image: 'nginx' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'resourceNotExists', namespace: 'default', resource: 'pods', name: 'alive',
    }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks currentNamespace objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'staging',
      flags: {}, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'config', resource: 'set-context', name: undefined,
      flags: { namespace: 'staging' }, args: [],
    }).state

    const check: ObjectiveCheck = { type: 'currentNamespace', name: 'staging' }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails currentNamespace when namespace differs', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = { type: 'currentNamespace', name: 'production' }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks namespaceExists returns false when namespace missing', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = { type: 'namespaceExists', name: 'does-not-exist' }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks configMapData objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'app-config',
      flags: { 'from-literal': 'ENV=production' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'configMapData', namespace: 'default', name: 'app-config', key: 'ENV', value: 'production',
    }
    expect(checkObjective(check, state)).toBe(true)

    const wrongValue: ObjectiveCheck = { ...check, value: 'staging' }
    expect(checkObjective(wrongValue, state)).toBe(false)
  })

  it('checks jobStatus objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'job', name: 'cleanup-job',
      flags: { image: 'busybox' }, args: [],
    }).state

    const check: ObjectiveCheck = { type: 'jobStatus', namespace: 'default', name: 'cleanup-job', status: 'Complete' }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('fails jobStatus when job missing', () => {
    const state = createClusterState()
    const check: ObjectiveCheck = { type: 'jobStatus', namespace: 'default', name: 'cleanup-job', status: 'Complete' }
    expect(checkObjective(check, state)).toBe(false)
  })

  it('checks hpaConfigured objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'api',
      flags: { image: 'api:1.0' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'autoscale', resource: 'deployment', name: 'api',
      flags: { min: '2', max: '6', 'cpu-percent': '75' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'hpaConfigured', namespace: 'default', name: 'api',
      targetName: 'api', minReplicas: 2, maxReplicas: 6,
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks rbacCanI objective', () => {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          roles: { 'pod-reader': { name: 'pod-reader', namespace: 'default', rules: [{ resources: ['pods'], verbs: ['get'] }], createdAt: 0 } },
          rolebindings: { 'binding-1': { name: 'binding-1', namespace: 'default', roleName: 'pod-reader', subject: 'jane', createdAt: 0 } },
        },
      },
    }

    const check: ObjectiveCheck = {
      type: 'rbacCanI', namespace: 'default', verb: 'get', resource: 'pods', subject: 'jane', expected: true,
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks networkPolicyDefaultDeny objective', () => {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          networkpolicies: { 'deny-all': { name: 'deny-all', namespace: 'default', podSelector: {}, policyTypes: ['Ingress'], createdAt: 0 } },
        },
      },
    }

    const check: ObjectiveCheck = { type: 'networkPolicyDefaultDeny', namespace: 'default', name: 'deny-all' }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks networkPolicyAllowsFrom objective', () => {
    let state = createClusterState()
    state = {
      ...state,
      namespaces: {
        ...state.namespaces,
        default: {
          ...state.namespaces['default'],
          networkpolicies: {
            'allow-frontend': {
              name: 'allow-frontend', namespace: 'default', podSelector: { app: 'backend' },
              policyTypes: ['Ingress'], allowFrom: [{ app: 'frontend' }], createdAt: 0,
            },
          },
        },
      },
    }

    const check: ObjectiveCheck = {
      type: 'networkPolicyAllowsFrom', namespace: 'default', name: 'allow-frontend', fromSelector: { app: 'frontend' },
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks deploymentResourcesConfigured objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'set', resource: 'deployment', name: 'web',
      flags: { requests: 'cpu=100m,memory=128Mi', limits: 'cpu=200m,memory=256Mi' }, args: [],
    }).state

    const check: ObjectiveCheck = {
      type: 'deploymentResourcesConfigured', namespace: 'default', name: 'web',
      requests: { cpu: '100m', memory: '128Mi' }, limits: { cpu: '200m', memory: '256Mi' },
    }
    expect(checkObjective(check, state)).toBe(true)
  })

  it('checks deploymentProbesConfigured objective', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'apply', resource: '', name: undefined,
      flags: { f: 'webapp.yaml' }, args: [],
    }, {
      'webapp.yaml': [
        'apiVersion: apps/v1', 'kind: Deployment', 'metadata:', '  name: webapp',
        'spec:', '  template:', '    spec:', '      containers:', '      - name: webapp',
        '        image: webapp:1.0',
        '        livenessProbe:', '          httpGet:', '            path: /healthz',
        '        readinessProbe:', '          httpGet:', '            path: /ready',
        '',
      ].join('\n'),
    }).state

    const check: ObjectiveCheck = {
      type: 'deploymentProbesConfigured', namespace: 'default', name: 'webapp', hasLiveness: true, hasReadiness: true,
    }
    expect(checkObjective(check, state)).toBe(true)
  })
})

describe('checkAllObjectives', () => {
  it('returns array of booleans per objective', () => {
    const state = createClusterState()
    const level: Level = {
      id: 'test-01', title: 'Test', description: 'test',
      category: 'basics', difficulty: 1,
      initialState: createClusterState(),
      objectives: [
        { description: 'Create nginx pod', check: { type: 'podStatus', namespace: 'default', name: 'nginx', status: 'Running' } },
        { description: 'Create prod ns', check: { type: 'namespaceExists', name: 'prod' } },
      ],
      hints: [], unlocks: [], concepts: [],
    }
    const results = checkAllObjectives(level, state)
    expect(results).toEqual([false, false])
  })

  it('returns true for all met objectives', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'prod',
      flags: {}, args: [],
    }).state

    const level: Level = {
      id: 'test-02', title: 'Test', description: 'test',
      category: 'basics', difficulty: 1,
      initialState: createClusterState(),
      objectives: [
        { description: 'Create nginx pod', check: { type: 'podStatus', namespace: 'default', name: 'nginx', status: 'Running' } },
        { description: 'Create prod ns', check: { type: 'namespaceExists', name: 'prod' } },
      ],
      hints: [], unlocks: [], concepts: [],
    }
    const results = checkAllObjectives(level, state)
    expect(results).toEqual([true, true])
  })
})

describe('getUnlockedLevels', () => {
  it('returns basics-01 always', () => {
    const unlocked = getUnlockedLevels({})
    expect(unlocked).toContain('basics-01')
  })

  it('unlocks next levels when a level is completed', () => {
    const progress = { 'basics-01': { completed: true, stars: 1, hintsUsed: 0 } }
    const unlocked = getUnlockedLevels(progress)
    expect(unlocked).toContain('basics-02')
  })

  it('does not unlock next level if level not completed', () => {
    const progress = { 'basics-01': { completed: false, stars: 0, hintsUsed: 0 } }
    const unlocked = getUnlockedLevels(progress)
    expect(unlocked).not.toContain('basics-02')
  })
})
