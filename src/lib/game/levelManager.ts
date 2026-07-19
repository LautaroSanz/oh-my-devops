import type { CloudState, ParsedCommand } from '../engine/cloud'
import { estimateHourlyCost } from '../engine/cost'
import { evaluateIamAccess } from '../engine/iamPolicy'
import type { Level, LevelCategory, LevelProgress, ObjectiveCheck } from './objectives'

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
    case 'bucketStorageClass':
      return (state.buckets[check.name]?.storageClass ?? 'standard') === check.storageClass
    case 'costUnderBudget':
      return estimateHourlyCost(state) <= check.maxHourlyCost
    case 'autoscaleCurrentInstances':
      return state.autoscale?.currentInstances === check.count
    case 'iamAccessCheck':
      return evaluateIamAccess(state, check.principal, check.action) === check.expected
    case 'resourceTagged': {
      const resource = check.kind === 'instance' ? state.instances[check.name] : state.buckets[check.name]
      return resource?.tags?.[check.key] === check.value
    }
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

function areCategoryComplete(
  category: LevelCategory,
  progress: Record<string, LevelProgress>,
  levels: Level[],
): boolean {
  const inCategory = levels.filter((l) => l.category === category)
  return inCategory.length > 0 && inCategory.every((l) => progress[l.id]?.completed === true)
}

export function areBasicsComplete(progress: Record<string, LevelProgress>, levels: Level[]): boolean {
  return areCategoryComplete('basics', progress, levels)
}

export function areChallengesComplete(progress: Record<string, LevelProgress>, levels: Level[]): boolean {
  return areCategoryComplete('challenges', progress, levels)
}

export function isLevelUnlocked(
  level: Level,
  levels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (level.category === 'basics') return true
  if (level.category === 'challenges') return areBasicsComplete(progress, levels)
  return areChallengesComplete(progress, levels)
}
