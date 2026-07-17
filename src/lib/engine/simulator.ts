import type {
  ClusterState,
  NamespaceState,
  ParsedCommand,
  CommandResult,
  Pod,
  Deployment,
  ReplicaSet,
  Service,
  ServiceType,
  ConfigMap,
  Secret,
} from './resources'
import {
  formatGetTable,
  formatDescribePod,
  formatDescribeDeployment,
  formatDescribeService,
  formatDescribeConfigMap,
  formatDescribeSecret,
  formatDescribeIngress,
  formatDescribeGeneric,
} from './formatter'
import { updateNamespace, reconcilePods, resolveNs } from './stateHelpers'
import { handleCreateIngress, handleGetIngresses, handleDeleteIngress } from './ingress'
import { handleApply } from './applyManifests'
import { handleGenericGet, handleGenericDelete } from './genericResource'
import { handleCreateJob, handleCreateCronJob } from './jobs'
import { handleAutoscale } from './autoscaling'
import { handleAuthCanI } from './rbac'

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
    jobs: {},
    cronjobs: {},
    daemonsets: {},
    statefulsets: {},
    hpas: {},
    roles: {},
    rolebindings: {},
    networkpolicies: {},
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
  job: 'jobs',
  jobs: 'jobs',
  cronjob: 'cronjobs',
  cronjobs: 'cronjobs',
  cj: 'cronjobs',
  daemonset: 'daemonsets',
  daemonsets: 'daemonsets',
  ds: 'daemonsets',
  statefulset: 'statefulsets',
  statefulsets: 'statefulsets',
  sts: 'statefulsets',
  hpa: 'hpas',
  hpas: 'hpas',
  horizontalpodautoscaler: 'hpas',
  horizontalpodautoscalers: 'hpas',
  role: 'roles',
  roles: 'roles',
  rolebinding: 'rolebindings',
  rolebindings: 'rolebindings',
  networkpolicy: 'networkpolicies',
  networkpolicies: 'networkpolicies',
  netpol: 'networkpolicies',
}

const ADVANCED_GENERIC_RESOURCES = new Set([
  'jobs', 'cronjobs', 'daemonsets', 'statefulsets', 'hpas', 'roles', 'rolebindings', 'networkpolicies',
])

function normalizeResource(resource: string): string | undefined {
  return RESOURCE_ALIASES[resource.toLowerCase()]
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

function handleLogs(state: ClusterState, ns: string, name?: string): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const pod = state.namespaces[ns].pods[name]
  if (!pod) {
    return {
      state,
      output: `Error from server (NotFound): pods "${name}" not found`,
      error: true,
    }
  }

  return { state, output: (pod.logs ?? []).join('\n') }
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
// Deployment handlers
// ---------------------------------------------------------------------------

function handleCreateDeployment(
  state: ClusterState,
  ns: string,
  cmd: ParsedCommand,
): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const image = cmd.flags['image']
  if (!image) return { state, output: 'error: --image is required', error: true }

  if (state.namespaces[ns].deployments[name]) {
    return {
      state,
      output: `Error from server (AlreadyExists): deployments.apps "${name}" already exists`,
      error: true,
    }
  }

  const replicas = parseInt(cmd.flags['replicas'] ?? '1', 10)
  const labels = { app: name }

  const deployment: Deployment = {
    name,
    namespace: ns,
    image,
    replicas,
    selector: labels,
    labels,
    strategy: 'RollingUpdate',
  }

  const rs: ReplicaSet = {
    name,
    namespace: ns,
    replicas,
    selector: labels,
    template: { image, labels },
    ownerDeployment: name,
  }

  let newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: { ...nsState.deployments, [name]: deployment },
    replicasets: { ...nsState.replicasets, [name]: rs },
  }))

  newState = reconcilePods(newState, ns, name, replicas, image, labels)

  return { state: newState, output: `deployment.apps/${name} created` }
}

