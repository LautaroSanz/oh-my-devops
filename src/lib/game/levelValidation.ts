import type { Level } from './objectives'

const VALID_STAGE_STATUSES: ReadonlySet<string> = new Set([
  'pending',
  'running',
  'success',
  'failed',
  'waiting-approval',
  'cancelled',
])

const VALID_CATEGORIES: ReadonlySet<string> = new Set(['basics', 'challenges', 'advanced'])

const VALID_OBJECTIVE_TYPES: ReadonlySet<string> = new Set([
  'stageStatus',
  'pipelineSucceeded',
  'commandRan',
  'artifactExists',
])

const VALID_VERBS: ReadonlySet<string> = new Set([
  'trigger',
  'status',
  'logs',
  'retry',
  'approve',
  'cancel',
  'skip',
  'artifacts',
])

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function collectStageErrors(stage: unknown, index: number): string[] {
  if (typeof stage !== 'object' || stage === null) {
    return [`initialState.stages[${index}] must be an object`]
  }
  const s = stage as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(s.name)) {
    errors.push(`initialState.stages[${index}].name must be a non-empty string`)
  }
  if (typeof s.status !== 'string' || !VALID_STAGE_STATUSES.has(s.status)) {
    errors.push(`initialState.stages[${index}].status must be one of ${[...VALID_STAGE_STATUSES].join(', ')}`)
  }
  if (!isStringArray(s.logs)) {
    errors.push(`initialState.stages[${index}].logs must be a string[]`)
  }
  if (typeof s.requiresApproval !== 'boolean') {
    errors.push(`initialState.stages[${index}].requiresApproval must be a boolean`)
  }
  if (typeof s.willFailOnce !== 'boolean') {
    errors.push(`initialState.stages[${index}].willFailOnce must be a boolean`)
  }

  if (s.dependsOn !== undefined && !isStringArray(s.dependsOn)) {
    errors.push(`initialState.stages[${index}].dependsOn must be a string[] when present`)
  }
  if (s.producesArtifact !== undefined && !isNonEmptyString(s.producesArtifact)) {
    errors.push(`initialState.stages[${index}].producesArtifact must be a non-empty string when present`)
  }
  if (s.requiresArtifacts !== undefined && !isStringArray(s.requiresArtifacts)) {
    errors.push(`initialState.stages[${index}].requiresArtifacts must be a string[] when present`)
  }
  if (s.requiredApprovals !== undefined && (typeof s.requiredApprovals !== 'number' || s.requiredApprovals < 1)) {
    errors.push(`initialState.stages[${index}].requiredApprovals must be a number >= 1 when present`)
  }
  if (s.approvalsGranted !== undefined && (typeof s.approvalsGranted !== 'number' || s.approvalsGranted < 0)) {
    errors.push(`initialState.stages[${index}].approvalsGranted must be a number >= 0 when present`)
  }
  if (s.cached !== undefined && typeof s.cached !== 'boolean') {
    errors.push(`initialState.stages[${index}].cached must be a boolean when present`)
  }
  if (s.optional !== undefined && typeof s.optional !== 'boolean') {
    errors.push(`initialState.stages[${index}].optional must be a boolean when present`)
  }

  return errors
}

