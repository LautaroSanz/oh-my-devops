import { describe, it, expect } from 'vitest'
import { createClusterState, applyCommand } from './simulator'
import type { ClusterState, ParsedCommand } from './resources'

describe('createClusterState', () => {
  it('creates state with default namespace', () => {
    const state = createClusterState()
    expect(state.namespaces['default']).toBeDefined()
    expect(state.namespaces['kube-system']).toBeDefined()
    expect(state.time).toBe(0)
  })

  it('default namespace is empty', () => {
    const state = createClusterState()
    const ns = state.namespaces['default']
    expect(Object.keys(ns.pods)).toHaveLength(0)
    expect(Object.keys(ns.deployments)).toHaveLength(0)
    expect(Object.keys(ns.services)).toHaveLength(0)
  })

  it('currentNamespace is default', () => {
    const state = createClusterState()
    expect(state.currentNamespace).toBe('default')
  })
})

describe('applyCommand — pods', () => {
  it('creates a pod', () => {
    const state = createClusterState()
    const cmd: ParsedCommand = {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: { image: 'nginx:latest' },
      args: [],
    }
    const result = applyCommand(state, cmd)
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].pods['nginx']).toBeDefined()
    expect(result.state.namespaces['default'].pods['nginx'].image).toBe('nginx:latest')
    expect(result.state.namespaces['default'].pods['nginx'].status).toBe('Running')
  })

  it('does not mutate original state', () => {
    const state = createClusterState()
    const cmd: ParsedCommand = {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: { image: 'nginx:latest' },
      args: [],
    }
    const result = applyCommand(state, cmd)
    expect(state.namespaces['default'].pods['nginx']).toBeUndefined()
    expect(result.state.namespaces['default'].pods['nginx']).toBeDefined()
  })

  it('gets pods (returns output string)', () => {
    let state = createClusterState()
    const createCmd: ParsedCommand = {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: { image: 'nginx:latest' },
      args: [],
    }
    state = applyCommand(state, createCmd).state

    const getCmd: ParsedCommand = {
      verb: 'get',
      resource: 'pods',
      flags: {},
      args: [],
    }
    const result = applyCommand(state, getCmd)
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('nginx')
    expect(result.output).toContain('Running')
  })

  it('get pods returns no resources message when empty', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'get',
      resource: 'pods',
      flags: {},
      args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('No resources found')
  })

  it('get pod by name returns that pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: { image: 'nginx:latest' },
      args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get',
      resource: 'pod',
      name: 'nginx',
      flags: {},
      args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('nginx')
  })

  it('get nonexistent pod returns error', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'get',
      resource: 'pod',
      name: 'ghost',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('deletes a pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: { image: 'nginx:latest' },
      args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'delete',
      resource: 'pod',
      name: 'nginx',
      flags: {},
      args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].pods['nginx']).toBeUndefined()
  })

  it('returns error for nonexistent pod deletion', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete',
      resource: 'pod',
      name: 'ghost',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('returns error when pod already exists', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: { image: 'nginx:latest' },
      args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: { image: 'nginx:latest' },
      args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('returns error when image flag is missing', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'run',
      resource: 'pod',
      name: 'nginx',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
  })

  it('runs a pod in a specified namespace', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create',
      resource: 'namespace',
      name: 'prod',
      flags: {},
      args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'run',
      resource: 'pod',
      name: 'api',
      flags: { image: 'api:v1', n: 'prod' },
      args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['prod'].pods['api']).toBeDefined()
    expect(result.state.namespaces['default'].pods['api']).toBeUndefined()
  })

  it('returns error for run in nonexistent namespace', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'run',
      resource: 'pod',
      name: 'api',
      flags: { image: 'api:v1', n: 'nonexistent' },
      args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })
})

describe('applyCommand — namespaces', () => {
  it('creates a namespace', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create',
      resource: 'namespace',
      name: 'prod',
      flags: {},
      args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['prod']).toBeDefined()
  })

  it('new namespace is empty', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create',
      resource: 'namespace',
      name: 'prod',
      flags: {},
      args: [],
    })
    const ns = result.state.namespaces['prod']
    expect(Object.keys(ns.pods)).toHaveLength(0)
    expect(Object.keys(ns.services)).toHaveLength(0)
  })

  it('does not mutate state when creating namespace', () => {
    const state = createClusterState()
    applyCommand(state, {
      verb: 'create',
      resource: 'namespace',
      name: 'prod',
      flags: {},
      args: [],
    })
    expect(state.namespaces['prod']).toBeUndefined()
  })

  it('returns error when namespace already exists', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create',
      resource: 'namespace',
      name: 'default',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('deletes a namespace', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create',
      resource: 'namespace',
      name: 'staging',
      flags: {},
      args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'delete',
      resource: 'namespace',
      name: 'staging',
      flags: {},
      args: [],
    })
    expect(result.state.namespaces['staging']).toBeUndefined()
  })

  it('refuses to delete default namespace', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete',
      resource: 'namespace',
      name: 'default',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
  })

  it('refuses to delete kube-system namespace', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete',
      resource: 'namespace',
      name: 'kube-system',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
  })

  it('returns error when deleting nonexistent namespace', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete',
      resource: 'namespace',
      name: 'ghost',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('gets namespaces', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'get',
      resource: 'namespaces',
      flags: {},
      args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('default')
    expect(result.output).toContain('kube-system')
  })

  it('switches current namespace via config set-context', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create',
      resource: 'namespace',
      name: 'prod',
      flags: {},
      args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'config',
      resource: 'set-context',
      flags: { namespace: 'prod' },
      args: [],
    })
    expect(result.state.currentNamespace).toBe('prod')
  })

  it('config set-context fails for nonexistent namespace', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'config',
      resource: 'set-context',
      flags: { namespace: 'ghost' },
      args: [],
    })
    expect(result.error).toBe(true)
  })
})

