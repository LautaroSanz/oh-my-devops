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

export interface DockerState {
  images: Record<string, ImageState>
  containers: Record<string, ContainerState>
}

export type DockerVerb = 'run' | 'ps' | 'stop' | 'rm' | 'logs' | 'images'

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