function handleScale(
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

function handleGetDeployments(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  const deploys = state.namespaces[ns].deployments

  if (name) {
    if (!deploys[name]) {
      return {
        state,
        output: `Error from server (NotFound): deployments.apps "${name}" not found`,
        error: true,
      }
    }
    const d = deploys[name]
    const pods = Object.values(state.namespaces[ns].pods).filter(
      (p) => p.labels['app'] === name,
    )
    const ready = pods.filter((p) => p.ready).length
    const row = {
      NAME: d.name,
      READY: `${ready}/${d.replicas}`,
      'UP-TO-DATE': String(d.replicas),
      AVAILABLE: String(ready),
      AGE: '0s',
    }
    return {
      state,
      output: formatGetTable([row], ['NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE']),
    }
  }

  const list = Object.values(deploys)
  if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  const rows = list.map((d) => {
    const pods = Object.values(state.namespaces[ns].pods).filter(
      (p) => p.labels['app'] === d.name,
    )
    const ready = pods.filter((p) => p.ready).length
    return {
      NAME: d.name,
      READY: `${ready}/${d.replicas}`,
      'UP-TO-DATE': String(d.replicas),
      AVAILABLE: String(ready),
      AGE: '0s',
    }
  })

  return {
    state,
    output: formatGetTable(rows, ['NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE']),
  }
}

function handleDeleteDeployment(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (!state.namespaces[ns].deployments[name]) {
    return {
      state,
      output: `Error from server (NotFound): deployments.apps "${name}" not found`,
      error: true,
    }
  }

  const pods = Object.fromEntries(
    Object.entries(state.namespaces[ns].pods).filter(
      ([, p]) => p.labels['app'] !== name,
    ),
  )

  const { [name]: _d, ...restDeploys } = state.namespaces[ns].deployments
  const { [name]: _rs, ...restRs } = state.namespaces[ns].replicasets

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: restDeploys,
    replicasets: restRs,
    pods,
  }))

  return { state: newState, output: `deployment.apps "${name}" deleted` }
}

// ---------------------------------------------------------------------------
// Service handlers
// ---------------------------------------------------------------------------

function handleExpose(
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
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    services: { ...nsState.services, [name]: svc },
  }))

  return { state: newState, output: `service/${name} exposed` }
}

function parseResourceSpec(flagValue: string): { cpu?: string; memory?: string } {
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

function handleSetResources(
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

function handleGetServices(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  const svcs = state.namespaces[ns].services

  if (name) {
    if (!svcs[name]) {
      return {
        state,
        output: `Error from server (NotFound): services "${name}" not found`,
        error: true,
      }
    }
    const s = svcs[name]
    const row = {
      NAME: s.name,
      TYPE: s.type,
      'CLUSTER-IP': '10.96.0.1',
      'EXTERNAL-IP': '<none>',
      'PORT(S)': `${s.port}/TCP`,
      AGE: '0s',
    }
    return {
      state,
      output: formatGetTable([row], ['NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE']),
    }
  }

  const list = Object.values(svcs)
  if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  const rows = list.map((s) => ({
    NAME: s.name,
    TYPE: s.type,
    'CLUSTER-IP': '10.96.0.1',
    'EXTERNAL-IP': '<none>',
    'PORT(S)': `${s.port}/TCP`,
    AGE: '0s',
  }))

  return {
    state,
    output: formatGetTable(rows, ['NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE']),
  }
}

function handleDeleteService(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (!state.namespaces[ns].services[name]) {
    return {
      state,
      output: `Error from server (NotFound): services "${name}" not found`,
      error: true,
    }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const { [name]: _removed, ...rest } = nsState.services
    return { ...nsState, services: rest }
  })

  return { state: newState, output: `service "${name}" deleted` }
}

// ---------------------------------------------------------------------------
// ConfigMap handlers
// ---------------------------------------------------------------------------

function handleCreateConfigMap(
  state: ClusterState,
  ns: string,
  cmd: ParsedCommand,
): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const data: Record<string, string> = {}
  for (const [k, v] of Object.entries(cmd.flags)) {
    if (k === 'from-literal') {
      const eqIdx = v.indexOf('=')
      if (eqIdx !== -1) data[v.slice(0, eqIdx)] = v.slice(eqIdx + 1)
    }
  }

  const cm: ConfigMap = { name, namespace: ns, data }
  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    configmaps: { ...nsState.configmaps, [name]: cm },
  }))

  return { state: newState, output: `configmap/${name} created` }
}

