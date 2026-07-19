import type { BucketState, CloudState, InstanceState, IamGrant, ParsedCommand, CommandResult, StorageClass } from './cloud'
import { STORAGE_CLASSES } from './cloud'
import { SIZE_COST_PER_HOUR, estimateHourlyCost } from './cost'
import { ROLE_PERMISSIONS, evaluateIamAccess } from './iamPolicy'

const DEFAULT_INSTANCE_SIZE = 'small'
const VALID_STORAGE_CLASSES: ReadonlySet<string> = new Set(STORAGE_CLASSES)
const VALID_SIZES: ReadonlySet<string> = new Set(Object.keys(SIZE_COST_PER_HOUR))
const VALID_ROLES: ReadonlySet<string> = new Set(Object.keys(ROLE_PERMISSIONS))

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

  const header = `${'NAME'.padEnd(20)}${'ZONE'.padEnd(14)}${'SIZE'.padEnd(8)}STATUS`
  const rows = instances.map(
    (i) => `${i.name.padEnd(20)}${i.zone.padEnd(14)}${i.size.padEnd(8)}${i.status.toUpperCase()}`,
  )
  return { state, output: [header, ...rows].join('\n') }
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
  if (!VALID_ROLES.has(cmd.role)) {
    return { state, output: `Error: role must be one of ${[...VALID_ROLES].join(', ')}.`, error: true }
  }

  const alreadyGranted = state.iamGrants.some(
    (g) => g.principal === cmd.principal && g.role === cmd.role && (g.effect ?? 'allow') === 'allow',
  )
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

function handleStorageSetClass(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.storageClass) {
    return { state, output: '"cloud storage set-class" requires a name and a class.', error: true }
  }

  const existing = state.buckets[cmd.name]
  if (!existing) {
    return { state, output: `Error: bucket "${cmd.name}" not found.`, error: true }
  }
  if (!VALID_STORAGE_CLASSES.has(cmd.storageClass)) {
    return { state, output: `Error: class must be one of ${[...STORAGE_CLASSES].join(', ')}.`, error: true }
  }

  const bucket: BucketState = { ...existing, storageClass: cmd.storageClass as StorageClass }

  return {
    state: { ...state, buckets: { ...state.buckets, [cmd.name]: bucket } },
    output: `Bucket "${cmd.name}" storage class set to ${cmd.storageClass}.`,
  }
}

function handleStorageLifecycle(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || cmd.ticks === undefined || !cmd.storageClass) {
    return { state, output: '"cloud storage lifecycle" requires a name, a tick count and a target class.', error: true }
  }

  const existing = state.buckets[cmd.name]
  if (!existing) {
    return { state, output: `Error: bucket "${cmd.name}" not found.`, error: true }
  }
  if (cmd.ticks <= 0) {
    return { state, output: 'Error: tick count must be positive.', error: true }
  }
  if (!VALID_STORAGE_CLASSES.has(cmd.storageClass)) {
    return { state, output: `Error: class must be one of ${[...STORAGE_CLASSES].join(', ')}.`, error: true }
  }

  const bucket: BucketState = {
    ...existing,
    lifecycleRule: { targetClass: cmd.storageClass as StorageClass, ticksRemaining: cmd.ticks },
  }

  return {
    state: { ...state, buckets: { ...state.buckets, [cmd.name]: bucket } },
    output: `Bucket "${cmd.name}" will transition to ${cmd.storageClass} in ${cmd.ticks} tick(s).`,
  }
}

function handleClockTick(state: CloudState): CommandResult {
  const buckets: Record<string, BucketState> = {}

  for (const [name, bucket] of Object.entries(state.buckets)) {
    if (!bucket.lifecycleRule) {
      buckets[name] = bucket
      continue
    }

    const ticksRemaining = bucket.lifecycleRule.ticksRemaining - 1
    if (ticksRemaining <= 0) {
      buckets[name] = { ...bucket, storageClass: bucket.lifecycleRule.targetClass, lifecycleRule: undefined }
    } else {
      buckets[name] = { ...bucket, lifecycleRule: { ...bucket.lifecycleRule, ticksRemaining } }
    }
  }

  let autoscale = state.autoscale
  if (autoscale && state.load !== undefined) {
    const ratio = state.load / 100
    const currentInstances = Math.round(autoscale.min + (autoscale.max - autoscale.min) * ratio)
    autoscale = { ...autoscale, currentInstances }
  }

  return { state: { ...state, buckets, autoscale }, output: 'Tick advanced.' }
}

