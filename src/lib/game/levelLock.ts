import type { Level, LevelCategory, LevelProgress } from './objectives'

/** Maps a category to the single category that must be fully completed before
 *  it unlocks. A single binary gate per tier, not a per-level `unlocks` chain --
 *  matching the pattern already designed (if never wired up) for basics ->
 *  challenges, extended one tier further to challenges -> advanced. */
const GATE: Partial<Record<LevelCategory, LevelCategory>> = {
  challenges: 'basics',
  advanced: 'challenges',
}

export function isLevelLocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const requiredCategory = GATE[level.category]
  if (!requiredCategory) return false

  return !allLevels
    .filter((l) => l.category === requiredCategory)
    .every((l) => progress[l.id]?.completed === true)
}