function handleGetConfigMaps(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  const cms = state.namespaces[ns].configmaps

  if (name) {
    if (!cms[name]) {
      return {
        state,
        output: `Error from server (NotFound): configmaps "${name}" not found`,
        error: true,
      }
    }
    const cm = cms[name]
    const row = { NAME: cm.name, DATA: String(Object.keys(cm.data).length), AGE: '0s' }
    return { state, output: formatGetTable([row], ['NAME', 'DATA', 'AGE']) }
  }

  const list = Object.values(cms)
  if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  const rows = list.map((cm) => ({
    NAME: cm.name,
    DATA: String(Object.keys(cm.data).length),
    AGE: '0s',
  }))
  return { state, output: formatGetTable(rows, ['NAME', 'DATA', 'AGE']) }
}

function handleDeleteConfigMap(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (!state.namespaces[ns].configmaps[name]) {
    return {
      state,
      output: `Error from server (NotFound): configmaps "${name}" not found`,
      error: true,
    }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const { [name]: _removed, ...rest } = nsState.configmaps
    return { ...nsState, configmaps: rest }
  })

  return { state: newState, output: `configmap "${name}" deleted` }
}

// ---------------------------------------------------------------------------
// Secret handlers
// ---------------------------------------------------------------------------

function handleCreateSecret(
  state: ClusterState,
  ns: string,
  cmd: ParsedCommand,
): CommandResult {
  const name = cmd.name
  if (!name) return { state, output: 'error: NAME is required', error: true }

  const data: Record<string, string> = {}
  for (const [k, v] of Object.entries(cmd.flags)) {
    if (k === 'from-literal') {
      const eqIdx = v.indexOf('=')
      if (eqIdx !== -1) data[v.slice(0, eqIdx)] = v.slice(eqIdx + 1)
    }
  }

  const secret: Secret = {
    name,
    namespace: ns,
    type: cmd.flags['type'] ?? 'Opaque',
    data,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    secrets: { ...nsState.secrets, [name]: secret },
  }))

  return { state: newState, output: `secret/${name} created` }
}

function handleGetSecrets(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  const secrets = state.namespaces[ns].secrets

  if (name) {
    if (!secrets[name]) {
      return {
        state,
        output: `Error from server (NotFound): secrets "${name}" not found`,
        error: true,
      }
    }
    const s = secrets[name]
    const row = { NAME: s.name, TYPE: s.type, DATA: String(Object.keys(s.data).length), AGE: '0s' }
    return { state, output: formatGetTable([row], ['NAME', 'TYPE', 'DATA', 'AGE']) }
  }

  const list = Object.values(secrets)
  if (list.length === 0) return { state, output: `No resources found in ${ns} namespace.` }

  const rows = list.map((s) => ({
    NAME: s.name,
    TYPE: s.type,
    DATA: String(Object.keys(s.data).length),
    AGE: '0s',
  }))
  return { state, output: formatGetTable(rows, ['NAME', 'TYPE', 'DATA', 'AGE']) }
}

function handleDeleteSecret(
  state: ClusterState,
  ns: string,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  if (!state.namespaces[ns].secrets[name]) {
    return {
      state,
      output: `Error from server (NotFound): secrets "${name}" not found`,
      error: true,
    }
  }

  const newState = updateNamespace(state, ns, (nsState) => {
    const { [name]: _removed, ...rest } = nsState.secrets
    return { ...nsState, secrets: rest }
  })

  return { state: newState, output: `secret "${name}" deleted` }
}

// ---------------------------------------------------------------------------
// Describe handler
// ---------------------------------------------------------------------------

