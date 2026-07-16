import type { DockerState, ParsedCommand } from '../engine/resources'
import type { Level, ObjectiveCheck } from './objectives'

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
