import type { CloudState, ParsedCommand } from '../engine/cloud'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: CloudState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'instanceStatus': {
      const instance = state.instances[check.name]
      return instance?.status === check.status
    }
    case 'iamGrantExists':
      return state.iamGrants.some((g) => g.principal === check.principal && g.role === check.role)
    case 'autoscaleConfig':
      return state.autoscale !== null && state.autoscale.min === check.min && state.autoscale.max === check.max
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: CloudState,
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