// Cross-stage structural checks over the raw stage array: duplicate names,
// dangling/self-referencing dependsOn, dangling requiresArtifacts, and
// cyclic effective-dependency graphs (explicit dependsOn plus the implicit
// "depends on the previous array item" fallback used by every stage that
// declares no dependsOn at all — a cycle can form from a mix of the two,
// not just from explicit edges). Defensive against malformed stage shapes:
// collectStageErrors already reports those separately, so this only ever
// adds findings for well-formed enough stages (valid name/dependsOn shape).
function collectDependencyGraphErrors(stages: unknown[]): string[] {
  const errors: string[] = []
  const records = stages.filter(isPlainObject)

  const names = records.map((s) => s.name).filter((n): n is string => isNonEmptyString(n))
  const nameSet = new Set(names)
  const seen = new Set<string>()
  for (const name of names) {
    if (seen.has(name)) errors.push(`initialState.stages contains a duplicate stage name "${name}"`)
    seen.add(name)
  }

  const producedArtifacts = new Set(
    records.map((s) => s.producesArtifact).filter((a): a is string => isNonEmptyString(a)),
  )

  records.forEach((s, index) => {
    if (!isNonEmptyString(s.name)) return

    if (isStringArray(s.dependsOn)) {
      for (const dep of s.dependsOn) {
        if (dep === s.name) {
          errors.push(`initialState.stages[${index}].dependsOn cannot reference itself ("${dep}")`)
        } else if (!nameSet.has(dep)) {
          errors.push(`initialState.stages[${index}].dependsOn references unknown stage "${dep}"`)
        }
      }
    }

    if (isStringArray(s.requiresArtifacts)) {
      for (const artifact of s.requiresArtifacts) {
        if (!producedArtifacts.has(artifact)) {
          errors.push(
            `initialState.stages[${index}].requiresArtifacts references artifact "${artifact}" that no stage produces`,
          )
        }
      }
    }
  })

  errors.push(...collectCycleErrors(records))
  return errors
}

// Same "sweep until no progress" fixed-point idiom the engine's own
// advance() uses (not a DFS): a stage is "resolved" once every one of its
// effective dependencies (explicit dependsOn, or the previous array entry
// when none is declared) is itself resolved. Anything left unresolved once
// the sweep stabilizes is part of, or depends on, a cycle.
function collectCycleErrors(records: Record<string, unknown>[]): string[] {
  const deps = new Map<string, string[]>()

  records.forEach((s, index) => {
    if (!isNonEmptyString(s.name)) return

    if (isStringArray(s.dependsOn)) {
      deps.set(s.name, s.dependsOn)
      return
    }

    const previous = index > 0 ? records[index - 1] : undefined
    const previousName = previous && isNonEmptyString(previous.name) ? previous.name : undefined
    deps.set(s.name, previousName ? [previousName] : [])
  })

  const resolved = new Set<string>()
  let progress = true
  while (progress) {
    progress = false
    for (const [name, prereqs] of deps) {
      if (resolved.has(name)) continue
      if (prereqs.every((p) => !deps.has(p) || resolved.has(p))) {
        resolved.add(name)
        progress = true
      }
    }
  }

  const stuck = [...deps.keys()].filter((name) => !resolved.has(name))
  if (stuck.length === 0) return []
  return [`initialState.stages contains a dependency cycle involving: ${stuck.join(', ')}`]
}

function collectArtifactsErrors(artifacts: unknown): string[] {
  if (artifacts === undefined) return []
  if (!isPlainObject(artifacts)) return ['initialState.artifacts must be an object when present']
  const badValue = Object.values(artifacts).some((v) => typeof v !== 'boolean')
  return badValue ? ['initialState.artifacts values must all be booleans'] : []
}

function collectObjectiveCheckErrors(check: unknown, index: number): string[] {
  if (typeof check !== 'object' || check === null) {
    return [`objectives[${index}].check must be an object`]
  }
  const c = check as Record<string, unknown>

  if (typeof c.type !== 'string' || !VALID_OBJECTIVE_TYPES.has(c.type)) {
    return [`objectives[${index}].check.type must be one of ${[...VALID_OBJECTIVE_TYPES].join(', ')}`]
  }

  const errors: string[] = []

  if (c.type === 'stageStatus') {
    if (!isNonEmptyString(c.stage)) {
      errors.push(`objectives[${index}].check.stage must be a non-empty string`)
    }
    if (typeof c.status !== 'string' || !VALID_STAGE_STATUSES.has(c.status)) {
      errors.push(`objectives[${index}].check.status must be one of ${[...VALID_STAGE_STATUSES].join(', ')}`)
    }
  }

  if (c.type === 'commandRan') {
    if (typeof c.verb !== 'string' || !VALID_VERBS.has(c.verb)) {
      errors.push(`objectives[${index}].check.verb must be one of ${[...VALID_VERBS].join(', ')}`)
    }
    if (c.stage !== undefined && !isNonEmptyString(c.stage)) {
      errors.push(`objectives[${index}].check.stage must be a non-empty string when present`)
    }
  }

  if (c.type === 'artifactExists') {
    if (!isNonEmptyString(c.artifact)) {
      errors.push(`objectives[${index}].check.artifact must be a non-empty string`)
    }
  }

  return errors
}

