import type { Level, LevelProgress } from './objectives'

const CHALLENGES_PREFIX = 'challenges-'
const BASICS_PREFIX = 'basics-'

export function isChallengeLevel(level: Level): boolean {
  return level.id.startsWith(CHALLENGES_PREFIX)
}

export function areAllBasicsComplete(
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  return isChallengeLevel(level) && !areAllBasicsComplete(allLevels, progress)
}
