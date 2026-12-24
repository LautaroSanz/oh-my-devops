import type { ParsedCommand, DockerVerb } from './resources'

const SINGLE_WORD_VERBS: ReadonlySet<string> = new Set([
  'run',
  'ps',
  'stop',
  'rm',
  'logs',
  'images',
  'build',
  'exec',
  'rmi',
  'pull',
  'inspect',
])

// Short flags that take a value (e.g. "-t myapp:1.0"), as opposed to boolean
// short flags like "-d" or "-a" which never consume the next token.
const VALUE_SHORT_FLAGS: ReadonlySet<string> = new Set(['t', 'e', 'v', 'p'])

// Flags that can appear multiple times in a single command (e.g. "-e A=1 -e B=2"),
// mapped to the canonical key they accumulate under in `repeatedFlags`.
const REPEATABLE_FLAGS: Readonly<Record<string, string>> = {
  e: 'env',
  env: 'env',
  v: 'volume',
  volume: 'volume',
  p: 'publish',
  publish: 'publish',
}

interface VerbMatch {
  verb: DockerVerb
  nextIndex: number
}

function matchVerb(tokens: string[]): VerbMatch | null {
  const first = tokens[1]

  if (first === 'volume' && tokens[2] === 'create') return { verb: 'volumeCreate', nextIndex: 3 }
  if (first === 'compose' && tokens[2] === 'up') return { verb: 'composeUp', nextIndex: 3 }
  if (first === 'compose' && tokens[2] === 'down') return { verb: 'composeDown', nextIndex: 3 }
  if (first === 'network' && tokens[2] === 'create') return { verb: 'networkCreate', nextIndex: 3 }
  if (first === 'network' && tokens[2] === 'connect') return { verb: 'networkConnect', nextIndex: 3 }
  if (SINGLE_WORD_VERBS.has(first)) return { verb: first as DockerVerb, nextIndex: 2 }

  return null
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'docker') return null
  if (tokens.length < 2) return null

  const match = matchVerb(tokens)
  if (!match) return null

  const { verb } = match
  const flags: Record<string, string | boolean> = {}
  const repeatedFlags: Record<string, string[]> = {}
  const positional: string[] = []

  let i = match.nextIndex
  while (i < tokens.length) {
    const token = tokens[i]

    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=')
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx)
        const value = token.slice(eqIdx + 1)
        const canonical = REPEATABLE_FLAGS[key]
        if (canonical) {
          repeatedFlags[canonical] = [...(repeatedFlags[canonical] ?? []), value]
        } else {
          flags[key] = value
        }
      } else {
        const key = token.slice(2)
        if (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
          const value = tokens[++i]
          const canonical = REPEATABLE_FLAGS[key]
          if (canonical) {
            repeatedFlags[canonical] = [...(repeatedFlags[canonical] ?? []), value]
          } else {
            flags[key] = value
          }
        } else {
          flags[key] = true
        }
      }
      i++
      continue
    }

    if (token.startsWith('-') && token.length > 1) {
      const chars = token.slice(1)
      const isValueFlag =
        chars.length === 1 &&
        VALUE_SHORT_FLAGS.has(chars) &&
        i + 1 < tokens.length &&
        !tokens[i + 1].startsWith('-')

      if (isValueFlag) {
        const value = tokens[++i]
        const canonical = REPEATABLE_FLAGS[chars]
        if (canonical) {
          repeatedFlags[canonical] = [...(repeatedFlags[canonical] ?? []), value]
        } else {
          flags[chars] = value
        }
      } else {
        for (const ch of chars) flags[ch] = true
      }
      i++
      continue
    }

    positional.push(token)
    i++
  }

  const cmd: ParsedCommand = { verb, flags, repeatedFlags, args: positional }

  if (verb === 'run') {
    cmd.image = positional[0]
    if (typeof flags['name'] === 'string') cmd.name = flags['name']
  } else if (verb === 'stop' || verb === 'rm' || verb === 'logs') {
    cmd.name = positional[0]
  } else if (verb === 'build') {
    const tag = flags['t'] ?? flags['tag']
    if (typeof tag === 'string') cmd.image = tag
  } else if (verb === 'volumeCreate') {
    cmd.name = positional[0]
  } else if (verb === 'networkCreate') {
    cmd.name = positional[0]
  } else if (verb === 'exec' || verb === 'rmi' || verb === 'pull' || verb === 'inspect') {
    cmd.name = positional[0]
    if (verb === 'exec') cmd.args = positional.slice(1)
  }

  return cmd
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
