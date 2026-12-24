import type { DockerState, ParsedCommand, CommandResult, ContainerState, ComposeService, DockerVerb } from './resources'

export function createDockerState(): DockerState {
  return { images: {}, containers: {}, volumes: {}, networks: {}, time: 0 }
}

// Verbs whose handler can construct a genuinely new state object (as opposed
// to `ps`/`images`/`logs`/`exec`/`inspect`, which only ever read and reformat
// what's already there). Gates the single simulated-time tick point below —
// see the Wave 2b-ii design doc for why `exec` is grouped with the read-only
// verbs despite performing an action inside a container.
const MUTATING_VERBS: ReadonlySet<DockerVerb> = new Set([
  'run',
  'stop',
  'rm',
  'build',
  'volumeCreate',
  'composeUp',
  'composeDown',
  'networkCreate',
  'networkConnect',
  'rmi',
  'pull',
])
const TICK_SECONDS = 30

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

// A real-Docker-shaped humanized duration ladder (matching the wording
// `docker ps`'s STATUS column actually uses), fed only by the deterministic
// `state.time` tick counter — never wall-clock time.
export function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`

  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60)
    return minutes === 1 ? 'About a minute' : `${minutes} minutes`
  }

  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600)
    return hours === 1 ? 'About an hour' : `${hours} hours`
  }

  const days = Math.floor(seconds / 86400)
  return `${days} day${days === 1 ? '' : 's'}`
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
    if (!volumeName || !path) {
      return { state, output: `docker: Error response from daemon: invalid volume specification: '${value}'`, error: true }
    }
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
    createdAt: state.time,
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

  const rows = containers.map((c) => {
    const status = c.status === 'running'
      ? `Up ${formatUptime(state.time - (c.createdAt ?? 0))}`
      : `Exited (0) ${formatUptime(state.time - (c.finishedAt ?? c.createdAt ?? 0))} ago`
    return `${c.name.slice(0, 12).padEnd(15)}${c.image.padEnd(16)}${status.padEnd(10)}${c.name}`
  })
  return { state, output: [header, ...rows].join('\n') }
}

function handleStop(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker stop" requires at least 1 argument.', error: true }

  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }

  return {
    state: {
      ...state,
      containers: { ...state.containers, [cmd.name]: { ...container, status: 'exited', finishedAt: state.time } },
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

function orderByDependencies(services: ComposeService[]): ComposeService[] {
  const byName = new Map(services.map((s) => [s.name, s]))
  const ordered: ComposeService[] = []
  const visited = new Set<string>()

  function visit(service: ComposeService): void {
    if (visited.has(service.name)) return
    visited.add(service.name)
    for (const depName of service.dependsOn ?? []) {
      const dep = byName.get(depName)
      if (dep) visit(dep)
    }
    ordered.push(service)
  }

  for (const service of services) visit(service)
  return ordered
}

function handleComposeUp(state: DockerState, composeServices: ComposeService[]): CommandResult {
  if (composeServices.length === 0) {
    return { state, output: 'no configuration file provided: not found', error: true }
  }

  let containers = { ...state.containers }
  const lines: string[] = []

  for (const service of orderByDependencies(composeServices)) {
    containers = {
      ...containers,
      [service.name]: { name: service.name, image: service.image, status: 'running', logs: [], networks: [], env: service.env ?? {}, ports: service.ports ?? [], mounts: [], createdAt: state.time },
    }
    lines.push(`Creating ${service.name} ... done`)
  }

  return { state: { ...state, containers }, output: lines.join('\n') }
}

function handleComposeDown(state: DockerState, composeServices: ComposeService[]): CommandResult {
  if (composeServices.length === 0) {
    return { state, output: 'no configuration file provided: not found', error: true }
  }

  let containers = { ...state.containers }
  const lines: string[] = []
  for (const service of composeServices) {
    if (containers[service.name]) {
      const { [service.name]: _removed, ...rest } = containers
      containers = rest
      lines.push(`Removing ${service.name} ... done`)
    }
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

function handleExec(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker exec" requires at least 1 argument.', error: true }
  const container = state.containers[cmd.name]
  if (!container) return { state, output: `Error: No such container: ${cmd.name}`, error: true }
  if (container.status !== 'running') {
    return { state, output: `Error response from daemon: Container ${cmd.name} is not running`, error: true }
  }
  return { state, output: cmd.args.join(' ') }
}

function handleRmi(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker rmi" requires at least 1 argument.', error: true }
  const key = imageKey(cmd.name)
  if (!state.images[key]) return { state, output: `Error: No such image: ${cmd.name}`, error: true }
  const referencing = Object.values(state.containers).some((c) => c.image === key)
  if (referencing) {
    return { state, output: `Error response from daemon: conflict: unable to remove repository reference "${cmd.name}" (must force) - container is using its referenced image`, error: true }
  }
  const { [key]: _removed, ...rest } = state.images
  return { state: { ...state, images: rest }, output: key }
}

function handlePull(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker pull" requires at least 1 argument.', error: true }
  const key = imageKey(cmd.name)
  const [name, tag] = key.split(':')
  const id = nextImageId()
  return {
    state: { ...state, images: { ...state.images, [key]: { name, tag, id } } },
    output: `${tag}: Pulling from library/${name}\nStatus: Downloaded newer image for ${key}`,
  }
}

function handleInspect(state: DockerState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"docker inspect" requires at least 1 argument.', error: true }
  const container = state.containers[cmd.name]
  if (container) {
    return {
      state,
      output: [
        `Name:      ${container.name}`,
        `Image:     ${container.image}`,
        `Status:    ${container.status}`,
        `Networks:  ${container.networks.join(', ') || '<none>'}`,
      ].join('\n'),
    }
  }
  const key = imageKey(cmd.name)
  const image = state.images[key]
  if (image) {
    return { state, output: [`Repository: ${image.name}`, `Tag:        ${image.tag}`, `Id:         ${image.id}`].join('\n') }
  }
  const volume = state.volumes[cmd.name]
  if (volume) {
    return { state, output: `Name:        ${volume.name}` }
  }
  const network = state.networks[cmd.name]
  if (network) {
    const connected = Object.values(state.containers).filter((c) => c.networks.includes(network.name))
    const containerList = connected.length > 0 ? connected.map((c) => c.name).join(', ') : '<none>'
    return {
      state,
      output: [`Name:        ${network.name}`, `Containers:  ${containerList}`].join('\n'),
    }
  }
  return { state, output: `Error: No such object: ${cmd.name}`, error: true }
}

export function applyCommand(
  state: DockerState,
  cmd: ParsedCommand,
  composeServices: ComposeService[] = [],
): CommandResult {
  // Single, explicit, synchronous tick point: a deterministic counter, not a
  // wall clock — advances only for verbs whose handler can actually change
  // the world, before any verb-specific dispatch runs. See Wave 2b-ii.
  const tickedState = MUTATING_VERBS.has(cmd.verb) ? { ...state, time: state.time + TICK_SECONDS } : state

  switch (cmd.verb) {
    case 'run': return handleRun(tickedState, cmd)
    case 'ps': return handlePs(tickedState, cmd)
    case 'stop': return handleStop(tickedState, cmd)
    case 'rm': return handleRm(tickedState, cmd)
    case 'logs': return handleLogs(tickedState, cmd)
    case 'images': return handleImages(tickedState)
    case 'build': return handleBuild(tickedState, cmd)
    case 'volumeCreate': return handleVolumeCreate(tickedState, cmd)
    case 'composeUp': return handleComposeUp(tickedState, composeServices)
    case 'networkCreate': return handleNetworkCreate(tickedState, cmd)
    case 'networkConnect': return handleNetworkConnect(tickedState, cmd)
    case 'exec': return handleExec(tickedState, cmd)
    case 'rmi': return handleRmi(tickedState, cmd)
    case 'pull': return handlePull(tickedState, cmd)
    case 'inspect': return handleInspect(tickedState, cmd)
    case 'composeDown': return handleComposeDown(tickedState, composeServices)
  }
}
