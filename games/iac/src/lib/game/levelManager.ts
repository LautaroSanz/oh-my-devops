import type { IacState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: IacState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'resourceStatus': {
      const resource = state.resources[check.name]
      return resource?.status === check.status
    }
    case 'allSynced': {
      const resources = Object.values(state.resources)
      const managed = resources.filter((r) => r.status !== 'unmanaged')
      return managed.length > 0 && managed.every((r) => r.status === 'applied')
    }
    case 'resourceNotExists':
      return !(check.name in state.resources)
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
    case 'variableEquals':
      return state.variables?.[check.name]?.value === check.value
    case 'moduleSynced': {
      const inModule = Object.values(state.resources).filter((r) => r.module === check.module)
      return inModule.length > 0 && inModule.every((r) => r.status === 'applied')
    }
    case 'workspaceIs':
      return (state.currentWorkspace ?? 'default') === check.name
  }
}

export function checkAllObjectives(
  level: Level,
  state: IacState,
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
