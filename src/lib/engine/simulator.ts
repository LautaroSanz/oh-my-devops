import type { CloudState, InstanceState, IamGrant, ParsedCommand, CommandResult } from './cloud'

const DEFAULT_INSTANCE_SIZE = 'small'

export function createCloudState(): CloudState {
  return { instances: {}, buckets: {}, iamGrants: [], autoscale: null }
}

function handleInstanceCreate(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.zone) {
    return { state, output: '"cloud instance create" requires a name and a zone.', error: true }
  }

  if (state.instances[cmd.name]) {
    return { state, output: `Error: instance "${cmd.name}" already exists.`, error: true }
  }

  const instance: InstanceState = {
    name: cmd.name,
    zone: cmd.zone,
    size: DEFAULT_INSTANCE_SIZE,
    status: 'running',
  }

  return {
    state: { ...state, instances: { ...state.instances, [cmd.name]: instance } },
    output: `Instance "${cmd.name}" created in ${cmd.zone} (${DEFAULT_INSTANCE_SIZE}, running).`,
  }
}

function handleInstanceStop(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"cloud instance stop" requires a name.', error: true }
  }

  const existing = state.instances[cmd.name]
  if (!existing) {
    return { state, output: `Error: instance "${cmd.name}" not found.`, error: true }
  }
  if (existing.status === 'stopped') {
    return { state, output: `Error: instance "${cmd.name}" is already stopped.`, error: true }
  }

  const instance: InstanceState = { ...existing, status: 'stopped' }

  return {
    state: { ...state, instances: { ...state.instances, [cmd.name]: instance } },
    output: `Instance "${cmd.name}" stopped.`,
  }
}

function handleInstanceList(state: CloudState): CommandResult {
  const instances = Object.values(state.instances)
  if (instances.length === 0) return { state, output: 'No instances created.' }

  const lines = instances.map(
    (i) => `${i.name.padEnd(20)}${i.zone.padEnd(14)}${i.size.padEnd(8)}${i.status}`,
  )
  return { state, output: lines.join('\n') }
}

function handleStorageCreate(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.region) {
    return { state, output: '"cloud storage create" requires a name and a region.', error: true }
  }

  if (state.buckets[cmd.name]) {
    return { state, output: `Error: bucket "${cmd.name}" already exists.`, error: true }
  }

  return {
    state: { ...state, buckets: { ...state.buckets, [cmd.name]: { name: cmd.name, region: cmd.region } } },
    output: `Bucket "${cmd.name}" created in ${cmd.region}.`,
  }
}

function handleIamGrant(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.principal || !cmd.role) {
    return { state, output: '"cloud iam grant" requires a principal and a role.', error: true }
  }

  const alreadyGranted = state.iamGrants.some((g) => g.principal === cmd.principal && g.role === cmd.role)
  if (alreadyGranted) {
    return { state, output: `Error: "${cmd.principal}" already has role "${cmd.role}".`, error: true }
  }

  const grant: IamGrant = { principal: cmd.principal, role: cmd.role }

  return {
    state: { ...state, iamGrants: [...state.iamGrants, grant] },
    output: `Granted "${cmd.role}" to "${cmd.principal}".`,
  }
}

function handleAutoscaleSet(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (cmd.min === undefined || cmd.max === undefined) {
    return { state, output: '"cloud autoscale set" requires a min and a max.', error: true }
  }
  if (cmd.min < 0 || cmd.max < 0) {
    return { state, output: 'Error: min and max must not be negative.', error: true }
  }
  if (cmd.min > cmd.max) {
    return { state, output: `Error: min (${cmd.min}) cannot be greater than max (${cmd.max}).`, error: true }
  }

  return {
    state: { ...state, autoscale: { min: cmd.min, max: cmd.max } },
    output: `Autoscale set to min=${cmd.min}, max=${cmd.max}.`,
  }
}

export function applyCommand(state: CloudState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'instance-create': return handleInstanceCreate(state, cmd)
    case 'instance-stop': return handleInstanceStop(state, cmd)
    case 'instance-list': return handleInstanceList(state)
    case 'storage-create': return handleStorageCreate(state, cmd)
    case 'iam-grant': return handleIamGrant(state, cmd)
    case 'autoscale-set': return handleAutoscaleSet(state, cmd)
  }
}
