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
}

export interface ReplicaSet {
  name: string
  namespace: string
  replicas: number
  selector: Record<string, string>
  template: { image: string; labels: Record<string, string> }
  ownerDeployment: string
}

export interface Deployment {
  name: string
  namespace: string
  image: string
  replicas: number
  selector: Record<string, string>
  labels: Record<string, string>
  strategy: 'RollingUpdate' | 'Recreate'
}

export interface Service {
  name: string
  namespace: string
  type: ServiceType
  port: number
  targetPort: number
  selector: Record<string, string>
  labels: Record<string, string>
}

export interface ConfigMap {
  name: string
  namespace: string
  data: Record<string, string>
}

export interface Secret {
  name: string
  namespace: string
  type: string
  data: Record<string, string>
}

export interface IngressRule {
  host: string
  paths: { path: string; serviceName: string; servicePort: number }[]
}

export interface Ingress {
  name: string
  namespace: string
  rules: IngressRule[]
}

export interface NamespaceState {
  pods: Record<string, Pod>
  deployments: Record<string, Deployment>
  replicasets: Record<string, ReplicaSet>
  services: Record<string, Service>
  configmaps: Record<string, ConfigMap>
  secrets: Record<string, Secret>
  ingresses: Record<string, Ingress>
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
