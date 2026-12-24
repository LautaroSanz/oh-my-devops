import type { ParsedCommand } from './monitoring'

const VALID_VERBS: ReadonlySet<string> = new Set(['metrics', 'logs', 'alert', 'ack', 'tick', 'record', 'slo', 'silence'])
const VALID_ALERT_SUBCOMMANDS: ReadonlySet<string> = new Set(['create', 'list'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'mon') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  if (verb === 'alert') {
    const subcommand = tokens[2]
    if (!subcommand || !VALID_ALERT_SUBCOMMANDS.has(subcommand)) return null

    const rest = tokens.slice(3)
    if (subcommand === 'create') {
      const parsedThreshold = rest[2] !== undefined ? Number(rest[2]) : NaN
      let forCycles: number | undefined
      const forIdx = rest.indexOf('--for')
      if (forIdx !== -1 && rest[forIdx + 1] !== undefined) {
        const parsed = Number(rest[forIdx + 1])
        if (Number.isFinite(parsed)) forCycles = parsed
      }
      return {
        verb: 'alertCreate',
        name: rest[0],
        metric: rest[1],
        threshold: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
        forCycles,
      }
    }
    return { verb: 'alertList' }
  }

  const rest = tokens.slice(2)

  switch (verb) {
    case 'metrics': {
      if (rest[0] === 'set') {
        const value = rest[2] !== undefined ? Number(rest[2]) : NaN
        return { verb: 'metricsSet', name: rest[1], value: Number.isFinite(value) ? value : undefined }
      }
      const selector = rest[0]
      if (selector === undefined) return { verb: 'metrics', name: undefined }
      const braceIdx = selector.indexOf('{')
      if (braceIdx === -1) return { verb: 'metrics', name: selector }
      const name = selector.slice(0, braceIdx)
      const closeIdx = selector.indexOf('}')
      const labelPart = selector.slice(braceIdx + 1, closeIdx === -1 ? selector.length : closeIdx)
      const labels: Record<string, string> = {}
      for (const pair of labelPart.split(',')) {
        const eqIdx = pair.indexOf('=')
        if (eqIdx === -1) continue
        labels[pair.slice(0, eqIdx)] = pair.slice(eqIdx + 1)
      }
      return { verb: 'metrics', name, labels }
    }
    case 'logs':
      return { verb: 'logs', name: rest[0] }
    case 'ack':
      return { verb: 'ack', name: rest[0] }
    case 'tick':
      return { verb: 'tick' }
    case 'record': {
      const op = rest[2]
      return {
        verb: 'record',
        name: rest[0],
        metricA: rest[1],
        op: (op === '+' || op === '-' || op === '*' || op === '/') ? op : undefined,
        metricB: rest[3],
      }
    }
    case 'slo': {
      if (rest[0] === 'create') {
        const target = rest[3] !== undefined ? Number(rest[3]) : NaN
        return { verb: 'sloCreate', name: rest[1], metric: rest[2], target: Number.isFinite(target) ? target : undefined }
      }
      return { verb: 'sloRead', name: rest[0] }
    }
    case 'silence': {
      const cycles = rest[1] !== undefined ? Number(rest[1]) : NaN
      return { verb: 'silence', name: rest[0], cycles: Number.isFinite(cycles) ? cycles : undefined }
    }
    default:
      return null
  }
}

function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let inQuote: string | null = null

  for (const ch of input) {
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null
      } else {
        current += ch
      }
    } else if (ch === '"' || ch === "'") {
      inQuote = ch
    } else if (ch === ' ' || ch === '\t') {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }

  if (current) tokens.push(current)
  return tokens
}