describe('applyCommand — deployments', () => {
  it('creates a deployment', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    })
    expect(result.error).toBeFalsy()
    const deploy = result.state.namespaces['default'].deployments['nginx']
    expect(deploy).toBeDefined()
    expect(deploy.image).toBe('nginx:latest')
    expect(deploy.replicas).toBe(1)
  })

  it('deployment creates pods via replicaset', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    })
    const ns = result.state.namespaces['default']
    const pods = Object.values(ns.pods).filter((p) => p.labels['app'] === 'nginx')
    expect(pods).toHaveLength(1)
    expect(ns.replicasets).toHaveProperty('nginx')
  })

  it('scales a deployment', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'nginx',
      flags: { replicas: '3' }, args: [],
    })
    const ns = result.state.namespaces['default']
    expect(ns.deployments['nginx'].replicas).toBe(3)
    const pods = Object.values(ns.pods).filter((p) => p.labels['app'] === 'nginx')
    expect(pods).toHaveLength(3)
  })

  it('gets deployments', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'get', resource: 'deployments', flags: {}, args: [],
    })
    expect(result.output).toContain('nginx')
    expect(result.output).toContain('1/1')
  })

  it('deletes a deployment and its pods', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'delete', resource: 'deployment', name: 'nginx',
      flags: {}, args: [],
    })
    expect(result.state.namespaces['default'].deployments['nginx']).toBeUndefined()
    const pods = Object.values(result.state.namespaces['default'].pods)
      .filter((p) => p.labels['app'] === 'nginx')
    expect(pods).toHaveLength(0)
  })

  it('returns error when creating duplicate deployment', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('scale returns error when deployment not found', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'ghost',
      flags: { replicas: '3' }, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('delete deployment returns error when not found', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete', resource: 'deployment', name: 'ghost',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('get deployments returns no resources when empty', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'get', resource: 'deployments', flags: {}, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('No resources found')
  })

  it('scales down a deployment removes pods', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest', replicas: '3' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'nginx',
      flags: { replicas: '1' }, args: [],
    })
    const ns = result.state.namespaces['default']
    const pods = Object.values(ns.pods).filter((p) => p.labels['app'] === 'nginx')
    expect(pods).toHaveLength(1)
  })
})

describe('applyCommand — services', () => {
  it('exposes a deployment as a service', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'expose', resource: 'deployment', name: 'web',
      flags: { port: '80' }, args: [],
    })
    expect(result.error).toBeFalsy()
    const svc = result.state.namespaces['default'].services['web']
    expect(svc).toBeDefined()
    expect(svc.port).toBe(80)
    expect(svc.selector).toEqual({ app: 'web' })
  })

  it('gets services', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'expose', resource: 'deployment', name: 'web',
      flags: { port: '80' }, args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'get', resource: 'services', flags: {}, args: [],
    })
    expect(result.output).toContain('web')
    expect(result.output).toContain('ClusterIP')
  })

  it('expose returns error when deployment not found', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'expose', resource: 'deployment', name: 'ghost',
      flags: { port: '80' }, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('expose returns error when port is missing', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'expose', resource: 'deployment', name: 'web',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
  })

  it('get services returns no resources when empty', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'get', resource: 'services', flags: {}, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('No resources found')
  })
})

describe('applyCommand — configmaps and secrets', () => {
  it('creates a configmap', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'app-config',
      flags: { 'from-literal': 'key=value' }, args: [],
    })
    expect(result.error).toBeFalsy()
    const cm = result.state.namespaces['default'].configmaps['app-config']
    expect(cm).toBeDefined()
    expect(cm.data['key']).toBe('value')
  })

  it('creates a configmap with no data', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'empty-config',
      flags: {}, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.state.namespaces['default'].configmaps['empty-config']).toBeDefined()
  })

  it('creates a secret', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'app-secret',
      flags: { 'from-literal': 'password=s3cr3t' }, args: [],
    })
    expect(result.error).toBeFalsy()
    const secret = result.state.namespaces['default'].secrets['app-secret']
    expect(secret).toBeDefined()
    expect(secret.data['password']).toBe('s3cr3t')
  })

  it('secret defaults to Opaque type', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'my-secret',
      flags: {}, args: [],
    })
    expect(result.state.namespaces['default'].secrets['my-secret'].type).toBe('Opaque')
  })

  it('creates a secret with explicit type', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'tls-secret',
      flags: { type: 'kubernetes.io/tls' }, args: [],
    })
    expect(result.state.namespaces['default'].secrets['tls-secret'].type).toBe('kubernetes.io/tls')
  })

  it('returns error when configmap name is missing', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: undefined,
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
  })

  it('returns error when secret name is missing', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'secret', name: undefined,
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
  })
})

describe('applyCommand — error cases', () => {
  it('returns error for unknown verb', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'frobnicate',
      resource: 'pods',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
  })

  it('returns error for unknown resource type', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'get',
      resource: 'unicorns',
      flags: {},
      args: [],
    })
    expect(result.error).toBe(true)
  })

  it('returns error when namespace flag points to nonexistent ns', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'get',
      resource: 'pods',
      flags: { n: 'ghost' },
      args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })
})
