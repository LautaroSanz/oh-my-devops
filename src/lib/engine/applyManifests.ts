import type {
  ClusterState,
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
import { updateNamespace, reconcilePods } from './stateHelpers'
import { applyDaemonSet, applyStatefulSet, applyNetworkPolicy, applyRole, applyRoleBinding } from './applyManifestsAdvanced'

// ---------------------------------------------------------------------------
// apply -f handler
// ---------------------------------------------------------------------------

export interface K8sManifest {
  kind?: string
  metadata?: { name?: string; namespace?: string; labels?: Record<string, string> }
  spec?: Record<string, unknown>
  data?: Record<string, string>
  type?: string
  rules?: Array<{ resources?: string[]; verbs?: string[] }>
  subjects?: Array<{ kind?: string; name?: string }>
  roleRef?: { kind?: string; name?: string }
}

export function applyPod(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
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

export function applyDeployment(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const spec = manifest.spec as {
    replicas?: number
    template?: {
      spec?: {
        containers?: Array<{
          image?: string
          livenessProbe?: { httpGet?: { path?: string }; initialDelaySeconds?: number }
          readinessProbe?: { httpGet?: { path?: string }; initialDelaySeconds?: number }
        }>
      }
    }
  } | undefined
  const container = spec?.template?.spec?.containers?.[0]
  const image = container?.image
  if (!image) {
    return { state, output: `error: deployment manifest for "${name}" is missing spec.template.spec.containers[0].image`, error: true }
  }
  const replicas = spec?.replicas ?? 1
  const existing = state.namespaces[ns].deployments[name]
  const labels = manifest.metadata?.labels ?? { app: name }

  const probes = (container?.livenessProbe || container?.readinessProbe)
    ? {
        ...(container.livenessProbe ? { liveness: { path: container.livenessProbe.httpGet?.path, initialDelaySeconds: container.livenessProbe.initialDelaySeconds } } : {}),
        ...(container.readinessProbe ? { readiness: { path: container.readinessProbe.httpGet?.path, initialDelaySeconds: container.readinessProbe.initialDelaySeconds } } : {}),
      }
    : undefined

  const deployment: Deployment = {
    name, namespace: ns, image, replicas, selector: labels, labels, strategy: 'RollingUpdate',
    createdAt: existing?.createdAt ?? state.time,
    ...(probes ? { probes } : {}),
  }
  const rs: ReplicaSet = {
    name, namespace: ns, replicas, selector: labels, template: { image, labels }, ownerDeployment: name,
    createdAt: existing?.createdAt ?? state.time,
  }

  let newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    deployments: { ...nsState.deployments, [name]: deployment },
    replicasets: { ...nsState.replicasets, [name]: rs },
  }))
  newState = reconcilePods(newState, ns, name, replicas, image, labels)

  return { state: newState, output: `deployment.apps/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyService(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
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
    createdAt: existing?.createdAt ?? state.time,
  }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    services: { ...nsState.services, [name]: svc },
  }))

  return { state: newState, output: `service/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyConfigMap(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const existing = state.namespaces[ns].configmaps[name]
  const cm: ConfigMap = { name, namespace: ns, data: manifest.data ?? {}, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    configmaps: { ...nsState.configmaps, [name]: cm },
  }))

  return { state: newState, output: `configmap/${name} ${existing ? 'configured' : 'created'}` }
}

export function applySecret(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
  const existing = state.namespaces[ns].secrets[name]
  const secret: Secret = { name, namespace: ns, type: manifest.type ?? 'Opaque', data: manifest.data ?? {}, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    secrets: { ...nsState.secrets, [name]: secret },
  }))

  return { state: newState, output: `secret/${name} ${existing ? 'configured' : 'created'}` }
}

export function applyIngress(state: ClusterState, ns: string, manifest: K8sManifest, name: string): CommandResult {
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
  const ingress: Ingress = { name, namespace: ns, rules, createdAt: existing?.createdAt ?? state.time }

  const newState = updateNamespace(state, ns, (nsState) => ({
    ...nsState,
    ingresses: { ...nsState.ingresses, [name]: ingress },
  }))

  return { state: newState, output: `ingress.networking.k8s.io/${name} ${existing ? 'configured' : 'created'}` }
}

export function handleApply(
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
    case 'DaemonSet': return applyDaemonSet(state, ns, manifest, name)
    case 'StatefulSet': return applyStatefulSet(state, ns, manifest, name)
    case 'NetworkPolicy': return applyNetworkPolicy(state, ns, manifest, name)
    case 'Role': return applyRole(state, ns, manifest, name)
    case 'RoleBinding': return applyRoleBinding(state, ns, manifest, name)
    default: return { state, output: `error: unsupported kind "${kind}"`, error: true }
  }
}
