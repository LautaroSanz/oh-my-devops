import type { DockerState, ParsedCommand, CommandResult, ContainerState, ComposeService } from './resources'

export function createDockerState(): DockerState {
  return { images: {}, containers: {}, volumes: {}, networks: {} }
}

let containerCounter = 0
let imageIdCounter = 0

function nextContainerName(): string {
  containerCounter++
  return `container-${containerCounter.toString(36).padStart(5, '0').slice(-5)}`
}

function nextImageId(): string {
  imageIdCounter++
  return imageIdCounter.toString(16).padStart(12, '0')
}

function imageKey(image: string): string {
  return image.includes(':') ? image : `${image}:latest`
}

function parseEnvFlags(values: string[]): Record<string, string> {
  const env: Record<string, string> = {}
  for (const value of values) {
    const eqIdx = value.indexOf('=')
    if (eqIdx === -1) continue
    env[value.slice(0, eqIdx)] = value.slice(eqIdx + 1)
  }
  return env
}

function parsePortFlags(values: string[]): { host: number; container: number }[] {
  const ports: { host: number; container: number }[] = []
  for (const value of values) {
    const [hostStr, containerStr] = value.split(':')
    const host = parseInt(hostStr, 10)
    const container = parseInt(containerStr, 10)
    if (!isNaN(host) && !isNaN(container)) ports.push({ host, container })
  }
  return ports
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

  const mountValues = cmd.repeatedFlags['volume'] ?? []
  const mounts: { volume: string; path: string }[] = []
  for (const value of mountValues) {
    const [volumeName, path] = value.split(':')
    if (!state.volumes[volumeName]) {
      return { state, output: `docker: Error response from daemon: volume ${volumeName} not found`, error: true }
    }
    mounts.push({ volume: volumeName, path })
  }

  const container: ContainerState = {
    name,
    image: key,
    status: 'running',
    logs: [],
    networks: [],
    env: parseEnvFlags(cmd.repeatedFlags['env'] ?? []),
    ports: parsePortFlags(cmd.repeatedFlags['publish'] ?? []),
    mounts,
  }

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

function handleBuild(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.image) {
    return { state, output: '"docker build" requires a tag: use -t <name>:<tag>', error: true }
  }

  const key = imageKey(cmd.image)
  const [name, tag] = key.split(':')
  const id = nextImageId()

  return {
    state: { ...state, images: { ...state.images, [key]: { name, tag, id } } },
    output: `Successfully built ${id}\nSuccessfully tagged ${key}`,
  }
}

function handleVolumeCreate(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"docker volume create" requires at least 1 argument.', error: true }
  }

  return {
    state: { ...state, volumes: { ...state.volumes, [cmd.name]: { name: cmd.name } } },
    output: cmd.name,
  }
}

function handleComposeUp(state: DockerState, composeServices: ComposeService[]): CommandResult {
  if (composeServices.length === 0) {
    return { state, output: 'no configuration file provided: not found', error: true }
  }

  let containers = { ...state.containers }
  const lines: string[] = []

  for (const service of composeServices) {
    containers = {
      ...containers,
      [service.name]: { name: service.name, image: service.image, status: 'running', logs: [], networks: [], env: service.env ?? {}, ports: service.ports ?? [], mounts: [] },
    }
    lines.push(`Creating ${service.name} ... done`)
  }

  return { state: { ...state, containers }, output: lines.join('\n') }
}

function handleNetworkCreate(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"docker network create" requires at least 1 argument.', error: true }
  }
  if (state.networks[cmd.name]) {
    return { state, output: `Error response from daemon: network with name ${cmd.name} already exists`, error: true }
  }
  return {
    state: { ...state, networks: { ...state.networks, [cmd.name]: { name: cmd.name } } },
    output: cmd.name,
  }
}

function handleNetworkConnect(state: DockerState, cmd: ParsedCommand): CommandResult {
  const [networkName, containerName] = cmd.args
  if (!networkName || !containerName) {
    return { state, output: '"docker network connect" requires 2 arguments.', error: true }
  }
  if (!state.networks[networkName]) {
    return { state, output: `Error: No such network: ${networkName}`, error: true }
  }
  const container = state.containers[containerName]
  if (!container) {
    return { state, output: `Error: No such container: ${containerName}`, error: true }
  }
  if (container.networks.includes(networkName)) {
    return { state, output: '' }
  }
  return {
    state: {
      ...state,
      containers: {
        ...state.containers,
        [containerName]: { ...container, networks: [...container.networks, networkName] },
      },
    },
    output: '',
  }
}

export function applyCommand(
  state: DockerState,
  cmd: ParsedCommand,
  composeServices: ComposeService[] = [],
): CommandResult {
  switch (cmd.verb) {
    case 'run': return handleRun(state, cmd)
    case 'ps': return handlePs(state, cmd)
    case 'stop': return handleStop(state, cmd)
    case 'rm': return handleRm(state, cmd)
    case 'logs': return handleLogs(state, cmd)
    case 'images': return handleImages(state)
    case 'build': return handleBuild(state, cmd)
    case 'volumeCreate': return handleVolumeCreate(state, cmd)
    case 'composeUp': return handleComposeUp(state, composeServices)
    case 'networkCreate': return handleNetworkCreate(state, cmd)
    case 'networkConnect': return handleNetworkConnect(state, cmd)
    // Stubs — parser.ts can now produce these verbs (or will by a later task),
    // but their real handlers aren't implemented yet. Satisfies the exhaustive
    // switch until each task wires up its own handler.
    case 'composeDown': return { state, output: 'not yet implemented', error: true }
    case 'exec': return { state, output: 'not yet implemented', error: true }
    case 'rmi': return { state, output: 'not yet implemented', error: true }
    case 'pull': return { state, output: 'not yet implemented', error: true }
    case 'inspect': return { state, output: 'not yet implemented', error: true }
  }
}
