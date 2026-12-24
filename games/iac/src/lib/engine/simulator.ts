import type { IacState, ResourceState, ParsedCommand, CommandResult, VariableState } from './resources'

export function createIacState(): IacState {
  return { resources: {} }
}

function attributesMatch(a: Record<string, string>, b: Record<string, string>): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function resourceKey(r: ResourceState): string {
  return `${r.type}.${r.name}`
}

const VAR_TOKEN = /^\$\{var\.([a-zA-Z0-9_-]+)\}$/

function resolveAttributes(
  attrs: Record<string, string>,
  variables: Record<string, VariableState> | undefined,
): { resolved: Record<string, string>; missing?: string } {
  const resolved: Record<string, string> = {}
  for (const [k, v] of Object.entries(attrs)) {
    const match = VAR_TOKEN.exec(v)
    if (!match) {
      resolved[k] = v
      continue
    }
    const variable = variables?.[match[1]]
    if (!variable) return { resolved, missing: match[1] }
    resolved[k] = variable.value
  }
  return { resolved }
}

function handlePlan(state: IacState): CommandResult {
  const lines: string[] = []
  let toAdd = 0
  let toChange = 0
  for (const r of Object.values(state.resources)) {
    if (r.status === 'planned') {
      lines.push(`+ ${resourceKey(r)} will be created`)
      toAdd++
    } else if (r.status === 'drifted') {
      lines.push(`~ ${resourceKey(r)} will be updated`)
      toChange++
    }
  }
  if (lines.length === 0) return { state, output: 'No changes. Infrastructure is up-to-date.' }

  const summary = `Plan: ${toAdd} to add, ${toChange} to change, 0 to destroy.`
  return { state, output: `${lines.join('\n')}\n\n${summary}` }
}

function handleApply(state: IacState): CommandResult {
  if (state.lock) {
    return { state, output: `Error: state is locked (held by ${state.lock.holder}). Run "iac state unlock" first.`, error: true }
  }

  const toApply = Object.values(state.resources).filter((r) => r.status === 'planned' || r.status === 'drifted')
  if (toApply.length === 0) return { state, output: 'Nothing to apply.', error: true }

  const blocked = toApply.filter((r) =>
    (r.dependsOn ?? []).some((depKey) => {
      const dep = state.resources[depKey]
      return !dep || dep.status === 'unmanaged'
    }),
  )
  if (blocked.length > 0) {
    const names = blocked.map(resourceKey).join(', ')
    return { state, output: `Error: cannot apply ${names}: unmet dependencies. Resolve them first (e.g. import them).`, error: true }
  }

  const resolvedAttrs: Record<string, Record<string, string>> = {}
  for (const r of toApply) {
    const { resolved, missing } = resolveAttributes(r.desiredAttributes, state.variables)
    if (missing) {
      return { state, output: `Error: variable "${missing}" is not set. Use "iac var set ${missing} <value>" first.`, error: true }
    }
    resolvedAttrs[resourceKey(r)] = resolved
  }

  const resources = { ...state.resources }
  for (const r of toApply) {
    resources[resourceKey(r)] = { ...r, attributes: resolvedAttrs[resourceKey(r)], status: 'applied' }
  }

  const added = toApply.filter((r) => r.status === 'planned').length
  const changed = toApply.filter((r) => r.status === 'drifted').length
  return {
    state: { ...state, resources },
    output: `Apply complete! Resources: ${added} added, ${changed} changed, 0 destroyed.`,
  }
}

