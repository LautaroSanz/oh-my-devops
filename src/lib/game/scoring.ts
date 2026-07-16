import type { Level } from './objectives'

const STARS_BASE = 1
const SCORE_PER_STAR = 100

/**
 * 1 star base. +1 for running within the level's maxCommands budget
 * (when defined). +1 for completing without using any hint. The two
 * bonuses are independent, so using a hint while still being efficient
 * caps out at 2 stars, and being over budget with no hints used also
 * caps out at 2 stars.
 */
export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  let stars = STARS_BASE

  const withinBudget = level.maxCommands !== undefined && commandCount <= level.maxCommands
  if (withinBudget) stars += 1

  const usedNoHints = hintsUsed === 0
  if (usedNoHints) stars += 1

  return { score: stars * SCORE_PER_STAR, stars }
}
