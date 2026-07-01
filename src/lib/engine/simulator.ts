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
  Ingress,
  IngressRule,
} from './resources'
import { load } from 'js-yaml'
import {
  formatGetTable,
  formatDescribePod,
  formatDescribeDeployment,
  formatDescribeService,
  formatDescribeConfigMap,
  formatDescribeSecret,
  formatDescribeIngress,
} from './formatter'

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
// Deployment helpers
// ---------------------------------------------------------------------------

let suffixCounter = 0

function nextPodSuffix(): string {
  suffixCounter++
  return suffixCounter.toString(36).padStart(5, '0').slice(-5)
}

function reconcilePods(
  state: ClusterState,
  ns: string,
  deployName: string,
  desired: number,
  image: string,
  labels: Record<string, string>,
): ClusterState {
  const nsState = state.namespaces[ns]
  const existing = Object.values(nsState.pods).filter(
    (p) => p.labels['app'] === deployName,
  )
  const currentCount = existing.length

  let pods = { ...nsState.pods }

  if (currentCount < desired) {
    for (let i = currentCount; i < desired; i++) {
      const podName = `${deployName}-${nextPodSuffix()}`
      pods[podName] = {
        name: podName,
        namespace: ns,
        image,
        status: 'Running',
        labels: { ...labels },
        restarts: 0,
        ready: true,
        createdAt: state.time,
      }
    }
  } else if (currentCount > desired) {
    let toRemove = currentCount - desired
    for (const pod of existing) {
      if (toRemove <= 0) break
      const { [pod.name]: _, ...rest } = pods
      pods = rest
      toRemove--
    }
  }

  return updateNamespace(state, ns, (nsState) => ({ ...nsState, pods }))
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

// ---------------------------------------------------------------------------
// Ingress handlers
// ---------------------------------------------------------------------------

function parseIngressRule(rule: string): IngressRule | null {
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

function handleCreateIngress(state: ClusterState, ns: string, cmd: ParsedCommand): CommandResult {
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

  const ingress: Ingress = { name, namespace: ns, rules: [rule] }
  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    ingresses: { ...nsState.ingresses, [name]: ingress },
  }))

  return { state: newState, output: `ingress.networking.k8s.io/${name} created` }
}

function handleGetIngresses(state: ClusterState, ns: string, name?: string): CommandResult {
  const list = state.namespaces[ns].ingresses

  if (name) {
    const ing = list[name]
    if (!ing) return { state, output: `Error from server (NotFound): ingresses "${name}" not found`, error: true }
    const row = { NAME: ing.name, CLASS: '<none>', HOSTS: ing.rules.map((r) => r.host).join(','), ADDRESS: '<none>', PORTS: '80', AGE: '0s' }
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
    AGE: '0s',
  }))
  return { state, output: formatGetTable(rows, ['NAME', 'CLASS', 'HOSTS', 'ADDRESS', 'PORTS', 'AGE']) }
}

function handleDeleteIngress(state: ClusterState, ns: string, name?: string): CommandResult {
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
// apply -f handler
// ---------------------------------------------------------------------------

interface K8sManifest {
  kind?: string
  metadata?: { name?: string; namespace?: string; labels?: Record<string, string> }
  spec?: Record<string, unknown>
  data?: Record<string, string>
  type?: string
}

function applyPod(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const containers = (manifest.spec?.containers as Array<{ image?: string }> | undefined) ?? []
  const image = containers[0]?.image
  if (!image) return { state, output: `error: pod manifest for "${name}" is missing spec.containers[0].image`, error: true }

  const existing = state.namespaces[ns].pods[name]
  const pod: Pod = {
    name,
    namespace: ns,
    image,
    status: 'Running',
    labels: manifest.metadata?.labels ?? { run: name },
    restarts: existing?.restarts ?? 0,
    ready: true,
    createdAt: existing?.createdAt ?? state.time,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    pods: { ...nsState.pods, [name]: pod },
  }))

  return { state: newState, output: `pod/${name} ${existing ? 'configured' : 'created'}` }
}

function applyDeployment(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as { replicas?: number; template?: { spec?: { containers?: Array<{ image?: string }> } } } | undefined
  const image = spec?.template?.spec?.containers?.[0]?.image
  if (!image) {
    return { state, output: `error: deployment manifest for "${name}" is missing spec.template.spec.containers[0].image`, error: true }
  }
  const replicas = spec?.replicas ?? 1
  const existing = state.namespaces[ns].deployments[name]
  const labels = manifest.metadata?.labels ?? { app: name }

  const deployment: Deployment = { name, namespace: ns, image, replicas, selector: labels, labels, strategy: 'RollingUpdate' }
  const rs: ReplicaSet = { name, namespace: ns, replicas, selector: labels, template: { image, labels }, ownerDeployment: name }

  let newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: { ...nsState.deployments, [name]: deployment },
    replicasets: { ...nsState.replicasets, [name]: rs },
  }))
  newState = reconcilePods(newState, ns, name, replicas, image, labels)

  return { state: newState, output: `deployment.apps/${name} ${existing ? 'configured' : 'created'}` }
}

