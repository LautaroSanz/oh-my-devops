import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck, LevelCategory } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: DockerState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'containerRunning':
      return state.containers[check.name]?.status === 'running'
    case 'containerNotExists':
      return !(check.name in state.containers)
    case 'containerCount': {
      const containers = Object.values(state.containers).filter(
        (c) => !check.status || c.status === check.status,
      )
      return containers.length === check.count
    }
    case 'imageExists':
      return Object.values(state.images).some((img) => img.name === check.name)
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
    case 'volumeExists':
      return check.name in state.volumes
    case 'containersConnected': {
      const a = state.containers[check.containerA]
      const b = state.containers[check.containerB]
      return !!a && !!b && a.networks.includes(check.network) && b.networks.includes(check.network)
    }
    case 'containerHasEnv':
      return state.containers[check.name]?.env[check.key] === check.value
    case 'containerHasMount':
      return !!state.containers[check.name]?.mounts.some((m) => m.volume === check.volume && m.path === check.path)
    case 'containerHasPort':
      return !!state.containers[check.name]?.ports.some((p) => p.host === check.host && p.container === check.container)
    case 'imageNotExists':
      return !Object.values(state.images).some((img) => img.name === check.name)
    case 'networkExists':
      return check.name in state.networks
  }
}

export function checkAllObjectives(
  level: Level,
  state: DockerState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: Level): void {
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}

// --- Runtime validation guard -------------------------------------------
//
// Level content is authored as JSON and loaded with a plain `import`, so
// there is no compile-time guarantee that a given file actually matches the
// `Level` interface. `validateLevel` is a hand-written type guard (no new
// dependency, no schema library) that checks every required field and enum
// value at registration time and throws — after logging the offending level
// id + the list of invalid fields — instead of letting a malformed level
// silently masquerade as valid via `as unknown as Level`.

const VALID_CATEGORIES: ReadonlySet<LevelCategory> = new Set(['basics', 'challenges', 'advanced'])
const VALID_DIFFICULTIES: ReadonlySet<number> = new Set([1, 2, 3])
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set([
  'containerRunning',
  'containerNotExists',
  'containerCount',
  'imageExists',
  'commandRan',
  'volumeExists',
  'containersConnected',
  'containerHasEnv',
  'containerHasMount',
  'containerHasPort',
  'imageNotExists',
  'networkExists',
])

function collectLevelErrors(data: unknown): string[] {
  if (typeof data !== 'object' || data === null) return ['level is not an object']

  const level = data as Record<string, unknown>
  const errors: string[] = []

  if (typeof level.id !== 'string' || level.id.length === 0) {
    errors.push('missing or invalid "id" (must be a non-empty string)')
  }
  if (typeof level.title !== 'string' || level.title.length === 0) {
    errors.push('missing or invalid "title" (must be a non-empty string)')
  }
  if (typeof level.description !== 'string') {
    errors.push('missing or invalid "description" (must be a string)')
  }
  if (typeof level.category !== 'string' || !VALID_CATEGORIES.has(level.category as LevelCategory)) {
    errors.push(`invalid "category" (must be one of: ${[...VALID_CATEGORIES].join(', ')})`)
  }
  if (typeof level.difficulty !== 'number' || !VALID_DIFFICULTIES.has(level.difficulty)) {
    errors.push('invalid "difficulty" (must be 1, 2, or 3)')
  }

  if (typeof level.initialState !== 'object' || level.initialState === null) {
    errors.push('missing or invalid "initialState" (must be an object)')
  } else {
    const state = level.initialState as Record<string, unknown>
    if (typeof state.images !== 'object' || state.images === null) {
      errors.push('"initialState.images" must be an object')
    }
    if (typeof state.containers !== 'object' || state.containers === null) {
      errors.push('"initialState.containers" must be an object')
    }
    if (typeof state.volumes !== 'object' || state.volumes === null) {
      errors.push('"initialState.volumes" must be an object')
    }
    if (typeof state.networks !== 'object' || state.networks === null) {
      errors.push('"initialState.networks" must be an object')
    }
  }

  if (!Array.isArray(level.objectives) || level.objectives.length === 0) {
    errors.push('"objectives" must be a non-empty array')
  } else {
    level.objectives.forEach((obj, index) => {
      if (typeof obj !== 'object' || obj === null) {
        errors.push(`"objectives[${index}]" is not an object`)
        return
      }
      const objective = obj as Record<string, unknown>
      if (typeof objective.description !== 'string') {
        errors.push(`"objectives[${index}].description" must be a string`)
      }
      if (typeof objective.check !== 'object' || objective.check === null) {
        errors.push(`"objectives[${index}].check" must be an object`)
      } else {
        const check = objective.check as Record<string, unknown>
        if (typeof check.type !== 'string' || !VALID_CHECK_TYPES.has(check.type)) {
          errors.push(`"objectives[${index}].check.type" is invalid`)
        }
      }
    })
  }

  if (!Array.isArray(level.hints)) {
    errors.push('"hints" must be an array')
  }
  if (level.maxCommands !== undefined && typeof level.maxCommands !== 'number') {
    errors.push('"maxCommands" must be a number when present')
  }
  if (level.composeServices !== undefined && !Array.isArray(level.composeServices)) {
    errors.push('"composeServices" must be an array when present')
  }

  return errors
}

export function validateLevel(data: unknown): Level {
  const errors = collectLevelErrors(data)
  if (errors.length === 0) return data as Level

  const id =
    typeof data === 'object' && data !== null && typeof (data as Record<string, unknown>).id === 'string'
      ? (data as Record<string, unknown>).id
      : '<unknown>'

  const message = `Invalid level "${id}": ${errors.join('; ')}`
  console.error(message)
  throw new Error(message)
}
