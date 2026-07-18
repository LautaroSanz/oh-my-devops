import type { Pod, Deployment, ReplicaSet, Service, ConfigMap, Secret, Ingress, Job, CronJob, DaemonSet, StatefulSet, HorizontalPodAutoscaler, Role, RoleBinding, NetworkPolicy } from './resources'

/**
 * Formats a list of resource records into a kubectl-style aligned table.
 * Returns an empty string when the rows array is empty.
 */
export function formatGetTable(
  rows: Array<Record<string, string>>,
  columns: string[],
): string {
  if (rows.length === 0) return ''

  const widths = columns.map((col) => {
    const maxDataWidth = Math.max(...rows.map((r) => (r[col] ?? '').length))
    return Math.max(col.length, maxDataWidth) + 3
  })

  const header = columns.map((col, i) => col.padEnd(widths[i])).join('')
  const body = rows.map((row) =>
    columns.map((col, i) => (row[col] ?? '').padEnd(widths[i])).join(''),
  )

  return [header, ...body].join('\n')
}

/**
 * Formats an elapsed-ticks duration into kubectl's compact AGE style
 * (e.g. `45s`, `12m`, `3h`, `2d`).
 */
export function formatAge(ticks: number): string {
  if (ticks < 60) return `${ticks}s`
  if (ticks < 3600) return `${Math.floor(ticks / 60)}m`
  if (ticks < 86400) return `${Math.floor(ticks / 3600)}h`
  return `${Math.floor(ticks / 86400)}d`
}

const POD_EVENT_REASONS: Record<string, { reason: string; message: string }> = {
  CrashLoopBackOff: { reason: 'BackOff', message: 'Back-off restarting failed container' },
  ImagePullBackOff: { reason: 'Failed', message: 'Error: ImagePullBackOff' },
  OOMKilled: { reason: 'OOMKilling', message: 'Memory cgroup out of memory: Killed process' },
  Error: { reason: 'Error', message: 'Container exited with non-zero status' },
}

function formatPodEvents(pod: Pod): string {
  const info = POD_EVENT_REASONS[pod.status]
  if (!info) return 'Events:       <none>'
  return [
    'Events:',
    '  Type     Reason     Age   From               Message',
    '  ----     ------     ----  ----               -------',
    `  Warning  ${info.reason.padEnd(9)}  0s    kubelet            ${info.message}`,
  ].join('\n')
}

/**
 * Produces a kubectl describe pod-style output.
 * The IP address is deterministically derived from the pod name so output
 * is reproducible and testable — no Math.random().
 */
export function formatDescribePod(pod: Pod, clusterTime: number): string {
  const age = formatAge(clusterTime - pod.createdAt)
  const labels = Object.entries(pod.labels)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ')
  const ip = derivePodIp(pod.name)

  return [
    `Name:         ${pod.name}`,
    `Namespace:    ${pod.namespace}`,
    `Status:       ${pod.status}`,
    `IP:           ${ip}`,
    `Labels:       ${labels}`,
    `Containers:`,
    `  ${pod.name}:`,
    `    Image:          ${pod.image}`,
    `    State:          ${pod.status}`,
    `    Ready:          ${pod.ready}`,
    `    Restart Count:  ${pod.restarts}`,
    `Age:          ${age}`,
    ``,
    formatPodEvents(pod),
  ].join('\n')
}

/**
 * Produces a kubectl describe deployment-style output.
 */
export function formatDescribeDeployment(d: Deployment, pods: Pod[]): string {
  const ready = pods.filter((p) => p.ready).length
  const labels = Object.entries(d.labels).map(([k, v]) => `${k}=${v}`).join(', ')
  const selector = Object.entries(d.selector).map(([k, v]) => `${k}=${v}`).join(',')

  return [
    `Name:                   ${d.name}`,
    `Namespace:              ${d.namespace}`,
    `Labels:                 ${labels}`,
    `Selector:               ${selector}`,
    `Replicas:               ${d.replicas} desired | ${pods.length} updated | ${pods.length} total | ${ready} available`,
    `StrategyType:           ${d.strategy}`,
    `Pod Template:`,
    `  Labels:  ${labels}`,
    `  Containers:`,
    `   ${d.name}:`,
    `    Image:      ${d.image}`,
  ].join('\n')
}

/**
 * Produces a kubectl describe replicaset-style output.
 */
