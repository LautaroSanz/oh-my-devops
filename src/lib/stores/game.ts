import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, IacState, ParsedCommand } from '../engine/resources'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives, getAllLevels } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import {
  updateLevelProgress,
  savePlayerSave,
  incrementResourcesApplied,
  incrementDriftsFixed,
  incrementImportsUsed,
  incrementDestroysUsed,
  refreshAchievements,
} from './player'
import { iacState, resetIacState } from './iac'

export type GameScreen = 'select' | 'game' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  commandCount: number
  hintsRevealed: number
  resultSaved: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  commandCount: 0,
  hintsRevealed: 0,
  resultSaved: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetIacState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

function trackStatsForCommand(cmd: ParsedCommand, before: IacState, result: CommandResult): void {
  if (cmd.verb === 'apply') {
    let applied = 0
    let driftsFixed = 0
    for (const [key, prior] of Object.entries(before.resources)) {
      const after = result.state.resources[key]
      if (after?.status === 'applied' && prior.status === 'planned') applied++
      if (after?.status === 'applied' && prior.status === 'drifted') driftsFixed++
    }
    incrementResourcesApplied(applied)
    incrementDriftsFixed(driftsFixed)
  } else if (cmd.verb === 'import') {
    incrementImportsUsed()
  } else if (cmd.verb === 'destroy') {
    incrementDestroysUsed()
  }
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(iacState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(iacState)
  const result = applyCommand(state, cmd)
  iacState.set(result.state)

  if (!result.error) {
    trackStatsForCommand(cmd, state, result)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, objectiveResults, commandCount: g.commandCount + 1 }
  })

  return result
}

export function revealHint(): string | null {
  const g = get(gameState)
  if (!g.currentLevel) return null
  if (g.hintsRevealed >= g.currentLevel.hints.length) return null

  const hint = g.currentLevel.hints[g.hintsRevealed]
  gameState.update((s) => ({ ...s, hintsRevealed: s.hintsRevealed + 1 }))
  return hint
}

export function completeLevel(): { score: number; stars: number } | null {
  const g = get(gameState)
  if (!g.currentLevel || g.resultSaved || !get(isLevelComplete)) return null

  const result = calculateScore(g.currentLevel, g.hintsRevealed, g.commandCount)

  updateLevelProgress(g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: g.commandCount,
    hintsUsed: g.hintsRevealed,
  })

  refreshAchievements(getAllLevels().length)
  savePlayerSave()

  gameState.update((s) => ({ ...s, resultSaved: true }))

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
