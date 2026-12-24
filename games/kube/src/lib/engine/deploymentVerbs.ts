import type {
  ClusterState,
  ParsedCommand,
  CommandResult,
  Service,
  ServiceType,
} from './resources'
import { updateNamespace, reconcilePods, normalizeResource } from './stateHelpers'

// ---------------------------------------------------------------------------
// Deployment-verb handlers — scale, expose, set resources
// ---------------------------------------------------------------------------

export function handleScale(
  state: ClusterState,
  ns: string,
  cmd: ParsedCommand,
): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const resource = normalizeResource(cmd.resource ?? '')
  if (resource !== 'deployments') {
    return {
      state,
      output: `error: scale is not supported for ${cmd.resource}`,
      error: true,
    }
  }

  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return {
      state,
      output: `Error from server (NotFound): deployments.apps "${name}" not found`,
      error: true,
    }
  }

  const replicas = parseInt(cmd.flags['replicas'] ?? '', 10)
  if (isNaN(replicas) || replicas < 0) {
    return {
      state,
      output: 'error: --replicas is required and must be a non-negative integer',
      error: true,
    }
  }

  let newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: { ...nsState.deployments, [name]: { ...deploy, replicas } },
    replicasets: {
      ...nsState.replicasets,
      [name]: { ...nsState.replicasets[name], replicas },
    },
  }))

  newState = reconcilePods(newState, ns, name, replicas, deploy.image, deploy.labels)

  return { state: newState, output: `deployment.apps/${name} scaled` }
}

export function handleExpose(
  state: ClusterState,
  ns: string,
  cmd: ParsedCommand,
): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const resource = normalizeResource(cmd.resource ?? '')
  if (resource !== 'deployments') {
    return {
      state,
      output: `error: expose is not supported for ${cmd.resource}`,
      error: true,
    }
  }

  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return {
      state,
      output: `Error from server (NotFound): deployments.apps "${name}" not found`,
      error: true,
    }
  }

  if (state.namespaces[ns].services[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): services "${name}" already exists`,
      error: true,
    }
  }

  const port = parseInt(cmd.flags['port'] ?? '', 10)
  if (isNaN(port)) {
    return { state, output: 'error: --port is required', error: true }
  }

  const targetPort = parseInt(cmd.flags['target-port'] ?? String(port), 10)
  const validTypes = ['ClusterIP', 'NodePort', 'LoadBalancer'] as const
  const typeFlag = cmd.flags['type'] ?? 'ClusterIP'
  if (!validTypes.includes(typeFlag as (typeof validTypes)[number])) {
    return { state, output: `error: invalid service type "${typeFlag}"`, error: true }
  }
  const type = typeFlag as ServiceType

  const svc: Service = {
    name,
    namespace: ns,
    type,
    port,
    targetPort,
    selector: { ...deploy.selector },
    labels: { app: name },
    createdAt: state.time,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    services: { ...nsState.services, [name]: svc },
  }))

  return { state: newState, output: `service/${name} exposed` }
}

export function parseResourceSpec(flagValue: string): { cpu?: string; memory?: string } {
  const result: { cpu?: string; memory?: string } = {}
  for (const pair of flagValue.split(',')) {
    const eqIdx = pair.indexOf('=')
    if (eqIdx === -1) continue
    const key = pair.slice(0, eqIdx)
    const value = pair.slice(eqIdx + 1)
    if (key === 'cpu' || key === 'memory') result[key] = value
  }
  return result
}

export function handleSetResources(
  state: ClusterState,
  ns: string,
  cmd: ParsedCommand,
): CommandResult {
  const resource = normalizeResource(cmd.resource ?? '')
  if (resource !== 'deployments') {
    return {
      state,
      output: `error: set resources is not supported for ${cmd.resource}`,
      error: true,
    }
  }

  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return {
      state,
      output: `Error from server (NotFound): deployments.apps "${name}" not found`,
      error: true,
    }
  }

  const requestsFlag = cmd.flags['requests']
  const limitsFlag = cmd.flags['limits']
  if (!requestsFlag && !limitsFlag) {
    return { state, output: 'error: --requests or --limits is required', error: true }
  }

  const resources = {
    ...(requestsFlag ? { requests: parseResourceSpec(requestsFlag) } : {}),
    ...(limitsFlag ? { limits: parseResourceSpec(limitsFlag) } : {}),
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: { ...nsState.deployments, [name]: { ...deploy, resources } },
  }))

  return { state: newState, output: `deployment.apps/${name} resource requirements updated` }
}
