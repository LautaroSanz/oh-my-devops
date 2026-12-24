import type {
  ClusterState,
  CommandResult,
  DaemonSet,
  StatefulSet,
  NetworkPolicy,
  Role,
  RoleBinding,
} from './resources'
import type { K8sManifest } from './applyManifests'
import { updateNamespace } from './stateHelpers'

export function applyDaemonSet(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as {
    selector?: { matchLabels?: Record<string, string> }
    template?: { spec?: { containers?: Array<{ image?: string }> } }
  } | undefined
  const image = spec?.template?.spec?.containers?.[0]?.image
  if (!image) return { state, output: `error: daemonset manifest for "${name}" is missing spec.template.spec.containers[0].image`, error: true }

  const existing = state.namespaces[ns].daemonsets[name]
  const labels = manifest.metadata?.labels ?? {}
  const selector = spec?.selector?.matchLabels ?? labels

  const daemonset: DaemonSet = { name, namespace: ns, image, selector, labels, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    daemonsets: { ...nsState.daemonsets, [name]: daemonset },
  }))

  return { state: newState, output: `daemonset.apps/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyStatefulSet(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as {
    replicas?: number
    serviceName?: string
    selector?: { matchLabels?: Record<string, string> }
    template?: { spec?: { containers?: Array<{ image?: string }> } }
  } | undefined
  const image = spec?.template?.spec?.containers?.[0]?.image
  if (!image) return { state, output: `error: statefulset manifest for "${name}" is missing spec.template.spec.containers[0].image`, error: true }
  const serviceName = spec?.serviceName
  if (!serviceName) return { state, output: `error: statefulset manifest for "${name}" is missing spec.serviceName`, error: true }

  const existing = state.namespaces[ns].statefulsets[name]
  const labels = manifest.metadata?.labels ?? {}
  const selector = spec?.selector?.matchLabels ?? labels
  const replicas = spec?.replicas ?? 1

  const statefulset: StatefulSet = { name, namespace: ns, image, replicas, selector, labels, serviceName, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    statefulsets: { ...nsState.statefulsets, [name]: statefulset },
  }))

  return { state: newState, output: `statefulset.apps/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyNetworkPolicy(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  type RawIngressRule = { from?: Array<{ podSelector?: { matchLabels?: Record<string, string> } }> }
  const spec = manifest.spec as {
    podSelector?: { matchLabels?: Record<string, string> }
    policyTypes?: ('Ingress' | 'Egress')[]
    ingress?: RawIngressRule[]
  } | undefined

  const podSelector = spec?.podSelector?.matchLabels ?? {}
  const policyTypes = spec?.policyTypes ?? ['Ingress']
  const allowFrom = spec?.ingress?.flatMap((rule) =>
    (rule.from ?? []).map((f) => f.podSelector?.matchLabels ?? {}),
  )

  const existing = state.namespaces[ns].networkpolicies[name]
  const networkPolicy: NetworkPolicy = { name, namespace: ns, podSelector, policyTypes, allowFrom, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    networkpolicies: { ...nsState.networkpolicies, [name]: networkPolicy },
  }))

  return { state: newState, output: `networkpolicy.networking.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyRole(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const rules = (manifest.rules ?? []).map((r) => ({
    resources: r.resources ?? [],
    verbs: r.verbs ?? [],
  }))
  if (rules.length === 0) return { state, output: `error: role manifest for "${name}" has no rules`, error: true }

  const existing = state.namespaces[ns].roles[name]
  const role: Role = { name, namespace: ns, rules, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    roles: { ...nsState.roles, [name]: role },
  }))

  return { state: newState, output: `role.rbac.authorization.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyRoleBinding(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const subject = manifest.subjects?.[0]?.name
  const roleName = manifest.roleRef?.name
  if (!subject || !roleName) {
    return { state, output: `error: rolebinding manifest for "${name}" is missing subjects[0].name or roleRef.name`, error: true }
  }

  const existing = state.namespaces[ns].rolebindings[name]
  const roleBinding: RoleBinding = { name, namespace: ns, roleName, subject, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    rolebindings: { ...nsState.rolebindings, [name]: roleBinding },
  }))

  return { state: newState, output: `rolebinding.rbac.authorization.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}
