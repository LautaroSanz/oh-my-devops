import type { ParsedCommand, LinuxVerb, CommandLine, RedirectSpec } from './filesystem'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'ls', 'cd', 'cat', 'chmod', 'ps', 'kill', 'export',
  'grep', 'find', 'ln', 'echo',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  return parseTokens(tokenize(trimmed).map((t) => t.value))
}

function parseTokens(tokens: string[]): ParsedCommand | null {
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
    case 'grep':
      return { verb: 'grep', pattern: rest[0], path: rest[1] }
    case 'find': {
      if (rest[0] === '-name') return { verb: 'find', pattern: rest[1] }
      if (rest[1] === '-name') return { verb: 'find', path: rest[0], pattern: rest[2] }
      return { verb: 'find', path: rest[0], pattern: undefined }
    }
    case 'ln': {
      if (rest[0] === '-s') return { verb: 'ln', linkTarget: rest[1], path: rest[2] }
      return { verb: 'ln', linkTarget: undefined, path: undefined }
    }
    case 'echo':
      return { verb: 'echo', text: rest.join(' ') }
  }
}

export function parseCommandLine(input: string): CommandLine | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  let tokens = tokenize(trimmed)
  let redirect: RedirectSpec | undefined

  // A quoted "|"/">"/">>" is a literal argument (e.g. a grep pattern), never an operator.
  const redirectIdx = tokens.findIndex((t) => !t.quoted && (t.value === '>' || t.value === '>>'))
  if (redirectIdx !== -1) {
    const mode = tokens[redirectIdx].value === '>>' ? 'append' : 'overwrite'
    const pathToken = tokens[redirectIdx + 1]
    if (!pathToken || redirectIdx + 2 < tokens.length) return null
    redirect = { mode, path: pathToken.value }
    tokens = tokens.slice(0, redirectIdx)
  }

  const stageGroups: Token[][] = [[]]
  for (const token of tokens) {
    if (!token.quoted && token.value === '|') {
      stageGroups.push([])
    } else {
      stageGroups[stageGroups.length - 1].push(token)
    }
  }

  if (stageGroups.some((group) => group.length === 0)) return null

  const stages: ParsedCommand[] = []
  for (const group of stageGroups) {
    const parsed = parseTokens(group.map((t) => t.value))
    if (!parsed) return null
    stages.push(parsed)
  }

  return { stages, redirect }
}

interface Token {
  value: string
  quoted: boolean
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = []
  let current = ''
  let currentQuoted = false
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
      currentQuoted = true
    } else if (ch === ' ' || ch === '\t') {
      if (current) {
        tokens.push({ value: current, quoted: currentQuoted })
        current = ''
        currentQuoted = false
      }
    } else {
      current += ch
    }
  }

  if (current) tokens.push({ value: current, quoted: currentQuoted })
  return tokens
}