function handleDescribe(
  state: ClusterState,
  ns: string,
  resource: string,
  name?: string,
): CommandResult {
  if (!name) return { state, output: 'error: NAME is required', error: true }

  switch (resource) {
    case 'pods': {
      const pod = state.namespaces[ns].pods[name]
      if (!pod) return { state, output: `Error from server (NotFound): pods "${name}" not found`, error: true }
      return { state, output: formatDescribePod(pod, state.time) }
    }
    case 'deployments': {
      const d = state.namespaces[ns].deployments[name]
      if (!d) return { state, output: `Error from server (NotFound): deployments.apps "${name}" not found`, error: true }
      const pods = Object.values(state.namespaces[ns].pods).filter((p) => p.labels['app'] === name)
      return { state, output: formatDescribeDeployment(d, pods) }
    }
    case 'services': {
      const s = state.namespaces[ns].services[name]
      if (!s) return { state, output: `Error from server (NotFound): services "${name}" not found`, error: true }
      return { state, output: formatDescribeService(s) }
    }
    case 'configmaps': {
      const cm = state.namespaces[ns].configmaps[name]
      if (!cm) return { state, output: `Error from server (NotFound): configmaps "${name}" not found`, error: true }
      return { state, output: formatDescribeConfigMap(cm) }
    }
    case 'secrets': {
      const s = state.namespaces[ns].secrets[name]
      if (!s) return { state, output: `Error from server (NotFound): secrets "${name}" not found`, error: true }
      return { state, output: formatDescribeSecret(s) }
    }
    case 'ingresses': {
      const ing = state.namespaces[ns].ingresses[name]
      if (!ing) return { state, output: `Error from server (NotFound): ingresses "${name}" not found`, error: true }
      return { state, output: formatDescribeIngress(ing) }
    }
    default:
      if (ADVANCED_GENERIC_RESOURCES.has(resource)) {
        const collection = state.namespaces[ns][resource as keyof NamespaceState] as unknown as Record<string, Record<string, unknown>>
        const item = collection[name]
        if (!item) return { state, output: `Error from server (NotFound): ${resource} "${name}" not found`, error: true }
        return { state, output: formatDescribeGeneric(resource, item) }
      }
      return { state, output: `error: describe not supported for ${resource}`, error: true }
  }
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
  manifests: Record<string, string> = {},
): CommandResult {
  // 'run' is handled before namespace resolution (it resolves ns internally)
  if (cmd.verb === 'run') return handleRun(state, cmd)

  // 'apply' resolves its own namespace from the manifest (or falls back to current)
  if (cmd.verb === 'apply') return handleApply(state, cmd, manifests)

  // 'config' does not operate on a namespaced resource
  if (cmd.verb === 'config') return handleConfig(state, cmd)

  // 'auth can-i' resolves its own namespace and isn't a real resource type
  // ("can-i" would otherwise fail resource normalization)
  if (cmd.verb === 'auth') return handleAuthCanI(state, cmd)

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
      if (resource === 'deployments') return handleGetDeployments(state, ns, cmd.name)
      if (resource === 'services') return handleGetServices(state, ns, cmd.name)
      if (resource === 'configmaps') return handleGetConfigMaps(state, ns, cmd.name)
      if (resource === 'secrets') return handleGetSecrets(state, ns, cmd.name)
      if (resource === 'ingresses') return handleGetIngresses(state, ns, cmd.name)
      if (ADVANCED_GENERIC_RESOURCES.has(resource)) return handleGenericGet(state, ns, resource as keyof NamespaceState, cmd.name)
      return { state, output: `No resources found in ${ns} namespace.` }

    case 'create':
      if (resource === 'deployments') return handleCreateDeployment(state, ns, cmd)
      if (resource === 'configmaps') return handleCreateConfigMap(state, ns, cmd)
      if (resource === 'secrets') return handleCreateSecret(state, ns, cmd)
      if (resource === 'ingresses') return handleCreateIngress(state, ns, cmd)
      if (resource === 'jobs') return handleCreateJob(state, ns, cmd)
      if (resource === 'cronjobs') return handleCreateCronJob(state, ns, cmd)
      return {
        state,
        output: `error: create not supported for ${resource}`,
        error: true,
      }

    case 'delete':
      if (resource === 'pods') return handleDeletePod(state, ns, cmd.name)
      if (resource === 'deployments') return handleDeleteDeployment(state, ns, cmd.name)
      if (resource === 'services') return handleDeleteService(state, ns, cmd.name)
      if (resource === 'configmaps') return handleDeleteConfigMap(state, ns, cmd.name)
      if (resource === 'secrets') return handleDeleteSecret(state, ns, cmd.name)
      if (resource === 'ingresses') return handleDeleteIngress(state, ns, cmd.name)
      if (ADVANCED_GENERIC_RESOURCES.has(resource)) return handleGenericDelete(state, ns, resource as keyof NamespaceState, cmd.name)
      return {
        state,
        output: `error: delete not supported for ${resource}`,
        error: true,
      }

    case 'scale':
      return handleScale(state, ns, cmd)

    case 'expose':
      return handleExpose(state, ns, cmd)

    case 'autoscale':
      return handleAutoscale(state, ns, cmd)

    case 'set':
      return handleSetResources(state, ns, cmd)

    case 'describe':
      return handleDescribe(state, ns, resource, cmd.name)

    case 'logs':
      return handleLogs(state, ns, cmd.name)

    default:
      return {
        state,
        output: `error: unknown command "${cmd.verb}"`,
        error: true,
      }
  }
}
