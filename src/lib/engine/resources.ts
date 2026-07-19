export interface ImageState {
  name: string
  tag: string
  id: string
}

export interface ContainerState {
  name: string
  image: string
  status: 'running' | 'exited'
  logs: string[]
  networks: string[]
  env: Record<string, string>
  ports: { host: number; container: number }[]
  mounts: { volume: string; path: string }[]
  // The value of DockerState.time when this container was created. Undefined
  // at runtime only for containers pre-populated directly from level JSON
  // (loaded as `unknown` and never deep-validated per-field) — rendering
  // treats a missing value as 0, the honest "existed since session start".
  createdAt: number
  // The value of DockerState.time when this container was last stopped.
  // Absent until `docker stop` actually runs against it.
  finishedAt?: number
}

export interface VolumeState {
  name: string
}

export interface NetworkState {
  name: string
}

export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
  volumes: Record<string, VolumeState>
  networks: Record<string, NetworkState>
  // A deterministic tick counter (simulated seconds), never a wall clock —
  // advanced by a single, explicit increment point in applyCommand, gated
  // to mutating verbs only. See the Wave 2b-ii design doc.
  time: number
}

// A service pre-declared by a level's "compose file" — no real YAML parsing,
// this is baked directly into the level JSON, same idea as `manifests` in
// the sibling oh-my-kube project for `kubectl apply -f`.
export interface ComposeService {
  name: string
  image: string
  ports?: { host: number; container: number }[]
  env?: Record<string, string>
  dependsOn?: string[]
}

export type DockerVerb =
  | 'run'
  | 'ps'
  | 'stop'
  | 'rm'
  | 'logs'
  | 'images'
  | 'build'
  | 'volumeCreate'
  | 'composeUp'
  | 'composeDown'
  | 'networkCreate'
  | 'networkConnect'
  | 'exec'
  | 'rmi'
  | 'pull'
  | 'inspect'

export interface ParsedCommand {
  verb: DockerVerb
  name?: string
  image?: string
  flags: Record<string, string | boolean>
  repeatedFlags: Record<string, string[]>
  args: string[]
}

export interface CommandResult {
  state: DockerState
  output: string
  error?: boolean
  clear?: boolean
}
