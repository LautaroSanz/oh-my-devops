import type { GitState, ParsedCommand } from '../engine/repo'
import type { Level, ObjectiveCheck } from './objectives'
import { assertValidLevel } from './levelValidation'

export function checkObjective(
  check: ObjectiveCheck,
  state: GitState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'fileStatus':
      return state.files[check.path] === check.status
    case 'branchExists':
      return state.branches[check.name] !== undefined
    case 'currentBranch':
      return state.currentBranch === check.name
    case 'branchHead':
      return state.branches[check.name] === check.commitId
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
    case 'tagExists':
      return state.tags?.[check.name] !== undefined
    case 'tagPoints':
      return state.tags?.[check.name]?.commitId === check.commitId
    case 'remoteBranchHead':
      return state.remotes?.[check.remote]?.[check.branch] === check.commitId
  }
}

export function checkAllObjectives(
  level: Level,
  state: GitState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(raw: unknown): void {
  const level = assertValidLevel(raw)
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}
