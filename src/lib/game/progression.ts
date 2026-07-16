import type { Level, LevelProgress } from './objectives'

const CHALLENGES_PREFIX = 'challenges'
const BASICS_PREFIX = 'basics'

export function isLevelUnlocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (!level.id.startsWith(CHALLENGES_PREFIX)) return true

  const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}
