import type { Level } from './objectives'

const BASE_SCORE = 100
const NO_HINTS_MULTIPLIER = 1.5
const UNDER_MAX_COMMANDS_MULTIPLIER = 1.3

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = 1
  let multiplier = 1

  const noHintsUsed = hintsUsed === 0
  if (noHintsUsed) {
    stars = 2
    multiplier *= NO_HINTS_MULTIPLIER
  }

  const withinCommandBudget = level.maxCommands !== undefined && commandCount <= level.maxCommands
  if (withinCommandBudget) {
    if (noHintsUsed) stars = 3
    multiplier *= UNDER_MAX_COMMANDS_MULTIPLIER
  }

  const score = Math.round(BASE_SCORE * multiplier)
  return { score, stars }
}
