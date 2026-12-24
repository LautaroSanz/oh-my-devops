import type { ParsedCommand, GitVerb } from './repo'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'add', 'commit', 'branch', 'checkout', 'merge', 'log',
  'tag', 'cherry-pick', 'reset', 'rebase', 'push', 'fetch', 'pull',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'git') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(2)

  switch (verb as GitVerb) {
    case 'add':
      return { verb: 'add', path: rest[0] }
    case 'commit': {
      const flagIndex = rest.indexOf('-m')
      const message = flagIndex !== -1 ? rest[flagIndex + 1] : undefined
      return { verb: 'commit', message }
    }
    case 'branch':
      return { verb: 'branch', name: rest[0] }
    case 'checkout':
      return { verb: 'checkout', name: rest[0] }
    case 'merge':
      return { verb: 'merge', name: rest[0] }
    case 'log':
      return { verb: 'log' }
    case 'tag': {
      const aFlagIndex = rest.indexOf('-a')
      const annotated = aFlagIndex !== -1
      const name = annotated ? rest[aFlagIndex + 1] : rest[0]
      const mFlagIndex = rest.indexOf('-m')
      const message = mFlagIndex !== -1 ? rest[mFlagIndex + 1] : undefined
      return { verb: 'tag', name, annotated, message }
    }
    case 'cherry-pick':
      return { verb: 'cherry-pick', commitId: rest[0] }
    case 'reset': {
      const modeFlags: Record<string, 'soft' | 'mixed' | 'hard'> = {
        '--soft': 'soft', '--mixed': 'mixed', '--hard': 'hard',
      }
      const flagToken = rest.find((t) => t in modeFlags)
      const mode = flagToken ? modeFlags[flagToken] : 'mixed'
      const commitId = rest.find((t) => !(t in modeFlags))
      return { verb: 'reset', mode, commitId }
    }
    case 'rebase':
      return { verb: 'rebase', name: rest[0] }
    case 'push':
      return { verb: 'push', remote: rest[0] ?? 'origin', name: rest[1] }
    case 'fetch':
      return { verb: 'fetch', remote: rest[0] ?? 'origin' }
    case 'pull':
      return { verb: 'pull', remote: rest[0] ?? 'origin', name: rest[1] }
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
