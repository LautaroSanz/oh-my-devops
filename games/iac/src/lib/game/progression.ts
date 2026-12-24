import type { Level, LevelProgress } from './objectives'

const BASICS_PREFIX = 'basics'
const CHALLENGES_PREFIX = 'challenges'
const ADVANCED_PREFIX = 'advanced'

export function isLevelUnlocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (level.id.startsWith(ADVANCED_PREFIX)) {
    const challenges = allLevels.filter((l) => l.id.startsWith(CHALLENGES_PREFIX))
    return challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)
  }

  if (level.id.startsWith(CHALLENGES_PREFIX)) {
    const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
    return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
  }

  return true
}
