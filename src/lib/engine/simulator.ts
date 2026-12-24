import type { NetState, HostState, ParsedCommand, CommandResult, FirewallAction, ScopedFirewallRule } from './network'

export const OPERATOR_SUBNET = 'operator'

export function createNetState(): NetState {
  return { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] }
}

export function hasRoute(state: NetState, from: string, to: string): boolean {
  if (from === to) return true
  return state.routes.some((r) => r.from === from && r.to === to)
}

/** Cuanto más acotada es una regla, más autoridad tiene: la subred de origen
 *  pesa más que el protocolo. */
export function ruleSpecificity(rule: ScopedFirewallRule): number {
  return (rule.fromSubnet !== undefined ? 2 : 0) + (rule.protocol !== undefined ? 1 : 0)
}

export function protocolsMatch(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.toLowerCase() === b.toLowerCase()
}

/** Una regla de alcance aplica al tráfico que sale del operador cuando el puerto
 *  coincide y ni la subred de origen ni el protocolo la excluyen. */
export function scopedRuleApplies(rule: ScopedFirewallRule, port: number, protocol: string): boolean {
  return (
    rule.port === port &&
    (rule.fromSubnet === undefined || rule.fromSubnet === OPERATOR_SUBNET) &&
    (rule.protocol === undefined || protocolsMatch(rule.protocol, protocol))
  )
}

/**
 * La regla de alcance que decide: la más específica de las que aplican. Ante un
 * empate gana la primera declarada.
 *
 * Devuelve la regla y no sólo la acción para que la vista pueda mostrar *cuál*
 * regla ganó sin reimplementar la precedencia y arriesgarse a discrepar con el
 * motor.
 */
export function winningScopedRule(
  state: NetState,
  port: number,
  protocol: string,
): ScopedFirewallRule | undefined {
  const candidates = state.scopedFirewall.filter((r) => scopedRuleApplies(r, port, protocol))
  if (candidates.length === 0) return undefined
  return candidates.reduce((a, b) => (ruleSpecificity(b) > ruleSpecificity(a) ? b : a))
}

export function matchScopedFirewall(state: NetState, port: number, protocol: string): FirewallAction | undefined {
  return winningScopedRule(state, port, protocol)?.action
}

function resolveHost(state: NetState, name: string | undefined): HostState | undefined {
  if (!name) return undefined
  return state.hosts[name]
}

function firewallAction(state: NetState, port: number): FirewallAction {
  return state.firewall[String(port)] ?? 'deny'
}

export function isRouteReachable(state: NetState, host: HostState): boolean {
  return host.subnet === undefined || hasRoute(state, OPERATOR_SUBNET, host.subnet)
}

export function isFirewallAllowed(state: NetState, host: HostState): boolean {
  const scoped = matchScopedFirewall(state, host.port, host.protocol)
  return (scoped ?? firewallAction(state, host.port)) === 'allow'
}

export function isHostReachable(state: NetState, host: HostState): boolean {
  return isRouteReachable(state, host) && isFirewallAllowed(state, host)
}

const TRANSPORT_PROTOCOLS: ReadonlySet<string> = new Set(['tcp', 'udp'])

function portDescriptor(host: HostState): string {
  const lower = host.protocol.toLowerCase()
  if (TRANSPORT_PROTOCOLS.has(lower)) return `${lower}/${host.port}`
  return `tcp/${host.port}`
}

function handleDig(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net dig" requiere un host.', error: true }
  }

  const chain: string[] = []
  let current = cmd.host
  const visited = new Set<string>()

  while (true) {
    if (visited.has(current)) {
      return {
        state,
        output: `Error: ciclo de CNAME detectado en la cadena ${[...chain, current].join(' -> ')}`,
        error: true,
      }
    }
    visited.add(current)

    const host = resolveHost(state, current)
    if (!host) {
      return { state, output: `Error: NXDOMAIN: no existe el host "${current}"`, error: true }
    }

    if (host.cname === undefined) {
      const prefix = chain.length > 0 ? `${chain.join(' -> ')} -> ` : ''
      return { state, output: `${prefix}${host.name} resuelve a ${host.ip}` }
    }

    chain.push(host.name)
    current = host.cname
  }
}

