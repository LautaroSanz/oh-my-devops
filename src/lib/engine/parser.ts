import type { ParsedCommand } from './resources'

const BOOLEAN_FLAGS = new Set(['i', 't', 'it', 'w', 'watch', 'all-namespaces', 'A'])
const VERBS_WITH_IMPLICIT_POD = new Set(['run', 'logs'])
// Real kubectl's `create secret` takes a generator subcommand before the
// name: `kubectl create secret generic NAME --from-literal=...` (also
// `tls`/`docker-registry`). Without special-casing it, the generic parsing
// loop below reads that subcommand token as if it were NAME and pushes the
// real name into `args`, silently creating the wrong resource.
const SECRET_TYPE_KEYWORDS = new Set(['generic', 'tls', 'docker-registry'])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'kubectl') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  const flags: Record<string, string> = {}
  const args: string[] = []
  let resource: string | undefined
  let name: string | undefined

  let dashDashSeen = false
  let i = 2

  while (i < tokens.length) {
    const token = tokens[i]

    if (token === '--' && !dashDashSeen) {
      dashDashSeen = true
      i++
      continue
    }

    if (dashDashSeen) {
      args.push(token)
      i++
      continue
    }

    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=')
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1)
      } else {
        const key = token.slice(2)
        if (BOOLEAN_FLAGS.has(key)) {
          flags[key] = 'true'
        } else if (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
          flags[key] = tokens[++i]
        } else {
          flags[key] = 'true'
        }
      }
      i++
      continue
    }

    if (token.startsWith('-') && token.length > 1 && token[1] !== '-') {
      const flagChars = token.slice(1)
      if (BOOLEAN_FLAGS.has(flagChars)) {
        for (const ch of flagChars) flags[ch] = 'true'
      } else if (flagChars.length === 1 && i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
        flags[flagChars] = tokens[++i]
      } else {
        for (const ch of flagChars) flags[ch] = 'true'
      }
      i++
      continue
    }

    if (!resource) {
      resource = token
    } else if (!name) {
      name = token
    } else {
      args.push(token)
    }
    i++
  }

  if (VERBS_WITH_IMPLICIT_POD.has(verb) && resource && !name) {
    name = resource
    resource = 'pod'
  }

  if (
    verb === 'create' &&
    (resource === 'secret' || resource === 'secrets') &&
    name !== undefined &&
    SECRET_TYPE_KEYWORDS.has(name) &&
    args.length > 0
  ) {
    name = args.shift()
  }

  if (verb === 'set' && resource === 'resources' && name !== undefined && args.length > 0) {
    resource = name
    name = args.shift()
  }

  return {
    verb,
    resource: resource ?? '',
    name,
    flags,
    args,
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
