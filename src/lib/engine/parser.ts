import type { ParsedCommand } from './monitoring'

const VALID_VERBS: ReadonlySet<string> = new Set(['metrics', 'logs', 'alert', 'ack'])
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
      return {
        verb: 'alertCreate',
        name: rest[0],
        metric: rest[1],
        threshold: Number.isFinite(parsedThreshold) ? parsedThreshold : undefined,
      }
    }
    return { verb: 'alertList' }
  }

  const rest = tokens.slice(2)

  switch (verb) {
    case 'metrics':
      return { verb: 'metrics', name: rest[0] }
    case 'logs':
      return { verb: 'logs', name: rest[0] }
    case 'ack':
      return { verb: 'ack', name: rest[0] }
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
