import type { PipelineState, ParsedCommand } from '../engine/resources'
import type { Level, LevelProgress, ObjectiveCheck } from './objectives'
import { assertValidLevel } from './levelValidation'

export function checkObjective(
  check: ObjectiveCheck,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'stageStatus': {
      const stage = state.stages.find((s) => s.name === check.stage)
      return stage?.status === check.status
    }
    case 'pipelineSucceeded':
      return state.stages.length > 0 && state.stages.every((s) => s.status === 'success')
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.stage || cmd.stage === check.stage),
      )
    case 'artifactExists':
      return state.artifacts?.[check.artifact] === true
  }
}

export function checkAllObjectives(
  level: Level,
  state: PipelineState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: unknown, sourceLabel = 'level'): void {
  const validated = assertValidLevel(level, sourceLabel)
  LEVEL_REGISTRY[validated.id] = validated
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}

export function areAllBasicsComplete(
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const basics = levels.filter((l) => l.category === 'basics')
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function areAllChallengesComplete(
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const challenges = levels.filter((l) => l.category === 'challenges')
  return challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)
}

export function isLevelUnlocked(
  level: Level,
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (level.category === 'challenges') return areAllBasicsComplete(levels, progress)
  if (level.category === 'advanced') return areAllChallengesComplete(levels, progress)
  return true
}
