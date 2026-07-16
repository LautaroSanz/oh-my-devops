import type { MonitoringState, ParsedCommand } from '../engine/monitoring'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: MonitoringState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
    case 'alertStatus': {
      const rule = state.alerts[check.name]
      return rule?.status === check.status
    }
  }
}

export function checkAllObjectives(
  level: Level,
  state: MonitoringState,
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
