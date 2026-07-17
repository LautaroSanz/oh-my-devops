import { describe, it, expect } from 'vitest'
import { getAllLevels, checkAllObjectives } from './levelManager'
import { applyCommand } from '../engine/simulator'
import { parseCommand } from '../engine/parser'
import type { ClusterState } from '../engine/resources'
import type { Level } from './objectives'

// ---------------------------------------------------------------------------
// This suite plays every shipped level's own hints through the real engine
// (parseCommand + applyCommand) starting from that level's initialState, and
// asserts every objective ends up satisfied.
//
// Hand-built synthetic-state tests (levelManager.test.ts, achievements.test.ts)
// exercise checkObjective/checkAchievements in isolation, but nothing else
// loads the actual level JSON (src/levels/**/*.json) and drives it end to
// end — that gap is exactly how levels whose documented hints don't satisfy
// their own objectives (e.g. a delete hint for a resource type the engine
// doesn't support deleting) can ship with a fully green test suite.
// ---------------------------------------------------------------------------

const EXPECTED_LEVEL_COUNT = 30

/**
 * Hints mix plain-English guidance ("Use kubectl scale to change the number
 * of replicas") with literal, runnable commands ("kubectl scale deployment
 * web --replicas=3"), and sometimes embed the runnable command after a short
 * lead-in ("Then delete the bad one: kubectl delete pod broken"). Extract
 * only the latter:
 *   - a hint that IS a command starts with "kubectl " once trimmed
 *   - a hint that CONTAINS a command has it introduced by ": kubectl "
 * Anything else (no "kubectl" at all, or a "Use kubectl ..." description
 * with no lead-in colon) is prose, not a command, and is skipped.
 */
function extractCommand(hint: string): string | null {
  const trimmed = hint.trim()
  if (trimmed.startsWith('kubectl ')) return trimmed

  const marker = ': kubectl '
  const idx = trimmed.indexOf(marker)
  if (idx === -1) return null
  return trimmed.slice(idx + 2)
}

function commandsFromHints(level: Level): string[] {
  return level.hints
    .map(extractCommand)
    .filter((cmd): cmd is string => cmd !== null)
}

function runHintedCommands(level: Level): { finalState: ClusterState; errors: string[] } {
  const commands = commandsFromHints(level)
  const errors: string[] = []
  let state: ClusterState = level.initialState

  for (const commandText of commands) {
    const parsed = parseCommand(commandText)
    if (!parsed) {
      errors.push(`could not parse hinted command "${commandText}"`)
      continue
    }

    const result = applyCommand(state, parsed, level.manifests ?? {})
    if (result.error) {
      errors.push(`"${commandText}" returned an error: ${result.output}`)
    }
    state = result.state
  }

  return { finalState: state, errors }
}

describe('level solvability — hints satisfy each shipped level\'s own objectives', () => {
  const levels = getAllLevels()

  it(`registers all ${EXPECTED_LEVEL_COUNT} shipped levels`, () => {
    expect(levels.length).toBe(EXPECTED_LEVEL_COUNT)
  })

  it('every level has at least one extractable hinted command', () => {
    for (const level of levels) {
      expect(commandsFromHints(level).length, `level "${level.id}" has no runnable hints`).toBeGreaterThan(0)
    }
  })

  for (const level of levels) {
    it(`${level.id}: following the hinted kubectl commands completes all objectives`, () => {
      const { finalState, errors } = runHintedCommands(level)

      expect(errors, `level "${level.id}" hit errors while following its own hints`).toEqual([])

      const results = checkAllObjectives(level, finalState)
      level.objectives.forEach((objective, i) => {
        expect(
          results[i],
          `level "${level.id}" objective "${objective.description}" was not satisfied after following its own hints`,
        ).toBe(true)
      })
    })
  }
})
