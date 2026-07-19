import type { ParsedCommand, IacVerb } from './resources'

const SINGLE_WORD_VERBS: ReadonlySet<string> = new Set(['plan', 'apply', 'destroy', 'state', 'show', 'import'])
const VERBS_WITH_NAME_ARG: ReadonlySet<string> = new Set(['destroy', 'show', 'import'])

interface VerbMatch {
  verb: IacVerb
  nextIndex: number
}

function matchVerb(tokens: string[]): VerbMatch | null {
  const first = tokens[1]

  if (first === 'var' && tokens[2] === 'set') return { verb: 'varSet', nextIndex: 3 }
  if (first === 'var' && tokens[2] === 'list') return { verb: 'varList', nextIndex: 3 }
  if (first === 'workspace' && tokens[2] === 'new') return { verb: 'workspaceNew', nextIndex: 3 }
  if (first === 'workspace' && tokens[2] === 'select') return { verb: 'workspaceSelect', nextIndex: 3 }
  if (first === 'workspace' && tokens[2] === 'list') return { verb: 'workspaceList', nextIndex: 3 }
  if (first === 'state' && tokens[2] === 'lock') return { verb: 'stateLock', nextIndex: 3 }
  if (first === 'state' && tokens[2] === 'unlock') return { verb: 'stateUnlock', nextIndex: 3 }
  if (SINGLE_WORD_VERBS.has(first)) return { verb: first as IacVerb, nextIndex: 2 }

  return null
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'iac') return null
  if (tokens.length < 2) return null

  const match = matchVerb(tokens)
  if (!match) return null

  const { verb } = match
  const flags: Record<string, string | boolean> = {}
  const positional: string[] = []

  let i = match.nextIndex
  while (i < tokens.length) {
    const token = tokens[i]

    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=')
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1)
      } else {
        const key = token.slice(2)
        if (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
          flags[key] = tokens[++i]
        } else {
          flags[key] = true
        }
      }
      i++
      continue
    }

    if (token.startsWith('-') && token.length > 1) {
      for (const ch of token.slice(1)) flags[ch] = true
      i++
      continue
    }

    positional.push(token)
    i++
  }

  const cmd: ParsedCommand = { verb, flags, args: positional }

  if (VERBS_WITH_NAME_ARG.has(verb)) {
    cmd.name = positional[0]
  } else if (verb === 'varSet') {
    cmd.name = positional[0]
    cmd.value = positional[1]
  } else if (verb === 'workspaceNew' || verb === 'workspaceSelect') {
    cmd.name = positional[0]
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