export function formatDescribeReplicaSet(rs: ReplicaSet, readyCount: number): string {
  const labels = Object.entries(rs.template.labels).map(([k, v]) => `${k}=${v}`).join(',')
  const selector = Object.entries(rs.selector).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:         ${rs.name}`,
    `Namespace:    ${rs.namespace}`,
    `Labels:       ${labels}`,
    `Selector:     ${selector}`,
    `Replicas:     ${rs.replicas} current / ${readyCount} ready`,
    `Image:        ${rs.template.image}`,
  ].join('\n')
}

/**
 * Produces a kubectl describe service-style output.
 */
export function formatDescribeService(s: Service): string {
  const selector = Object.entries(s.selector).map(([k, v]) => `${k}=${v}`).join(',')

  return [
    `Name:              ${s.name}`,
    `Namespace:         ${s.namespace}`,
    `Selector:          ${selector}`,
    `Type:              ${s.type}`,
    `Port:              <unset>  ${s.port}/TCP`,
    `TargetPort:        ${s.targetPort}/TCP`,
  ].join('\n')
}

/**
 * Produces a kubectl describe configmap-style output.
 */
export function formatDescribeConfigMap(cm: ConfigMap): string {
  const dataLines = Object.entries(cm.data).map(([k, v]) => `${k}:\n----\n${v}`)

  return [
    `Name:         ${cm.name}`,
    `Namespace:    ${cm.namespace}`,
    ``,
    `Data`,
    `====`,
    ...dataLines,
  ].join('\n')
}

/**
 * Produces a kubectl describe secret-style output.
 * Never renders raw secret values — only byte lengths.
 */
export function formatDescribeSecret(s: Secret): string {
  const dataLines = Object.entries(s.data).map(([k, v]) => `${k}:  ${v.length} bytes`)

  return [
    `Name:         ${s.name}`,
    `Namespace:    ${s.namespace}`,
    `Type:         ${s.type}`,
    ``,
    `Data`,
    `====`,
    ...dataLines,
  ].join('\n')
}

/**
 * Produces a kubectl describe ingress-style output.
 */
export function formatDescribeIngress(ing: Ingress): string {
  const ruleLines = ing.rules.flatMap((r) =>
    r.paths.map((p) => `  ${r.host}   ${p.path}   ${p.serviceName}:${p.servicePort}`),
  )

  return [
    `Name:             ${ing.name}`,
    `Namespace:        ${ing.namespace}`,
    `Rules:`,
    `  Host        Path  Backends`,
    `  ----        ----  --------`,
    ...ruleLines,
  ].join('\n')
}

/**
 * DURATION is always 0s: this engine's Jobs complete instantly on creation
 * (a deliberate determinism decision), so there is no real elapsed runtime
 * to report — see Wave 2a spec's "Determinism decisions".
 */
export function formatDescribeJob(job: Job): string {
  const labels = Object.entries(job.labels).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:         ${job.name}`,
    `Namespace:    ${job.namespace}`,
    `Labels:       ${labels}`,
    `Image:        ${job.image}`,
    `Status:       ${job.status}`,
    `Completions:  ${job.completions}`,
    `Duration:     0s`,
  ].join('\n')
}

export function formatDescribeCronJob(cronjob: CronJob): string {
  const labels = Object.entries(cronjob.labels).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:         ${cronjob.name}`,
    `Namespace:    ${cronjob.namespace}`,
    `Labels:       ${labels}`,
    `Image:        ${cronjob.image}`,
    `Schedule:     ${cronjob.schedule}`,
    `Suspend:      False`,
    `Active Jobs:  <none>`,
  ].join('\n')
}

export function formatDescribeDaemonSet(ds: DaemonSet): string {
  const labels = Object.entries(ds.labels).map(([k, v]) => `${k}=${v}`).join(',')
  const selector = Object.entries(ds.selector).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:           ${ds.name}`,
    `Namespace:      ${ds.namespace}`,
    `Labels:         ${labels}`,
    `Selector:       ${selector}`,
    `Image:          ${ds.image}`,
    `Node-Selector:  <none>`,
  ].join('\n')
}

export function formatDescribeStatefulSet(sts: StatefulSet): string {
  const labels = Object.entries(sts.labels).map(([k, v]) => `${k}=${v}`).join(',')
  const selector = Object.entries(sts.selector).map(([k, v]) => `${k}=${v}`).join(',')
  return [
    `Name:          ${sts.name}`,
    `Namespace:     ${sts.namespace}`,
    `Labels:        ${labels}`,
    `Selector:      ${selector}`,
    `Service Name:  ${sts.serviceName}`,
    `Replicas:      ${sts.replicas} desired | ${sts.replicas} total`,
    `Image:         ${sts.image}`,
  ].join('\n')
}

