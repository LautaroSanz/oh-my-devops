/**
 * Tabla de precedencia del firewall: para cada puerto en juego, todas las reglas
 * que podrían decidir, ordenadas de la más específica a la general, con la que
 * gana marcada.
 *
 * Una lista de reglas no alcanza para enseñar la lección de `advanced-01`: el
 * jugador abre el puerto en el firewall plano, la regla queda ahí a la vista, y
 * el tráfico sigue bloqueado porque una regla de alcance con más autoridad se
 * evalúa antes. Lo que hay que mostrar es *cuál manda*.
 *
 * La precedencia no se reimplementa acá: sale de `winningScopedRule`, la misma
 * función que usa el motor para decidir.
 */
import type { FirewallAction, NetState, ScopedFirewallRule } from '../engine/network'
import { ruleSpecificity, scopedRuleApplies, winningScopedRule } from '../engine/simulator'

export type RuleKind = 'scoped' | 'flat' | 'default'

export interface RuleRow {
  id: string
  kind: RuleKind
  /** La regla escrita como la leería el jugador. */
  label: string
  action: FirewallAction
  /** Cuánto acota la regla. El default-deny no acota nada. */
  specificity: number
  /** Aplica a este puerto y protocolo. */
  applies: boolean
  /** Es la que decide. */
  winner: boolean
}

export interface PortRow {
  /** `puerto/protocolo`, único por fila. */
  key: string
  port: number
  /** Protocolo del host que usa ese puerto. `undefined` = ningún host lo usa. */
  protocol?: string
  hostKeys: string[]
  action: FirewallAction
  source: RuleKind
  /** Hay reglas por protocolo pero ningún host que fije el protocolo, así que el
   *  veredicto depende de quién hable. */
  ambiguous: boolean
  rules: RuleRow[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function scopedLabel(rule: ScopedFirewallRule): string {
  const scope = [
    rule.fromSubnet !== undefined ? `desde ${rule.fromSubnet}` : 'cualquier origen',
    rule.protocol !== undefined ? rule.protocol : 'cualquier protocolo',
  ]
  return `alcance :${rule.port} (${scope.join(', ')})`
}

interface HostPort {
  port: number
  protocol: string
  key: string
}

/** Puerto + protocolo de cada host: la combinación es lo que el motor evalúa,
 *  porque una regla de alcance puede discriminar por protocolo. */
function hostPorts(state: NetState): HostPort[] {
  if (!isRecord(state.hosts)) return []
  const result: HostPort[] = []
  for (const [key, host] of Object.entries(state.hosts)) {
    if (!isRecord(host) || typeof host.port !== 'number' || typeof host.protocol !== 'string') continue
    result.push({ port: host.port, protocol: host.protocol, key })
  }
  return result
}

function scopedRules(state: NetState): ScopedFirewallRule[] {
  if (!Array.isArray(state.scopedFirewall)) return []
  return state.scopedFirewall.filter(
    (r): r is ScopedFirewallRule => isRecord(r) && typeof r.port === 'number',
  )
}

function flatRules(state: NetState): Map<string, FirewallAction> {
  return new Map(isRecord(state.firewall) ? Object.entries(state.firewall) : [])
}

/**
 * Una fila por combinación de puerto y protocolo que exista, más una fila por
 * puerto que tenga reglas pero ningún host — que es lo que hace visible el
 * puerto abierto que nadie usa de `basics-03` y `challenges-02`.
 */
export function buildPortTable(rawState: NetState | undefined): PortRow[] {
  if (!isRecord(rawState)) return []
  const state = rawState

  const flat = flatRules(state)
  const scoped = scopedRules(state)

  const combos = new Map<string, { port: number; protocol?: string; hostKeys: string[] }>()
  for (const { port, protocol, key } of hostPorts(state)) {
    const comboKey = `${port}/${protocol}`
    const existing = combos.get(comboKey)
    if (existing) existing.hostKeys.push(key)
    else combos.set(comboKey, { port, protocol, hostKeys: [key] })
  }

  const portsWithHosts = new Set([...combos.values()].map((c) => c.port))
  const ruledPorts = new Set<number>([
    ...[...flat.keys()].map(Number).filter((p) => Number.isInteger(p)),
    ...scoped.map((r) => r.port),
  ])
  for (const port of ruledPorts) {
    if (portsWithHosts.has(port)) continue
    combos.set(`${port}/*`, { port, hostKeys: [] })
  }

  const rows = [...combos.values()].map(({ port, protocol, hostKeys }) =>
    evaluatePort(state, port, protocol, [...hostKeys].sort((a, b) => a.localeCompare(b)), flat, scoped),
  )

  return rows.sort((a, b) => a.port - b.port || a.key.localeCompare(b.key))
}

function evaluatePort(
  state: NetState,
  port: number,
  protocol: string | undefined,
  hostKeys: string[],
  flat: Map<string, FirewallAction>,
  scoped: ScopedFirewallRule[],
): PortRow {
  const drafts: Omit<RuleRow, 'winner'>[] = []
  let ambiguous = false
  let winnerIndex = -1

  const onPort = scoped
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => rule.port === port)

  const winner = protocol !== undefined ? winningScopedRule(state, port, protocol) : undefined

  for (const { rule, index } of onPort) {
    // Sin un host que fije el protocolo, una regla que discrimina por protocolo
    // no se puede resolver: aplica o no según quién hable.
    const undecidable = protocol === undefined && rule.protocol !== undefined
    if (undecidable) ambiguous = true

    const applies = !undecidable && scopedRuleApplies(rule, port, protocol ?? '')
    if (applies && rule === winner) winnerIndex = drafts.length

    drafts.push({
      id: `scoped/${index}`,
      kind: 'scoped',
      label: scopedLabel(rule),
      action: rule.action,
      specificity: ruleSpecificity(rule),
      applies,
    })
  }

  // Sin protocolo el motor no se puede consultar, pero las reglas de alcance que
  // no discriminan por protocolo aplican igual: la más específica de ésas manda.
  if (winnerIndex === -1 && protocol === undefined) {
    const agnostic = drafts.map((row, i) => ({ row, i })).filter(({ row }) => row.applies)
    if (agnostic.length > 0) {
      winnerIndex = agnostic.reduce((a, b) => (b.row.specificity > a.row.specificity ? b : a)).i
    }
  }

  const flatAction = flat.get(String(port))
  if (flatAction !== undefined) {
    drafts.push({
      id: `flat/${port}`,
      kind: 'flat',
      label: `plana :${port}`,
      action: flatAction,
      specificity: 0,
      applies: true,
    })
  }

  // El default-deny siempre se lista, incluso cuando no decide: es la regla que
  // el jugador no ve en ningún lado y la que explica la mitad de los niveles.
  drafts.push({
    id: `default/${port}`,
    kind: 'default',
    label: 'default-deny (todo lo no permitido)',
    action: 'deny',
    specificity: 0,
    applies: true,
  })

  const decides = winnerIndex === -1
    ? flatAction !== undefined ? drafts.length - 2 : drafts.length - 1
    : winnerIndex
  const rules: RuleRow[] = drafts.map((draft, i) => ({ ...draft, winner: i === decides }))
  const decider = rules[decides]!
  return {
    key: `${port}/${protocol ?? '*'}`,
    port,
    protocol,
    hostKeys,
    action: decider.action,
    source: decider.kind,
    ambiguous,
    rules,
  }
}
