import type { DockerState, ParsedCommand, CommandResult, ContainerState } from './resources'

export function createDockerState(): DockerState {
  return { images: {}, containers: {} }
}

let suffixCounter = 0

function nextContainerName(): string {
  suffixCounter++
  return `container-${suffixCounter.toString(36).padStart(5, '0').slice(-5)}`
}

function imageKey(image: string): string {
  return image.includes(':') ? image : `${image}:latest`
}

function handleRun(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.image) {
    return { state, output: '"docker run" requires at least 1 argument.', error: true }
  }

  const key = imageKey(cmd.image)
  if (!state.images[key]) {
    return { state, output: `Unable to find image '${cmd.image}' locally`, error: true }
  }

  const name = cmd.name ?? nextContainerName()
  if (state.containers[name]) {
    return {
      state,
      output: `docker: Error response from daemon: Conflict. The container name "/${name}" is already in use.`,
      error: true,
    }
  }

  const container: ContainerState = { name, image: key, status: 'running', logs: [] }

  return {
    state: { ...state, containers: { ...state.containers, [name]: container } },
    output: name,
  }
}

function handlePs(state: DockerState, cmd: ParsedCommand): CommandResult {
  const showAll = cmd.flags['a'] === true
  const containers = Object.values(state.containers).filter((c) => showAll || c.status === 'running')

  const header = 'CONTAINER ID   IMAGE           STATUS    NAMES'
  if (containers.length === 0) return { state, output: header }

  const rows = containers.map(
    (c) => `${c.name.slice(0, 12).padEnd(15)}${c.image.padEnd(16)}${(c.status === 'running' ? 'Up' : 'Exited').padEnd(10)}${c.name}`,
  )
  return { state, output: [header, ...rows].join('\n') }
}

function handleStop(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker stop" requires at least 1 argument.', error: true }

  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }

  return {
    state: {
      ...state,
      containers: { ...state.containers, [cmd.name]: { ...container, status: 'exited' } },
    },
    output: cmd.name,
  }
}

function handleRm(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker rm" requires at least 1 argument.', error: true }

  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }

  if (container.status === 'running') {
    return {
      state,
      output: `Error response from daemon: You cannot remove a running container ${cmd.name}. Stop the container before attempting removal or force remove`,
      error: true,
    }
  }

  const { [cmd.name]: _removed, ...rest } = state.containers
  return { state: { ...state, containers: rest }, output: cmd.name }
}

function handleLogs(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker logs" requires at least 1 argument.', error: true }

  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }

  return { state, output: container.logs.join('\n') }
}

function handleImages(state: DockerState): CommandResult {
  const images = Object.values(state.images)
  const header = 'REPOSITORY   TAG      IMAGE ID'
  if (images.length === 0) return { state, output: header }

  const rows = images.map((img) => `${img.name.padEnd(13)}${img.tag.padEnd(9)}${img.id.slice(0, 12)}`)
  return { state, output: [header, ...rows].join('\n') }
}

export function applyCommand(state: DockerState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'run': return handleRun(state, cmd)
    case 'ps': return handlePs(state, cmd)
    case 'stop': return handleStop(state, cmd)
    case 'rm': return handleRm(state, cmd)
    case 'logs': return handleLogs(state, cmd)
    case 'images': return handleImages(state)
  }
}