export function formatDescribeHpa(hpa: HorizontalPodAutoscaler): string {
  return [
    `Name:                      ${hpa.name}`,
    `Namespace:                 ${hpa.namespace}`,
    `Reference:                 Deployment/${hpa.targetName}`,
    `Min replicas:              ${hpa.minReplicas}`,
    `Max replicas:              ${hpa.maxReplicas}`,
    `Target CPU utilization:    ${hpa.targetCPUPercent}%`,
  ].join('\n')
}

export function formatDescribeRole(role: Role): string {
  const ruleLines = role.rules.map((r) => `  Resources: ${r.resources.join(', ')}  Verbs: ${r.verbs.join(', ')}`)
  return [`Name:         ${role.name}`, `Namespace:    ${role.namespace}`, `PolicyRule:`, ...ruleLines].join('\n')
}

export function formatDescribeRoleBinding(rb: RoleBinding): string {
  return [
    `Name:         ${rb.name}`,
    `Namespace:    ${rb.namespace}`,
    `Role:         ${rb.roleName}`,
    `Subject:      ${rb.subject}`,
  ].join('\n')
}

export function formatDescribeNetworkPolicy(np: NetworkPolicy): string {
  const selector = Object.entries(np.podSelector).map(([k, v]) => `${k}=${v}`).join(',') || '<none>'
  const allowFromLines = np.allowFrom && np.allowFrom.length > 0
    ? np.allowFrom.map((sel) => `    From: ${Object.entries(sel).map(([k, v]) => `${k}=${v}`).join(',')}`)
    : ['    <none> (default deny)']
  return [
    `Name:          ${np.name}`,
    `Namespace:     ${np.namespace}`,
    `Pod Selector:  ${selector}`,
    `Policy Types:  ${np.policyTypes.join(', ')}`,
    `Allow Ingress From:`,
    ...allowFromLines,
  ].join('\n')
}

/**
 * Generic kubectl describe-style dump for resource kinds that don't yet
 * have bespoke formatting (Wave 2a scope: correctness of state, not output
 * fidelity — see spec's "explicitly out of scope" section).
 */
export function formatDescribeGeneric(kind: string, item: Record<string, unknown>): string {
  const lines = Object.entries(item)
    .filter(([key]) => key !== 'name' && key !== 'namespace')
    .map(([key, value]) => `${key}:  ${typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}`)

  return [`Name:         ${String(item.name)}`, `Namespace:    ${String(item.namespace)}`, ...lines].join('\n')
}

/**
 * Serialises a Pod to a kubectl-style YAML string.
 */
export function formatPodAsYaml(pod: Pod): string {
  const labelLines = Object.entries(pod.labels)
    .map(([k, v]) => `    ${k}: "${v}"`)
    .join('\n')

  return [
    'apiVersion: v1',
    'kind: Pod',
    'metadata:',
    `  name: ${pod.name}`,
    `  namespace: ${pod.namespace}`,
    '  labels:',
    labelLines,
    'spec:',
    '  containers:',
    `  - name: ${pod.name}`,
    `    image: ${pod.image}`,
    'status:',
    `  phase: ${pod.status}`,
  ].join('\n')
}

/**
 * Serialises a Pod to a pretty-printed JSON string matching the Kubernetes
 * object format.
 */
export function formatPodAsJson(pod: Pod): string {
  const obj = {
    apiVersion: 'v1',
    kind: 'Pod',
    metadata: {
      name: pod.name,
      namespace: pod.namespace,
      labels: pod.labels,
    },
    spec: {
      containers: [{ name: pod.name, image: pod.image }],
    },
    status: { phase: pod.status },
  }
  return JSON.stringify(obj, null, 2)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Derives a deterministic IPv4 address in the 10.244.0.x range from a pod
 * name using a simple djb2 hash.  The last octet is always 1–254, so output
 * is a valid unicast address and never changes for the same pod name.
 */
function derivePodIp(name: string): string {
  let hash = 5381
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) + hash) ^ name.charCodeAt(i)
  }
  const octet = (Math.abs(hash) % 254) + 1
  return `10.244.0.${octet}`
}
