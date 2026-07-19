import type { ParsedCommand, CloudVerb } from './cloud'

export const VALID_VERBS: ReadonlySet<string> = new Set([
  'instance-create', 'instance-stop', 'instance-list',
  'storage-create', 'iam-grant', 'autoscale-set',
  'storage-set-class', 'storage-lifecycle', 'clock-tick',
  'instance-resize', 'cost-estimate', 'load-set',
  'iam-deny', 'iam-check',
  'instance-tag', 'storage-tag',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'cloud') return null
  if (tokens.length < 3) return null

  const verb = `${tokens[1]}-${tokens[2]}`
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(3)

  switch (verb as CloudVerb) {
    case 'instance-create':
      return { verb: 'instance-create', name: rest[0], zone: rest[1] }
    case 'instance-stop':
      return { verb: 'instance-stop', name: rest[0] }
    case 'instance-list':
      return { verb: 'instance-list' }
    case 'storage-create':
      return { verb: 'storage-create', name: rest[0], region: rest[1] }
    case 'iam-grant':
      return { verb: 'iam-grant', principal: rest[0], role: rest[1] }
    case 'autoscale-set':
      return { verb: 'autoscale-set', min: parseIntOrUndefined(rest[0]), max: parseIntOrUndefined(rest[1]) }
    case 'storage-set-class':
      return { verb: 'storage-set-class', name: rest[0], storageClass: rest[1] }
    case 'storage-lifecycle':
      return { verb: 'storage-lifecycle', name: rest[0], ticks: parseIntOrUndefined(rest[1]), storageClass: rest[2] }
    case 'clock-tick':
      return { verb: 'clock-tick' }
    case 'instance-resize':
      return { verb: 'instance-resize', name: rest[0], size: rest[1] }
    case 'cost-estimate':
      return { verb: 'cost-estimate' }
    case 'load-set':
      return { verb: 'load-set', load: parseIntOrUndefined(rest[0]) }
    case 'iam-deny':
      return { verb: 'iam-deny', principal: rest[0], role: rest[1] }
    case 'iam-check':
      return { verb: 'iam-check', principal: rest[0], action: rest[1] }
    case 'instance-tag':
      return { verb: 'instance-tag', name: rest[0], key: rest[1], value: rest[2] }
    case 'storage-tag':
      return { verb: 'storage-tag', name: rest[0], key: rest[1], value: rest[2] }
  }
}

function parseIntOrUndefined(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const parsed = Number(value)
  return Number.isInteger(parsed) ? parsed : undefined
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
