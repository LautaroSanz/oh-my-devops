import type {
  ClusterState,
  NamespaceState,
  ParsedCommand,
  CommandResult,
  Pod,
} from './resources'

// ---------------------------------------------------------------------------
// Namespace factory
// ---------------------------------------------------------------------------

function createEmptyNamespace(): NamespaceState {
  return {
    pods: {},
    deployments: {},
    replicasets: {},
    services: {},
    configmaps: {},
    secrets: {},
    ingresses: {},
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function createClusterState(): ClusterState {
  return {
    namespaces: {
      default: createEmptyNamespace(),
      'kube-system': createEmptyNamespace(),
    },
    currentNamespace: 'default',
    time: 0,
  }
}

// ---------------------------------------------------------------------------
// Immutable helpers
// ---------------------------------------------------------------------------

function updateNamespace(
  state: ClusterState,
  ns: string,
  updater: (nsState: NamespaceState) => NamespaceState,
): ClusterState {
  return {
    ...state,
    namespaces: {
      ...state.namespaces,
      [ns]: updater(state.namespaces[ns]),
    },
  }
}

// ---------------------------------------------------------------------------
// Resource alias normalization — covers kubectl conventions
// ---------------------------------------------------------------------------

const RESOURCE_ALIASES: Record<string, string> = {
  pod: 'pods',
  pods: 'pods',
  deployment: 'deployments',
  deployments: 'deployments',
  deploy: 'deployments',
  service: 'services',
  services: 'services',
  svc: 'services',
  configmap: 'configmaps',
  configmaps: 'configmaps',
  cm: 'configmaps',
  secret: 'secrets',
  secrets: 'secrets',
  ingress: 'ingresses',
  ingresses: 'ingresses',
  ing: 'ingresses',
  namespace: 'namespaces',
  namespaces: 'namespaces',
  ns: 'namespaces',
  replicaset: 'replicasets',
  replicasets: 'replicasets',
  rs: 'replicasets',
}

function normalizeResource(resource: string): string | undefined {
  return RESOURCE_ALIASES[resource.toLowerCase()]
}

function resolveNs(state: ClusterState, flags: Record<string, string>): string {
  return flags['n'] ?? flags['namespace'] ?? state.currentNamespace
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function formatAge(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
  return `${Math.floor(seconds / 86400)}d`
}

function formatPodRow(pod: Pod): string {
  const ready = pod.ready ? '1/1' : '0/1'
  return `${pod.name.padEnd(21)}${ready.padEnd(8)}${pod.status.padEnd(23)}${String(pod.restarts).padEnd(11)}${formatAge(0)}`
}

// ---------------------------------------------------------------------------
// Pod handlers
// ---------------------------------------------------------------------------

function handleRun(state: ClusterState, cmd: ParsedCommand): CommandResult {
  const ns = resolveNs(state, cmd.flags)
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const image = cmd.flags['image']
  if (!image) return { state, output: 'error: --image is required', error: true }

  if (!state.namespaces[ns]) {
    return {
      state,
      output: `Error from server (NotFound): namespaces "${ns}" not found`,
      error: true,
    }
  }

  if (state.namespaces[ns].pods[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): pods "${name}" already exists`,
      error: true,
    }
  }

  const pod: Pod = {
    name,
    namespace: ns,
    image,
    status: 'Running',
    labels: { run: name },
    restarts: 0,
    ready: true,
    createdAt: state.time,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    pods: { ...nsState.pods, [name]: pod },
  }))

  return { state: newState, output: `pod/${name} created` }
}

function handleGetPods(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  const pods = state.namespaces[ns].pods

  if (name) {
    const pod = pods[name]
    if (!pod) {
      return {
        state,
        output: `Error from server (NotFound): pods "${name}" not found`,
        error: true,
      }
    }
    const header = 'NAME                 READY   STATUS                 RESTARTS   AGE'
    return { state, output: `${header}\n${formatPodRow(pod)}` }
  }

  const podList = Object.values(pods)
  if (podList.length === 0) {
    return { state, output: `No resources found in ${ns} namespace.` }
  }

  const header = 'NAME                 READY   STATUS                 RESTARTS   AGE'
  const rows = podList.map(formatPodRow)
  return { state, output: [header, ...rows].join('\n') }
}

function handleDeletePod(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (!state.namespaces[ns].pods[name]) {
    return {
      state,
      output: `Error from server (NotFound): pods "${name}" not found`,
      error: true,
    }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const { [name]: _removed, ...rest } = nsState.pods
    return { ...nsState, pods: rest }
  })

  return { state: newState, output: `pod "${name}" deleted` }
}

// ---------------------------------------------------------------------------
// Namespace handlers
// ---------------------------------------------------------------------------

function handleCreateNamespace(
  state: ClusterState,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (state.namespaces[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): namespaces "${name}" already exists`,
      error: true,
    }
  }

  return {
    state: {
      ...state,
      namespaces: { ...state.namespaces, [name]: createEmptyNamespace() },
    },
    output: `namespace/${name} created`,
  }
}

function handleDeleteNamespace(
  state: ClusterState,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const PROTECTED = new Set(['default', 'kube-system'])
  if (PROTECTED.has(name)) {
    return {
      state,
      output: `Error from server (Forbidden): namespace "${name}" is protected`,
      error: true,
    }
  }

  if (!state.namespaces[name]) {
    return {
      state,
      output: `Error from server (NotFound): namespaces "${name}" not found`,
      error: true,
    }
  }

  const { [name]: _removed, ...rest } = state.namespaces
  return {
    state: { ...state, namespaces: rest },
    output: `namespace "${name}" deleted`,
  }
}

function handleGetNamespaces(state: ClusterState): CommandResult {
  const names = Object.keys(state.namespaces)
  const header = 'NAME                 STATUS   AGE'
  const rows = names.map((n) => `${n.padEnd(21)}Active   0s`)
  return { state, output: [header, ...rows].join('\n') }
}

// ---------------------------------------------------------------------------
// Config handler
// ---------------------------------------------------------------------------

function handleConfig(state: ClusterState, cmd: ParsedCommand): CommandResult {
  if (cmd.resource === 'set-context') {
    const ns = cmd.flags['namespace']
    if (!ns) return { state, output: 'error: --namespace is required', error: true }

    if (!state.namespaces[ns]) {
      return {
        state,
        output: `Error from server (NotFound): namespaces "${ns}" not found`,
        error: true,
      }
    }

    return {
      state: { ...state, currentNamespace: ns },
      output: `Context modified: namespace set to "${ns}".`,
    }
  }

  return {
    state,
    output: `error: unknown config command "${cmd.resource}"`,
    error: true,
  }
}

// ---------------------------------------------------------------------------
// Main dispatcher
// ---------------------------------------------------------------------------

export function applyCommand(
  state: ClusterState,
  cmd: ParsedCommand,
): CommandResult {
  // 'run' is handled before namespace resolution (it resolves ns internally)
  if (cmd.verb === 'run') return handleRun(state, cmd)

  // 'config' does not operate on a namespaced resource
  if (cmd.verb === 'config') return handleConfig(state, cmd)

  const resource = normalizeResource(cmd.resource ?? '')

  if (!resource) {
    return {
      state,
      output: `error: the server doesn't have a resource type "${cmd.resource}"`,
      error: true,
    }
  }

  // Namespace operations don't use a namespace context themselves
  if (resource === 'namespaces') {
    switch (cmd.verb) {
      case 'create':
        return handleCreateNamespace(state, cmd.name)
      case 'delete':
        return handleDeleteNamespace(state, cmd.name)
      case 'get':
        return handleGetNamespaces(state)
      default:
        return {
          state,
          output: `error: unknown verb "${cmd.verb}" for namespaces`,
          error: true,
        }
    }
  }

  // All other resources require a valid namespace context
  const ns = resolveNs(state, cmd.flags)
  if (!state.namespaces[ns]) {
    return {
      state,
      output: `Error from server (NotFound): namespaces "${ns}" not found`,
      error: true,
    }
  }

  switch (cmd.verb) {
    case 'get':
      if (resource === 'pods') return handleGetPods(state, ns, cmd.name)
      return { state, output: `No resources found in ${ns} namespace.` }

    case 'delete':
      if (resource === 'pods') return handleDeletePod(state, ns, cmd.name)
      return {
        state,
        output: `error: delete not supported for ${resource}`,
        error: true,
      }

    default:
      return {
        state,
        output: `error: unknown command "${cmd.verb}"`,
        error: true,
      }
  }
}
