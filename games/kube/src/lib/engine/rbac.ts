import type { ClusterState, ParsedCommand, CommandResult } from './resources'
import { resolveNs } from './stateHelpers'

export function resolveCanI(
  state: ClusterState,
  ns: string,
  verb: string,
  resource: string,
  subject: string,
): boolean {
  const nsState = state.namespaces[ns]
  if (!nsState) return false
  const binding = Object.values(nsState.rolebindings).find((rb) => rb.subject === subject)
  if (!binding) return false
  const role = nsState.roles[binding.roleName]
  if (!role) return false
  return role.rules.some((rule) => rule.resources.includes(resource) && rule.verbs.includes(verb))
}

export function handleAuthCanI(state: ClusterState, cmd: ParsedCommand): CommandResult {
  const verb = cmd.name
  const resource = cmd.args[0]
  const subject = cmd.flags['as']

  if (!verb || !resource || !subject) {
    return { state, output: 'error: auth can-i requires VERB, RESOURCE, and --as=SUBJECT', error: true }
  }

  const ns = resolveNs(state, cmd.flags)
  if (!state.namespaces[ns]) {
    return { state, output: `Error from server (NotFound): namespaces "${ns}" not found`, error: true }
  }

  const allowed = resolveCanI(state, ns, verb, resource, subject)
  return { state, output: allowed ? 'yes' : 'no' }
}
