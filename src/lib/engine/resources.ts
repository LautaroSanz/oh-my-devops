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
}

export interface VolumeState {
  name: string
}

export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
  volumes: Record<string, VolumeState>
}

// A service pre-declared by a level's "compose file" — no real YAML parsing,
// this is baked directly into the level JSON, same idea as `manifests` in
// the sibling oh-my-kube project for `kubectl apply -f`.
export interface ComposeService {
  name: string
  image: string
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

export interface ParsedCommand {
  verb: DockerVerb
  name?: string
  image?: string
  flags: Record<string, string | boolean>
  args: string[]
}

export interface CommandResult {
  state: DockerState
  output: string
  error?: boolean
  clear?: boolean
}