function handleDestroy(state: IacState, cmd: ParsedCommand): CommandResult {
  if (state.lock) {
    return { state, output: `Error: state is locked (held by ${state.lock.holder}). Run "iac state unlock" first.`, error: true }
  }
  if (!cmd.name) return { state, output: '"iac destroy" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }
  if (resource.status === 'unmanaged') {
    return { state, output: `Error: ${cmd.name} is not managed. Use import first.`, error: true }
  }

  const dependents = Object.values(state.resources).filter((r) => (r.dependsOn ?? []).includes(cmd.name as string))
  if (dependents.length > 0) {
    const names = dependents.map(resourceKey).join(', ')
    return { state, output: `Error: cannot destroy ${cmd.name}: still depended on by ${names}. Destroy those first.`, error: true }
  }

  const { [cmd.name]: _removed, ...rest } = state.resources
  return {
    state: { ...state, resources: rest },
    output: `${cmd.name}: Destruction complete after 0s\n\nDestroy complete! Resources: 1 destroyed.`,
  }
}

function handleState(state: IacState, cmd: ParsedCommand): CommandResult {
  const moduleFilter = typeof cmd.flags['module'] === 'string' ? cmd.flags['module'] : undefined
  const entries = Object.values(state.resources).filter((r) => !moduleFilter || r.module === moduleFilter)

  if (entries.length === 0) {
    return { state, output: moduleFilter ? `No resources in module "${moduleFilter}".` : 'No resources.' }
  }
  return { state, output: entries.map((r) => `${resourceKey(r).padEnd(20)}${r.status}`).join('\n') }
}

function handleShow(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac show" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }

  const attrLines = Object.entries(resource.attributes).map(([k, v]) => `  ${k} = ${v}`).join('\n')
  return { state, output: `${cmd.name} (${resource.status})\n${attrLines}` }
}

function handleImport(state: IacState, cmd: ParsedCommand): CommandResult {
  if (state.lock) {
    return { state, output: `Error: state is locked (held by ${state.lock.holder}). Run "iac state unlock" first.`, error: true }
  }
  if (!cmd.name) return { state, output: '"iac import" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }
  if (resource.status !== 'unmanaged') {
    return { state, output: `Error: ${cmd.name} is already managed.`, error: true }
  }

  const { resolved, missing } = resolveAttributes(resource.desiredAttributes, state.variables)
  if (missing) {
    return { state, output: `Error: variable "${missing}" is not set. Use "iac var set ${missing} <value>" first.`, error: true }
  }

  const newStatus = attributesMatch(resource.attributes, resolved) ? 'applied' : 'drifted'
  return {
    state: { ...state, resources: { ...state.resources, [cmd.name]: { ...resource, status: newStatus } } },
    output: `Imported ${cmd.name} (${newStatus}).`,
  }
}

function handleVarSet(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac var set" requires a variable name.', error: true }
  if (cmd.value === undefined) return { state, output: '"iac var set" requires a value.', error: true }

  const existing = state.variables?.[cmd.name]
  if (!existing) {
    return { state, output: `Error: unknown variable "${cmd.name}". It must be declared in the configuration.`, error: true }
  }
  if (existing.allowedValues && !existing.allowedValues.includes(cmd.value)) {
    return {
      state,
      output: `Error: invalid value for variable "${cmd.name}". Allowed values: ${existing.allowedValues.join(', ')}.`,
      error: true,
    }
  }

  const variables = { ...state.variables, [cmd.name]: { ...existing, value: cmd.value } }
  return { state: { ...state, variables }, output: `Set variable "${cmd.name}" = "${cmd.value}".` }
}

function handleVarList(state: IacState): CommandResult {
  const entries = Object.entries(state.variables ?? {})
  if (entries.length === 0) return { state, output: 'No variables declared.' }
  return { state, output: entries.map(([k, v]) => `${k} = ${v.value}`).join('\n') }
}

function handleWorkspaceNew(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac workspace new" requires a name.', error: true }

  const current = state.currentWorkspace ?? 'default'
  if (cmd.name === current) return { state, output: `Error: already in workspace "${cmd.name}".`, error: true }
  if (state.workspaces?.[cmd.name]) return { state, output: `Error: workspace "${cmd.name}" already exists.`, error: true }

  const workspaces = { ...state.workspaces, [current]: state.resources }
  const workspaceLocks = { ...state.workspaceLocks, [current]: state.lock ?? null }
  return {
    state: { ...state, resources: {}, workspaces, workspaceLocks, currentWorkspace: cmd.name, lock: null },
    output: `Created and switched to workspace "${cmd.name}".`,
  }
}

function handleWorkspaceSelect(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) return { state, output: '"iac workspace select" requires a name.', error: true }

  const current = state.currentWorkspace ?? 'default'
  if (cmd.name === current) return { state, output: `Error: already in workspace "${cmd.name}".`, error: true }

  const target = state.workspaces?.[cmd.name]
  if (!target) {
    return {
      state,
      output: `Error: workspace "${cmd.name}" does not exist. Use "iac workspace new ${cmd.name}" to create it.`,
      error: true,
    }
  }

  const archived = { ...state.workspaces, [current]: state.resources }
  const { [cmd.name]: _activated, ...workspaces } = archived

  const archivedLocks = { ...state.workspaceLocks, [current]: state.lock ?? null }
  const restoredLock = archivedLocks[cmd.name] ?? null
  const { [cmd.name]: _activatedLock, ...workspaceLocks } = archivedLocks

  return {
    state: { ...state, resources: target, workspaces, workspaceLocks, currentWorkspace: cmd.name, lock: restoredLock },
    output: `Switched to workspace "${cmd.name}".`,
  }
}

function handleWorkspaceList(state: IacState): CommandResult {
  const current = state.currentWorkspace ?? 'default'
  const names = new Set([current, ...Object.keys(state.workspaces ?? {})])
  const lines = [...names].sort().map((n) => (n === current ? `* ${n}` : `  ${n}`))
  return { state, output: lines.join('\n') }
}

function handleStateLock(state: IacState): CommandResult {
  if (state.lock) return { state, output: `Error: state is already locked (held by ${state.lock.holder}).`, error: true }
  return { state: { ...state, lock: { holder: 'you' } }, output: 'State locked.' }
}

function handleStateUnlock(state: IacState, cmd: ParsedCommand): CommandResult {
  if (!state.lock) return { state, output: 'Error: state is not locked.', error: true }

  const force = cmd.flags['force'] === true
  if (state.lock.holder !== 'you' && !force) {
    return {
      state,
      output: `Error: state is locked by "${state.lock.holder}". Use "iac state unlock --force" to override.`,
      error: true,
    }
  }
  return { state: { ...state, lock: null }, output: 'State unlocked.' }
}

export function applyCommand(state: IacState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'plan': return handlePlan(state)
    case 'apply': return handleApply(state)
    case 'destroy': return handleDestroy(state, cmd)
    case 'state': return handleState(state, cmd)
    case 'show': return handleShow(state, cmd)
    case 'import': return handleImport(state, cmd)
    case 'varSet': return handleVarSet(state, cmd)
    case 'varList': return handleVarList(state)
    case 'workspaceNew': return handleWorkspaceNew(state, cmd)
    case 'workspaceSelect': return handleWorkspaceSelect(state, cmd)
    case 'workspaceList': return handleWorkspaceList(state)
    case 'stateLock': return handleStateLock(state)
    case 'stateUnlock': return handleStateUnlock(state, cmd)
  }
}
