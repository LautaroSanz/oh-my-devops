import type { ParsedCommand, HelmVerb } from './releases'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'install', 'upgrade', 'rollback', 'uninstall', 'list', 'history',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'helm') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(2)

  switch (verb as HelmVerb) {
    case 'install':
      return { verb: 'install', name: rest[0], chart: rest[1] }
    case 'upgrade':
      return { verb: 'upgrade', name: rest[0], chart: rest[1] }
    case 'rollback': {
      const parsed = rest[1] !== undefined ? Number(rest[1]) : NaN
      return { verb: 'rollback', name: rest[0], revision: Number.isInteger(parsed) ? parsed : undefined }
    }
    case 'uninstall':
      return { verb: 'uninstall', name: rest[0] }
    case 'list':
      return { verb: 'list' }
    case 'history':
      return { verb: 'history', name: rest[0] }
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
