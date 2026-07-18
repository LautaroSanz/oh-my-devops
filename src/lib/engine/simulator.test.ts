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

  it('supports -o yaml on a named pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get', resource: 'pod', name: 'nginx',
      flags: { o: 'yaml' }, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('kind: Pod')
    expect(result.output).toContain('image: nginx:latest')
  })

  it('supports -o json on a named pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get', resource: 'pod', name: 'nginx',
      flags: { o: 'json' }, args: [],
    })
    expect(result.error).toBeFalsy()
    const parsed = JSON.parse(result.output)
    expect(parsed.kind).toBe('Pod')
    expect(parsed.spec.containers[0].image).toBe('nginx:latest')
  })

  it('-o yaml on a missing pod still returns NotFound, not YAML of nothing', () => {
    const result = applyCommand(createClusterState(), {
      verb: 'get', resource: 'pod', name: 'ghost',
      flags: { o: 'yaml' }, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('NotFound')
  })

  it('supports --output yaml on a named pod (long form)', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get', resource: 'pod', name: 'nginx',
      flags: { output: 'yaml' }, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('kind: Pod')
    expect(result.output).toContain('image: nginx:latest')
  })

  it('shows real AGE in kubectl get pods after time has advanced', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'unrelated',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, { verb: 'get', resource: 'pod', name: 'nginx', flags: {}, args: [] })
    expect(result.output).toContain('30s')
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

  it('shows real AGE in kubectl get deployments after time has advanced', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'unrelated',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get', resource: 'deployments', name: 'nginx', flags: {}, args: [],
    })
    expect(result.output).toContain('30s')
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

  it('rejects a non-numeric --replicas on create', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest', replicas: 'abc' }, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.state.namespaces['default'].deployments['web']).toBeUndefined()
  })

  it('rejects a negative --replicas on create', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest', replicas: '-1' }, args: [],
    })
    expect(result.error).toBe(true)
  })

  it('stamps createdAt on a newly created deployment and its replicaset', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    expect(state.namespaces['default'].deployments['web'].createdAt).toBe(30)
    expect(state.namespaces['default'].replicasets['web'].createdAt).toBe(30)
  })

  it('preserves createdAt across a scale', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const createdAt = state.namespaces['default'].deployments['web'].createdAt
    state = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'web',
      flags: { replicas: '3' }, args: [],
    }).state
    expect(state.namespaces['default'].deployments['web'].createdAt).toBe(createdAt)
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

  it('shows real AGE in kubectl get services after time has advanced', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'expose', resource: 'deployment', name: 'web',
      flags: { port: '80' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'unrelated',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'get', resource: 'services', name: 'web', flags: {}, args: [],
    })
    expect(result.output).toContain('30s')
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

  it('deletes a service', () => {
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
      verb: 'delete', resource: 'service', name: 'web',
      flags: {}, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('deleted')
    expect(result.state.namespaces['default'].services['web']).toBeUndefined()
  })

  it('delete service returns error when not found', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete', resource: 'service', name: 'ghost',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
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

  it('rejects creating a configmap that already exists', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'cfg',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'cfg',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('rejects creating a secret that already exists', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'sec',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'sec',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('AlreadyExists')
  })

  it('deletes a configmap', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'configmap', name: 'app-config',
      flags: { 'from-literal': 'key=value' }, args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'delete', resource: 'configmap', name: 'app-config',
      flags: {}, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('deleted')
    expect(result.state.namespaces['default'].configmaps['app-config']).toBeUndefined()
  })

  it('delete configmap returns error when not found', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete', resource: 'configmap', name: 'ghost',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('deletes a secret', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'secret', name: 'app-secret',
      flags: { 'from-literal': 'password=s3cr3t' }, args: [],
    }).state

    const result = applyCommand(state, {
      verb: 'delete', resource: 'secret', name: 'app-secret',
      flags: {}, args: [],
    })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('deleted')
    expect(result.state.namespaces['default'].secrets['app-secret']).toBeUndefined()
  })

  it('delete secret returns error when not found', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'delete', resource: 'secret', name: 'ghost',
      flags: {}, args: [],
    })
    expect(result.error).toBe(true)
    expect(result.output).toContain('not found')
  })

  it('stamps createdAt on a created configmap', () => {
    let state = createClusterState()
    state = applyCommand(state, { verb: 'create', resource: 'configmap', name: 'cfg', flags: {}, args: [] }).state
    expect(state.namespaces['default'].configmaps['cfg'].createdAt).toBe(30)
  })

  it('stamps createdAt on a created secret', () => {
    let state = createClusterState()
    state = applyCommand(state, { verb: 'create', resource: 'secret', name: 'sec', flags: {}, args: [] }).state
    expect(state.namespaces['default'].secrets['sec'].createdAt).toBe(30)
  })

  it('shows real AGE in kubectl get configmaps after time has advanced', () => {
    let state = createClusterState()
    state = applyCommand(state, { verb: 'create', resource: 'configmap', name: 'cfg', flags: {}, args: [] }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'unrelated',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, { verb: 'get', resource: 'configmaps', name: 'cfg', flags: {}, args: [] })
    expect(result.output).toContain('30s')
  })

  it('shows real AGE in kubectl get secrets after time has advanced', () => {
    let state = createClusterState()
    state = applyCommand(state, { verb: 'create', resource: 'secret', name: 'sec', flags: {}, args: [] }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'unrelated',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, { verb: 'get', resource: 'secrets', name: 'sec', flags: {}, args: [] })
    expect(result.output).toContain('30s')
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

describe('applyCommand — logs', () => {
  it('returns the pod logs joined by newline', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'web', flags: { image: 'nginx:latest' }, args: [],
    }).state
    state.namespaces['default'].pods['web'].logs = ['line one', 'line two']

    const result = applyCommand(state, { verb: 'logs', resource: 'pod', name: 'web', flags: {}, args: [] })
    expect(result.output).toBe('line one\nline two')
  })

  it('returns empty string when pod has no logs', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'web', flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, { verb: 'logs', resource: 'pod', name: 'web', flags: {}, args: [] })
    expect(result.output).toBe('')
  })

  it('errors when the pod does not exist', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'logs', resource: 'pod', name: 'ghost', flags: {}, args: [] })
    expect(result.error).toBe(true)
  })
})

