import type { Level } from './objectives'

const BASE_SCORE = 100
const NO_HINTS_MULTIPLIER = 1.5
const UNDER_BUDGET_MULTIPLIER = 1.3

export function calculateScore(
  level: Level,
  hintsUsed: number,
  commandCount: number,
): { score: number; stars: number } {
  const noHints = hintsUsed === 0
  const underBudget = level.maxCommands !== undefined && commandCount <= level.maxCommands

  // Base star, plus one star per bonus condition earned (no hints, under budget).
  const stars = 1 + (noHints ? 1 : 0) + (underBudget ? 1 : 0)

  let multiplier = 1
  if (noHints) multiplier *= NO_HINTS_MULTIPLIER
  if (underBudget) multiplier *= UNDER_BUDGET_MULTIPLIER

  const score = Math.round(BASE_SCORE * multiplier)
  return { score, stars }
}