function handleIamDeny(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.principal || !cmd.role) {
    return { state, output: '"cloud iam deny" requires a principal and a role.', error: true }
  }
  if (!VALID_ROLES.has(cmd.role)) {
    return { state, output: `Error: role must be one of ${[...VALID_ROLES].join(', ')}.`, error: true }
  }

  const alreadyDenied = state.iamGrants.some(
    (g) => g.principal === cmd.principal && g.role === cmd.role && g.effect === 'deny',
  )
  if (alreadyDenied) {
    return { state, output: `Error: "${cmd.principal}" already has role "${cmd.role}" denied.`, error: true }
  }

  const grant: IamGrant = { principal: cmd.principal, role: cmd.role, effect: 'deny' }

  return {
    state: { ...state, iamGrants: [...state.iamGrants, grant] },
    output: `Denied "${cmd.role}" for "${cmd.principal}".`,
  }
}

function handleIamCheck(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.principal || !cmd.action) {
    return { state, output: '"cloud iam check" requires a principal and an action.', error: true }
  }

  const allowed = evaluateIamAccess(state, cmd.principal, cmd.action)
  return { state, output: `${cmd.principal} ${allowed ? 'CAN' : 'CANNOT'} perform "${cmd.action}".` }
}

function handleInstanceTag(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.key || !cmd.value) {
    return { state, output: '"cloud instance tag" requires a name, a key and a value.', error: true }
  }

  const existing = state.instances[cmd.name]
  if (!existing) {
    return { state, output: `Error: instance "${cmd.name}" not found.`, error: true }
  }

  const instance: InstanceState = { ...existing, tags: { ...existing.tags, [cmd.key]: cmd.value } }

  return {
    state: { ...state, instances: { ...state.instances, [cmd.name]: instance } },
    output: `Tagged instance "${cmd.name}" with ${cmd.key}=${cmd.value}.`,
  }
}

function handleStorageTag(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.key || !cmd.value) {
    return { state, output: '"cloud storage tag" requires a name, a key and a value.', error: true }
  }

  const existing = state.buckets[cmd.name]
  if (!existing) {
    return { state, output: `Error: bucket "${cmd.name}" not found.`, error: true }
  }

  const bucket: BucketState = { ...existing, tags: { ...existing.tags, [cmd.key]: cmd.value } }

  return {
    state: { ...state, buckets: { ...state.buckets, [cmd.name]: bucket } },
    output: `Tagged bucket "${cmd.name}" with ${cmd.key}=${cmd.value}.`,
  }
}

function handleLoadSet(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (cmd.load === undefined) {
    return { state, output: '"cloud load set" requires a value.', error: true }
  }
  if (cmd.load < 0 || cmd.load > 100) {
    return { state, output: 'Error: load must be between 0 and 100.', error: true }
  }

  return { state: { ...state, load: cmd.load }, output: `Synthetic load set to ${cmd.load}.` }
}

function handleInstanceResize(state: CloudState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name || !cmd.size) {
    return { state, output: '"cloud instance resize" requires a name and a size.', error: true }
  }

  const existing = state.instances[cmd.name]
  if (!existing) {
    return { state, output: `Error: instance "${cmd.name}" not found.`, error: true }
  }
  if (!VALID_SIZES.has(cmd.size)) {
    return { state, output: `Error: size must be one of ${[...VALID_SIZES].join(', ')}.`, error: true }
  }

  const instance: InstanceState = { ...existing, size: cmd.size }

  return {
    state: { ...state, instances: { ...state.instances, [cmd.name]: instance } },
    output: `Instance "${cmd.name}" resized to ${cmd.size}.`,
  }
}

function handleCostEstimate(state: CloudState): CommandResult {
  const cost = estimateHourlyCost(state)
  return { state, output: `Estimated cost: $${cost.toFixed(2)}/hour.` }
}

export function applyCommand(state: CloudState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'instance-create': return handleInstanceCreate(state, cmd)
    case 'instance-stop': return handleInstanceStop(state, cmd)
    case 'instance-list': return handleInstanceList(state)
    case 'storage-create': return handleStorageCreate(state, cmd)
    case 'iam-grant': return handleIamGrant(state, cmd)
    case 'autoscale-set': return handleAutoscaleSet(state, cmd)
    case 'storage-set-class': return handleStorageSetClass(state, cmd)
    case 'storage-lifecycle': return handleStorageLifecycle(state, cmd)
    case 'clock-tick': return handleClockTick(state)
    case 'instance-resize': return handleInstanceResize(state, cmd)
    case 'cost-estimate': return handleCostEstimate(state)
    case 'load-set': return handleLoadSet(state, cmd)
    case 'iam-deny': return handleIamDeny(state, cmd)
    case 'iam-check': return handleIamCheck(state, cmd)
    case 'instance-tag': return handleInstanceTag(state, cmd)
    case 'storage-tag': return handleStorageTag(state, cmd)
  }
}
