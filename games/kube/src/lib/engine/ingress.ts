import type {
  ClusterState,
  ParsedCommand,
  CommandResult,
  Ingress,
  IngressRule,
} from './resources'
import { updateNamespace } from './stateHelpers'
import { formatGetTable, formatAge } from './formatter'

// ---------------------------------------------------------------------------
// Ingress handlers
// ---------------------------------------------------------------------------

export function parseIngressRule(rule: string): IngressRule | null {
  const eqIdx = rule.lastIndexOf('=')
  if (eqIdx === -1) return null
  const hostPath = rule.slice(0, eqIdx)
  const serviceSpec = rule.slice(eqIdx + 1)

  const slashIdx = hostPath.indexOf('/')
  if (slashIdx === -1) return null
  const host = hostPath.slice(0, slashIdx)
  const path = hostPath.slice(slashIdx)

  const colonIdx = serviceSpec.lastIndexOf(':')
  if (colonIdx === -1) return null
  const serviceName = serviceSpec.slice(0, colonIdx)
  const servicePort = parseInt(serviceSpec.slice(colonIdx + 1), 10)
  if (isNaN(servicePort)) return null

  return { host, paths: [{ path, serviceName, servicePort }] }
}

export function handleCreateIngress(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (state.namespaces[ns].ingresses[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): ingresses.networking.k8s.io "${name}" already exists`,
      error: true,
    }
  }

  const ruleFlag = cmd.flags['rule']
  if (!ruleFlag) return { state, output: 'error: --rule is required', error: true }

  const rule = parseIngressRule(ruleFlag)
  if (!rule) return { state, output: `error: invalid --rule format "${ruleFlag}"`, error: true }

  const ingress: Ingress = { name, namespace: ns, rules: [rule], createdAt: state.time }
  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    ingresses: { ...nsState.ingresses, [name]: ingress },
  }))

  return { state: newState, output: `ingress.networking.k8s.io/${name} created` }
}

export function handleGetIngresses(state: ClusterState, ns: string, name?: string): CommandResult {
  const list = state.namespaces[ns].ingresses

  if (name) {
    const ing = list[name]
    if (!ing) return { state, output: `Error from server (NotFound): ingresses "${name}" not found`, error: true }
    const row = { NAME: ing.name, CLASS: '<none>', HOSTS: ing.rules.map((r) => r.host).join(','), ADDRESS: '<none>', PORTS: '80', AGE: formatAge(state.time - ing.createdAt) }
    return { state, output: formatGetTable([row], ['NAME', 'CLASS', 'HOSTS', 'ADDRESS', 'PORTS', 'AGE']) }
  }

  const items = Object.values(list)
  if (items.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  const rows = items.map((ing) => ({
    NAME: ing.name,
    CLASS: '<none>',
    HOSTS: ing.rules.map((r) => r.host).join(','),
    ADDRESS: '<none>',
    PORTS: '80',
    AGE: formatAge(state.time - ing.createdAt),
  }))
  return { state, output: formatGetTable(rows, ['NAME', 'CLASS', 'HOSTS', 'ADDRESS', 'PORTS', 'AGE']) }
}

export function handleDeleteIngress(state: ClusterState, ns: string, name?: string): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (!state.namespaces[ns].ingresses[name]) {
    return { state, output: `Error from server (NotFound): ingresses "${name}" not found`, error: true }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const { [name]: _removed, ...rest } = nsState.ingresses
    return { ...nsState, ingresses: rest }
  })

  return { state: newState, output: `ingress.networking.k8s.io "${name}" deleted` }
}
