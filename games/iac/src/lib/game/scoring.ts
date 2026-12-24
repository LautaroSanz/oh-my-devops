import type { Level } from './objectives'

const BASE_SCORE = 100

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = 1

  if (hintsUsed === 0) {
    stars = 2
  }

  if (hintsUsed === 0 && level.maxCommands !== undefined && commandCount <= level.maxCommands) {
    stars = 3
  }

  return { score: stars * BASE_SCORE, stars }
}