function collectObjectiveErrors(objective: unknown, index: number): string[] {
  if (typeof objective !== 'object' || objective === null) {
    return [`objectives[${index}] must be an object`]
  }
  const o = objective as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(o.description)) {
    errors.push(`objectives[${index}].description must be a non-empty string`)
  }
  errors.push(...collectObjectiveCheckErrors(o.check, index))

  return errors
}

/**
 * Validates raw, untyped level content (e.g. parsed JSON) against the shape
 * required by `Level`. Returns an empty array when the data is valid — never
 * throws. Callers decide whether/how to fail loudly (see `assertValidLevel`).
 */
export function collectLevelErrors(data: unknown): string[] {
  if (typeof data !== 'object' || data === null) {
    return ['level must be an object']
  }
  const l = data as Record<string, unknown>
  const errors: string[] = []

  if (!isNonEmptyString(l.id)) errors.push('id must be a non-empty string')
  if (!isNonEmptyString(l.title)) errors.push('title must be a non-empty string')
  if (typeof l.description !== 'string') errors.push('description must be a string')
  if (typeof l.category !== 'string' || !VALID_CATEGORIES.has(l.category)) {
    errors.push(`category must be one of ${[...VALID_CATEGORIES].join(', ')}`)
  }
  if (!isStringArray(l.hints)) errors.push('hints must be a string[]')
  if (l.maxCommands !== undefined && typeof l.maxCommands !== 'number') {
    errors.push('maxCommands must be a number when present')
  }

  if (typeof l.initialState !== 'object' || l.initialState === null) {
    errors.push('initialState must be an object')
  } else {
    const initialState = l.initialState as Record<string, unknown>
    const stages = initialState.stages
    if (!Array.isArray(stages)) {
      errors.push('initialState.stages must be an array')
    } else {
      stages.forEach((stage, i) => errors.push(...collectStageErrors(stage, i)))
      errors.push(...collectDependencyGraphErrors(stages))
    }
    errors.push(...collectArtifactsErrors(initialState.artifacts))
  }

  if (!Array.isArray(l.objectives)) {
    errors.push('objectives must be an array')
  } else {
    l.objectives.forEach((objective, i) => errors.push(...collectObjectiveErrors(objective, i)))
  }

  return errors
}

export function isValidLevel(data: unknown): data is Level {
  return collectLevelErrors(data).length === 0
}

function extractId(data: unknown): string {
  if (typeof data === 'object' && data !== null && 'id' in data) {
    const id = (data as Record<string, unknown>).id
    if (typeof id === 'string' && id.length > 0) return id
  }
  return '<unknown id>'
}

/**
 * Validates raw level content and narrows it to `Level`. Fails loudly
 * (console.error + throw) on anything malformed instead of silently
 * miscasting — this is the runtime guard that replaces `as unknown as Level`
 * at the level-registration boundary.
 */
export function assertValidLevel(data: unknown, sourceLabel: string): Level {
  const errors = collectLevelErrors(data)
  if (errors.length > 0) {
    const message = `Invalid level "${extractId(data)}" (${sourceLabel}):\n  - ${errors.join('\n  - ')}`
    console.error(message)
    throw new Error(message)
  }
  return data as Level
}