function handlePing(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net ping" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  if (!isRouteReachable(state, host)) {
    return { state, output: `Error: sin ruta a ${host.name} (no route)`, error: true }
  }

  if (!isFirewallAllowed(state, host)) {
    return {
      state,
      output: `Error: ${host.name} (${host.ip}) puerto ${host.port} bloqueado por el firewall (blocked by firewall)`,
      error: true,
    }
  }

  return { state, output: `${host.name} (${host.ip}) - ${host.protocol} ${portDescriptor(host)}: respuesta OK` }
}

function handleFwAllow(state: NetState, cmd: ParsedCommand): CommandResult {
  if (cmd.port === undefined) {
    return { state, output: '"net fw allow" requiere un puerto.', error: true }
  }

  return {
    state: { ...state, firewall: { ...state.firewall, [String(cmd.port)]: 'allow' } },
    output: `Regla agregada: puerto ${cmd.port} -> allow`,
  }
}

function handleFwDeny(state: NetState, cmd: ParsedCommand): CommandResult {
  if (cmd.port === undefined) {
    return { state, output: '"net fw deny" requiere un puerto.', error: true }
  }

  return {
    state: { ...state, firewall: { ...state.firewall, [String(cmd.port)]: 'deny' } },
    output: `Regla agregada: puerto ${cmd.port} -> deny`,
  }
}

function handleFwList(state: NetState): CommandResult {
  const entries = Object.entries(state.firewall)
  if (entries.length === 0) {
    return { state, output: 'No hay reglas explícitas. Default: deny.' }
  }

  const lines = entries.map(([port, action]) => `${port.padEnd(6)}${action}`)
  lines.push('', 'Default (resto de los puertos): deny.')
  return { state, output: lines.join('\n') }
}

function handleRouteAdd(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.from || !cmd.to) {
    return { state, output: '"net route add" requiere una subred de origen y una de destino.', error: true }
  }
  return {
    state: { ...state, routes: [...state.routes, { from: cmd.from, to: cmd.to }] },
    output: `Ruta agregada: ${cmd.from} -> ${cmd.to}`,
  }
}

/** El mismo BFS que usa `traceroute`. Exportado para que la vista dibuje el
 *  camino real y no una versión propia que pueda divergir. */
export function shortestSubnetPath(state: NetState, from: string, to: string): string[] | undefined {
  if (from === to) return [from]
  const queue: string[][] = [[from]]
  const visited = new Set([from])
  while (queue.length > 0) {
    const path = queue.shift()!
    const last = path[path.length - 1]
    for (const route of state.routes) {
      if (route.from !== last || visited.has(route.to)) continue
      const nextPath = [...path, route.to]
      if (route.to === to) return nextPath
      visited.add(route.to)
      queue.push(nextPath)
    }
  }
  return undefined
}

function handleTraceroute(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net traceroute" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  if (host.subnet === undefined) {
    return { state, output: `${OPERATOR_SUBNET} -> ${host.name} (1 hop, directo)` }
  }

  const path = shortestSubnetPath(state, OPERATOR_SUBNET, host.subnet)
  if (!path) {
    return { state, output: `Error: sin ruta a ${host.name} (no route)`, error: true }
  }

  return { state, output: path.join(' -> ') }
}

export function applyCommand(state: NetState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'dig': return handleDig(state, cmd)
    case 'ping': return handlePing(state, cmd)
    case 'fwAllow': return handleFwAllow(state, cmd)
    case 'fwDeny': return handleFwDeny(state, cmd)
    case 'fwList': return handleFwList(state)
    case 'routeAdd': return handleRouteAdd(state, cmd)
    case 'traceroute': return handleTraceroute(state, cmd)
  }
}
