import type { ClusterState, ParsedCommand, CommandResult, HorizontalPodAutoscaler } from './resources'
import { updateNamespace, normalizeResource } from './stateHelpers'

export function handleAutoscale(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const resource = normalizeResource(cmd.resource ?? '')
  if (resource !== 'deployments') {
    return {
      state,
      output: `error: autoscale is not supported for ${cmd.resource}`,
      error: true,
    }
  }

  const deploy = state.namespaces[ns].deployments[name]
  if (!deploy) {
    return { state, output: `Error from server (NotFound): deployments.apps "${name}" not found`, error: true }
  }

  if (state.namespaces[ns].hpas[name]) {
    return { state, output: `Error from server (AlreadyExists): horizontalpodautoscalers.autoscaling "${name}" already exists`, error: true }
  }

  const minReplicas = parseInt(cmd.flags['min'] ?? '', 10)
  const maxReplicas = parseInt(cmd.flags['max'] ?? '', 10)
  const targetCPUPercent = parseInt(cmd.flags['cpu-percent'] ?? '', 10)

  if (isNaN(minReplicas) || isNaN(maxReplicas) || isNaN(targetCPUPercent)) {
    return { state, output: 'error: --min, --max, and --cpu-percent are required and must be integers', error: true }
  }

  const hpa: HorizontalPodAutoscaler = {
    name,
    namespace: ns,
    targetName: name,
    minReplicas,
    maxReplicas,
    targetCPUPercent,
    createdAt: state.time,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    hpas: { ...nsState.hpas, [name]: hpa },
  }))

  return { state: newState, output: `horizontalpodautoscaler.autoscaling/${name} autoscaled` }
}
