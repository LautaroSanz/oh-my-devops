export type PodStatus =
  | 'Pending'
  | 'ContainerCreating'
  | 'Running'
  | 'Terminating'
  | 'Succeeded'
  | 'Failed'
  | 'CrashLoopBackOff'
  | 'ImagePullBackOff'
  | 'OOMKilled'
  | 'Error'

export type ServiceType = 'ClusterIP' | 'NodePort' | 'LoadBalancer'

export interface ResourceRequirements {
  requests?: { cpu?: string; memory?: string }
  limits?: { cpu?: string; memory?: string }
}

export interface ProbeSpec {
  path?: string
  initialDelaySeconds?: number
}

export interface Pod {
  name: string
  namespace: string
  image: string
  status: PodStatus
  labels: Record<string, string>
  restarts: number
  ready: boolean
  createdAt: number
  logs?: string[]
  resources?: ResourceRequirements
  probes?: { liveness?: ProbeSpec; readiness?: ProbeSpec }
}

export interface ReplicaSet {
  name: string
  namespace: string
  replicas: number
  selector: Record<string, string>
  template: { image: string; labels: Record<string, string> }
  ownerDeployment: string
  createdAt: number
}

export interface Deployment {
  name: string
  namespace: string
  image: string
  replicas: number
  selector: Record<string, string>
  labels: Record<string, string>
  strategy: 'RollingUpdate' | 'Recreate'
  resources?: ResourceRequirements
  probes?: { liveness?: ProbeSpec; readiness?: ProbeSpec }
  createdAt: number
}

export interface Service {
  name: string
  namespace: string
  type: ServiceType
  port: number
  targetPort: number
  selector: Record<string, string>
  labels: Record<string, string>
  createdAt: number
}

export interface ConfigMap {
  name: string
  namespace: string
  data: Record<string, string>
  createdAt: number
}

export interface Secret {
  name: string
  namespace: string
  type: string
  data: Record<string, string>
  createdAt: number
}

export interface IngressRule {
  host: string
  paths: { path: string; serviceName: string; servicePort: number }[]
}

export interface Ingress {
  name: string
  namespace: string
  rules: IngressRule[]
  createdAt: number
}

export interface Job {
  name: string
  namespace: string
  image: string
  command?: string[]
  status: 'Running' | 'Complete' | 'Failed'
  completions: number
  labels: Record<string, string>
  createdAt: number
}

export interface CronJob {
  name: string
  namespace: string
  image: string
  schedule: string
  command?: string[]
  labels: Record<string, string>
  createdAt: number
}

export interface DaemonSet {
  name: string
  namespace: string
  image: string
  selector: Record<string, string>
  labels: Record<string, string>
  createdAt: number
}

export interface StatefulSet {
  name: string
  namespace: string
  image: string
  replicas: number
  selector: Record<string, string>
  labels: Record<string, string>
  serviceName: string
  createdAt: number
}

export interface HorizontalPodAutoscaler {
  name: string
  namespace: string
  targetName: string
  minReplicas: number
  maxReplicas: number
  targetCPUPercent: number
  createdAt: number
}

export interface Role {
  name: string
  namespace: string
  rules: { resources: string[]; verbs: string[] }[]
  createdAt: number
}

export interface RoleBinding {
  name: string
  namespace: string
  roleName: string
  subject: string
  createdAt: number
}

export interface NetworkPolicy {
  name: string
  namespace: string
  podSelector: Record<string, string>
  policyTypes: ('Ingress' | 'Egress')[]
  allowFrom?: Record<string, string>[]
  createdAt: number
}

export interface NamespaceState {
  pods: Record<string, Pod>
  deployments: Record<string, Deployment>
  replicasets: Record<string, ReplicaSet>
  services: Record<string, Service>
  configmaps: Record<string, ConfigMap>
  secrets: Record<string, Secret>
  ingresses: Record<string, Ingress>
  jobs: Record<string, Job>
  cronjobs: Record<string, CronJob>
  daemonsets: Record<string, DaemonSet>
  statefulsets: Record<string, StatefulSet>
  hpas: Record<string, HorizontalPodAutoscaler>
  roles: Record<string, Role>
  rolebindings: Record<string, RoleBinding>
  networkpolicies: Record<string, NetworkPolicy>
}

export interface ClusterState {
  namespaces: Record<string, NamespaceState>
  currentNamespace: string
  time: number
}

export interface ParsedCommand {
  verb: string
  resource: string
  name?: string
  flags: Record<string, string>
  args: string[]
}

export interface CommandResult {
  state: ClusterState
  output: string
  error?: boolean
  clear?: boolean
}