function applyService(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as { type?: ServiceType; selector?: Record<string, string>; ports?: Array<{ port?: number; targetPort?: number }> } | undefined
  const port = spec?.ports?.[0]?.port
  if (!port) return { state, output: `error: service manifest for "${name}" is missing spec.ports[0].port`, error: true }

  const existing = state.namespaces[ns].services[name]
  const svc: Service = {
    name,
    namespace: ns,
    type: spec?.type ?? 'ClusterIP',
    port,
    targetPort: spec?.ports?.[0]?.targetPort ?? port,
    selector: spec?.selector ?? {},
    labels: manifest.metadata?.labels ?? { app: name },
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    services: { ...nsState.services, [name]: svc },
  }))

  return { state: newState, output: `service/${name} ${existing ? 'configured' : 'created'}` }
}

function applyConfigMap(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const existing = state.namespaces[ns].configmaps[name]
  const cm: ConfigMap = { name, namespace: ns, data: manifest.data ?? {} }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    configmaps: { ...nsState.configmaps, [name]: cm },
  }))

  return { state: newState, output: `configmap/${name} ${existing ? 'configured' : 'created'}` }
}

function applySecret(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const existing = state.namespaces[ns].secrets[name]
  const secret: Secret = { name, namespace: ns, type: manifest.type ?? 'Opaque', data: manifest.data ?? {} }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    secrets: { ...nsState.secrets, [name]: secret },
  }))

  return { state: newState, output: `secret/${name} ${existing ? 'configured' : 'created'}` }
}

function applyIngress(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  type RawRule = { host?: string; http?: { paths?: Array<{ path?: string; backend?: { service?: { name?: string; port?: { number?: number } } } }> } }
  const spec = manifest.spec as { rules?: RawRule[] } | undefined

  const rules: IngressRule[] = (spec?.rules ?? []).map((r) => ({
    host: r.host ?? '',
    paths: (r.http?.paths ?? []).map((p) => ({
      path: p.path ?? '/',
      serviceName: p.backend?.service?.name ?? '',
      servicePort: p.backend?.service?.port?.number ?? 80,
    })),
  }))
  if (rules.length === 0) return { state, output: `error: ingress manifest for "${name}" has no rules`, error: true }

  const existing = state.namespaces[ns].ingresses[name]
  const ingress: Ingress = { name, namespace: ns, rules }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    ingresses: { ...nsState.ingresses, [name]: ingress },
  }))

  return { state: newState, output: `ingress.networking.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}

function handleApply(
  state: ClusterState,
  cmd: ParsedCommand,
  manifests: Record<string, string>,
): CommandResult {
  const filename = cmd.flags['f'] ?? cmd.flags['filename']
  if (!filename) return { state, output: 'error: -f is required', error: true }

  const text = manifests[filename]
  if (!text) return { state, output: `error: the path "${filename}" does not exist`, error: true }

  let doc: unknown
  try {
    doc = load(text)
  } catch {
    return { state, output: `error: unable to parse "${filename}"`, error: true }
  }

  const manifest = doc as K8sManifest
  const kind = manifest.kind
  const name = manifest.metadata?.name
  if (!kind || !name) {
    return { state, output: `error: manifest in "${filename}" is missing kind or metadata.name`, error: true }
  }

  const ns = manifest.metadata?.namespace ?? state.currentNamespace
  if (!state.namespaces[ns]) {
    return { state, output: `Error from server (NotFound): namespaces "${ns}" not found`, error: true }
  }

  switch (kind) {
    case 'Pod': return applyPod(state, ns, manifest, name)
    case 'Deployment': return applyDeployment(state, ns, manifest, name)
    case 'Service': return applyService(state, ns, manifest, name)
    case 'ConfigMap': return applyConfigMap(state, ns, manifest, name)
    case 'Secret': return applySecret(state, ns, manifest, name)
    case 'Ingress': return applyIngress(state, ns, manifest, name)
    default: return { state, output: `error: unsupported kind "${kind}"`, error: true }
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
      return { state, output: `No resources found in ${ns} namespace.` }

    case 'create':
      if (resource === 'deployments') return handleCreateDeployment(state, ns, cmd)
      if (resource === 'configmaps') return handleCreateConfigMap(state, ns, cmd)
      if (resource === 'secrets') return handleCreateSecret(state, ns, cmd)
      if (resource === 'ingresses') return handleCreateIngress(state, ns, cmd)
      return {
        state,
        output: `error: create not supported for ${resource}`,
        error: true,
      }

    case 'delete':
      if (resource === 'pods') return handleDeletePod(state, ns, cmd.name)
      if (resource === 'deployments') return handleDeleteDeployment(state, ns, cmd.name)
      if (resource === 'ingresses') return handleDeleteIngress(state, ns, cmd.name)
      return {
        state,
        output: `error: delete not supported for ${resource}`,
        error: true,
      }

    case 'scale':
      return handleScale(state, ns, cmd)

    case 'expose':
      return handleExpose(state, ns, cmd)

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
