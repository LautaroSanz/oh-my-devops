import type { Level } from './objectives'

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { stars: number } {
  let stars = 1

  if (hintsUsed === 0) {
    stars = 2
  }

  if (hintsUsed === 0 && level.maxCommands !== undefined && commandCount <= level.maxCommands) {
    stars = 3
  }

  return { stars }
}
