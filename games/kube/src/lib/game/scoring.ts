import type { Level } from './objectives'

const BASE_SCORE = 100

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
  timeSeconds: number,
): { score: number; stars: number } {
  let stars = 1
  let multiplier = 1

  if (hintsUsed === 0) {
    stars = 2
    multiplier *= 1.5
  }

  if (level.maxCommands && commandCount <= level.maxCommands) {
    if (hintsUsed === 0) stars = 3
    multiplier *= 1.3
  }

  if (level.timeLimit && timeSeconds <= level.timeLimit) {
    multiplier *= 1.2
  }

  const difficultyBonus = level.difficulty * 50
  const score = Math.round((BASE_SCORE + difficultyBonus) * multiplier)

  return { score, stars }
}
