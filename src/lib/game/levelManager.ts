import type { LinuxState, ParsedCommand } from '../engine/filesystem'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: LinuxState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'cwdEquals':
      return state.cwd === check.path
    case 'commandRan':
      return ranCommands.some((cmd) => cmd.verb === check.verb)
    case 'processStatus': {
      const proc = state.processes[String(check.pid)]
      return proc?.status === check.status
    }
    case 'envVar':
      return state.env[check.name] === check.value
    case 'fileContentEquals':
      return state.filesystem[check.path]?.content === check.content
    case 'symlinkTarget': {
      const entry = state.filesystem[check.path]
      return entry?.type === 'symlink' && entry.linkTarget === check.target
    }
  }
}

export function checkAllObjectives(
  level: Level,
  state: LinuxState,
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
