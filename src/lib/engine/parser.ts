import type { ParsedCommand, NetVerb } from './network'

const HOST_VERBS: ReadonlySet<string> = new Set(['dig', 'ping'])
const FW_SUBCOMMANDS: ReadonlySet<string> = new Set(['allow', 'deny', 'list'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'net') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]

  if (verb === 'traceroute') {
    return { verb: 'traceroute', host: tokens[2] }
  }

  if (HOST_VERBS.has(verb)) {
    return { verb: verb as NetVerb, host: tokens[2] }
  }

  if (verb === 'fw') {
    const sub = tokens[2]
    if (!FW_SUBCOMMANDS.has(sub)) return null

    if (sub === 'list') return { verb: 'fwList' }

    const parsed = tokens[3] !== undefined ? Number(tokens[3]) : NaN
    const port = Number.isInteger(parsed) ? parsed : undefined
    return { verb: sub === 'allow' ? 'fwAllow' : 'fwDeny', port }
  }

  if (verb === 'route') {
    const sub = tokens[2]
    if (sub !== 'add') return null
    const from = tokens[3]
    const to = tokens[4]
    if (from === undefined || to === undefined) return null
    return { verb: 'routeAdd', from, to }
  }

  return null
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
