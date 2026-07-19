import type { IacState, ResourceState, ParsedCommand, CommandResult } from './resources'

export function createIacState(): IacState {
  return { resources: {} }
}

function attributesMatch(a: Record<string, string>, b: Record<string, string>): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function resourceKey(r: ResourceState): string {
  return `${r.type}.${r.name}`
}

function handlePlan(state: IacState): CommandResult {
  const lines: string[] = []
  for (const r of Object.values(state.resources)) {
    if (r.status === 'planned') lines.push(`+ ${resourceKey(r)} will be created`)
    else if (r.status === 'drifted') lines.push(`~ ${resourceKey(r)} will be updated`)
  }
  if (lines.length === 0) return { state, output: 'No changes. Infrastructure is up-to-date.' }
  return { state, output: lines.join('\n') }
}

function handleApply(state: IacState): CommandResult {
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

  const resources = { ...state.resources }
  for (const r of toApply) {
    resources[resourceKey(r)] = { ...r, attributes: { ...r.desiredAttributes }, status: 'applied' }
  }
  return { state: { ...state, resources }, output: `Applied ${toApply.length} resource(s).` }
}

function handleDestroy(state: IacState, cmd: ParsedCommand): CommandResult {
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
  return { state: { ...state, resources: rest }, output: `Destroyed ${cmd.name}.` }
}

function handleState(state: IacState): CommandResult {
  const entries = Object.values(state.resources)
  if (entries.length === 0) return { state, output: 'No resources.' }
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
  if (!cmd.name) return { state, output: '"iac import" requires a resource name.', error: true }

  const resource = state.resources[cmd.name]
  if (!resource) return { state, output: `Error: no such resource: ${cmd.name}`, error: true }
  if (resource.status !== 'unmanaged') {
    return { state, output: `Error: ${cmd.name} is already managed.`, error: true }
  }

  const newStatus = attributesMatch(resource.attributes, resource.desiredAttributes) ? 'applied' : 'drifted'
  return {
    state: { resources: { ...state.resources, [cmd.name]: { ...resource, status: newStatus } } },
    output: `Imported ${cmd.name} (${newStatus}).`,
  }
}

export function applyCommand(state: IacState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'plan': return handlePlan(state)
    case 'apply': return handleApply(state)
    case 'destroy': return handleDestroy(state, cmd)
    case 'state': return handleState(state)
    case 'show': return handleShow(state, cmd)
    case 'import': return handleImport(state, cmd)
    // varSet/varList/workspaceNew/workspaceSelect/workspaceList/stateLock/stateUnlock
    // are wired in task-by-task below (Wave 2a) — this default keeps the switch
    // exhaustive (satisfies the TS return-type checker) between tasks.
    default: return { state, output: `Error: "${cmd.verb}" is not implemented yet.`, error: true }
  }
}
