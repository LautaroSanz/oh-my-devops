import type { Pod } from './resources'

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
  ].join('\n')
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

function formatAge(ticks: number): string {
  if (ticks < 60) return `${ticks}s`
  if (ticks < 3600) return `${Math.floor(ticks / 60)}m`
  if (ticks < 86400) return `${Math.floor(ticks / 3600)}h`
  return `${Math.floor(ticks / 86400)}d`
}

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
