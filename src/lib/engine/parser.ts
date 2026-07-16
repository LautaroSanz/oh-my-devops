import type { ParsedCommand, LinuxVerb } from './filesystem'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'ls', 'cd', 'cat', 'chmod', 'ps', 'kill', 'export',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  const verb = tokens[0]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(1)

  switch (verb as LinuxVerb) {
    case 'ls':
      return { verb: 'ls' }
    case 'cd':
      return { verb: 'cd', path: rest[0] }
    case 'cat':
      return { verb: 'cat', path: rest[0] }
    case 'chmod':
      return { verb: 'chmod', mode: rest[0], path: rest[1] }
    case 'ps':
      return { verb: 'ps' }
    case 'kill': {
      const parsed = rest[0] !== undefined ? Number(rest[0]) : NaN
      return { verb: 'kill', pid: Number.isInteger(parsed) ? parsed : undefined }
    }
    case 'export': {
      const token = rest[0]
      if (token === undefined) return { verb: 'export', varName: undefined, varValue: undefined }
      const eq = token.indexOf('=')
      if (eq === -1) return { verb: 'export', varName: token, varValue: undefined }
      return { verb: 'export', varName: token.slice(0, eq), varValue: token.slice(eq + 1) }
    }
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