describe('applyCommand — describe', () => {
  it('describes a pod', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'web', flags: { image: 'nginx:latest' }, args: [],
    }).state
    const result = applyCommand(state, { verb: 'describe', resource: 'pod', name: 'web', flags: {}, args: [] })
    expect(result.output).toContain('Name:         web')
  })

  it('errors describing an unknown resource type', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'describe', resource: 'replicasets', name: 'x', flags: {}, args: [] })
    expect(result.error).toBe(true)
  })
})

describe('applyCommand — ingress', () => {
  it('creates an ingress from --rule', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'ingress', name: 'shop-ingress',
      flags: { rule: 'shop.local/=shop:80' }, args: [],
    })
    expect(result.error).toBeFalsy()
    const ing = result.state.namespaces['default'].ingresses['shop-ingress']
    expect(ing.rules[0]).toEqual({ host: 'shop.local', paths: [{ path: '/', serviceName: 'shop', servicePort: 80 }] })
  })

  it('errors when --rule is missing', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'create', resource: 'ingress', name: 'x', flags: {}, args: [] })
    expect(result.error).toBe(true)
  })

  it('gets and deletes an ingress', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'ingress', name: 'shop-ingress',
      flags: { rule: 'shop.local/=shop:80' }, args: [],
    }).state

    const getResult = applyCommand(state, { verb: 'get', resource: 'ingress', flags: {}, args: [] })
    expect(getResult.output).toContain('shop-ingress')

    const deleteResult = applyCommand(state, { verb: 'delete', resource: 'ingress', name: 'shop-ingress', flags: {}, args: [] })
    expect(deleteResult.state.namespaces['default'].ingresses['shop-ingress']).toBeUndefined()
  })

  it('stamps createdAt on a created ingress', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'ingress', name: 'web-ing',
      flags: { rule: 'example.com/=web:80' }, args: [],
    }).state
    expect(state.namespaces['default'].ingresses['web-ing'].createdAt).toBe(30)
  })

  it('shows real AGE in kubectl get ingress after time has advanced', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'ingress', name: 'shop-ingress',
      flags: { rule: 'shop.local/=shop:80' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'unrelated',
      flags: {}, args: [],
    }).state
    const result = applyCommand(state, { verb: 'get', resource: 'ingress', name: 'shop-ingress', flags: {}, args: [] })
    expect(result.output).toContain('30s')
  })
})

