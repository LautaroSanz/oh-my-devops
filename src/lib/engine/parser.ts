import type { ParsedCommand, HelmVerb } from './releases'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'install', 'upgrade', 'rollback', 'uninstall', 'list', 'history',
])

interface ExtractedFlags {
  positional: string[]
  values: Record<string, string>
  namespace?: string
  allNamespaces: boolean
}

function extractFlags(tokens: string[]): ExtractedFlags {
  const positional: string[] = []
  const values: Record<string, string> = {}
  let namespace: string | undefined
  let allNamespaces = false

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === '--set') {
      const pair = tokens[++i]
      if (pair) {
        const eqIdx = pair.indexOf('=')
        if (eqIdx !== -1) values[pair.slice(0, eqIdx)] = pair.slice(eqIdx + 1)
      }
    } else if (token === '-n' || token === '--namespace') {
      namespace = tokens[++i]
    } else if (token === '-A' || token === '--all-namespaces') {
      allNamespaces = true
    } else {
      positional.push(token)
    }
  }

  return { positional, values, namespace, allNamespaces }
}

function parseRepoCommand(rest: string[]): ParsedCommand | null {
  const sub = rest[0]
  if (sub === 'add') return { verb: 'repoAdd', name: rest[1], url: rest[2] }
  if (sub === 'list') return { verb: 'repoList' }
  if (sub === 'remove') return { verb: 'repoRemove', name: rest[1] }
  return null
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'helm') return null
  if (tokens.length < 2) return null

  if (tokens[1] === 'repo') {
    return parseRepoCommand(tokens.slice(2))
  }

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const { positional, values, namespace, allNamespaces } = extractFlags(tokens.slice(2))
  const hasValues = Object.keys(values).length > 0

  switch (verb as HelmVerb) {
    case 'install':
      return { verb: 'install', name: positional[0], chart: positional[1], values: hasValues ? values : undefined, namespace }
    case 'upgrade':
      return { verb: 'upgrade', name: positional[0], chart: positional[1], values: hasValues ? values : undefined, namespace }
    case 'rollback': {
      const parsed = positional[1] !== undefined ? Number(positional[1]) : NaN
      return { verb: 'rollback', name: positional[0], revision: Number.isInteger(parsed) ? parsed : undefined, namespace }
    }
    case 'uninstall':
      return { verb: 'uninstall', name: positional[0], namespace }
    case 'list':
      return { verb: 'list', namespace, allNamespaces: allNamespaces ? true : undefined }
    case 'history':
      return { verb: 'history', name: positional[0], namespace }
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
