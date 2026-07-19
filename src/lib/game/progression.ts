import type { Level, LevelProgress } from './objectives'

export function areBasicsComplete(
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  const basics = allLevels.filter((l) => l.category === 'basics')
  return basics.length > 0 && basics.every((l) => levels[l.id]?.completed === true)
}

export function areChallengesComplete(
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  const challenges = allLevels.filter((l) => l.category === 'challenges')
  return challenges.length > 0 && challenges.every((l) => levels[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  if (level.category === 'challenges') return !areBasicsComplete(levels, allLevels)
  if (level.category === 'advanced') return !areChallengesComplete(levels, allLevels)
  return false
}