describe('applyCommand — apply -f', () => {
  const manifests = {
    'pod.yaml': 'apiVersion: v1\nkind: Pod\nmetadata:\n  name: web\n  labels:\n    run: web\nspec:\n  containers:\n  - name: web\n    image: nginx:latest\n',
    'deployment.yaml': 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\nspec:\n  replicas: 2\n  template:\n    spec:\n      containers:\n      - name: shop\n        image: node:18\n',
    'service.yaml': 'apiVersion: v1\nkind: Service\nmetadata:\n  name: shop\nspec:\n  selector:\n    app: shop\n  ports:\n  - port: 80\n    targetPort: 8080\n',
    'configmap.yaml': 'apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: app-config\ndata:\n  ENV: production\n',
    'ingress.yaml': 'apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: shop-ingress\nspec:\n  rules:\n  - host: shop.local\n    http:\n      paths:\n      - path: /\n        backend:\n          service:\n            name: shop\n            port:\n              number: 80\n',
  }

  it('creates a Pod from a manifest', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'apply', resource: '', flags: { f: 'pod.yaml' }, args: [] }, manifests)
    expect(result.output).toBe('pod/web created')
    expect(result.state.namespaces['default'].pods['web'].image).toBe('nginx:latest')
  })

  it('creates a Deployment from a manifest and reconciles pods', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'apply', resource: '', flags: { f: 'deployment.yaml' }, args: [] }, manifests)
    expect(result.output).toBe('deployment.apps/shop created')
    expect(result.state.namespaces['default'].deployments['shop'].replicas).toBe(2)
    expect(Object.values(result.state.namespaces['default'].pods)).toHaveLength(2)
  })

  it('applying twice reports configured on the second call', () => {
    const state = createClusterState()
    const first = applyCommand(state, { verb: 'apply', resource: '', flags: { f: 'service.yaml' }, args: [] }, manifests)
    const second = applyCommand(first.state, { verb: 'apply', resource: '', flags: { f: 'service.yaml' }, args: [] }, manifests)
    expect(first.output).toBe('service/shop created')
    expect(second.output).toBe('service/shop configured')
  })

  it('creates a ConfigMap from a manifest', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'apply', resource: '', flags: { f: 'configmap.yaml' }, args: [] }, manifests)
    expect(result.state.namespaces['default'].configmaps['app-config'].data.ENV).toBe('production')
  })

  it('creates an Ingress from a manifest', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'apply', resource: '', flags: { f: 'ingress.yaml' }, args: [] }, manifests)
    expect(result.state.namespaces['default'].ingresses['shop-ingress'].rules[0].host).toBe('shop.local')
  })

  it('errors when the file is not in the manifest map', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'apply', resource: '', flags: { f: 'missing.yaml' }, args: [] }, manifests)
    expect(result.error).toBe(true)
  })

  it('errors when -f is missing', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'apply', resource: '', flags: {}, args: [] }, manifests)
    expect(result.error).toBe(true)
  })
})

describe('applyCommand — simulated time advances on mutating verbs only', () => {
  it('advances time by 30s on create', () => {
    const state = createClusterState()
    const result = applyCommand(state, {
      verb: 'create', resource: 'namespace', name: 'prod',
      flags: {}, args: [],
    })
    expect(result.state.time).toBe(30)
  })

  it('does not advance time on get', () => {
    const state = createClusterState()
    const result = applyCommand(state, { verb: 'get', resource: 'pods', name: undefined, flags: {}, args: [] })
    expect(result.state.time).toBe(0)
  })

  it('does not advance time on describe', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'run', resource: 'pod', name: 'nginx',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    const timeAfterCreate = state.time
    const result = applyCommand(state, { verb: 'describe', resource: 'pod', name: 'nginx', flags: {}, args: [] })
    expect(result.state.time).toBe(timeAfterCreate)
  })

  it('accumulates across multiple mutating commands', () => {
    let state = createClusterState()
    state = applyCommand(state, {
      verb: 'create', resource: 'deployment', name: 'web',
      flags: { image: 'nginx:latest' }, args: [],
    }).state
    state = applyCommand(state, {
      verb: 'scale', resource: 'deployment', name: 'web',
      flags: { replicas: '3' }, args: [],
    }).state
    expect(state.time).toBe(60)
  })
})
