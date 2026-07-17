import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/releases'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { helmState, resetHelmState } from './helm'
import { updateLevelProgress, recordCommandRun, saveToFile } from './player'

export type GameScreen = 'select' | 'game' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  commandCount: number
  hintsUsed: number
  hintsRevealed: number
  completed: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  commandCount: 0,
  hintsUsed: 0,
  hintsRevealed: 0,
  completed: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetHelmState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(helmState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(helmState)
  const result = applyCommand(state, cmd)
  helmState.set(result.state)

  if (!result.error) {
    recordCommandRun(cmd.verb)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return {
      ...g,
      ranCommands,
      objectiveResults,
      commandCount: g.commandCount + 1,
      completed: objectiveResults.length > 0 && objectiveResults.every(Boolean),
    }
  })

  return result
}

export function revealHint(): string | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.hintsRevealed >= $g.currentLevel.hints.length) return null

  const hint = $g.currentLevel.hints[$g.hintsRevealed]
  gameState.update((g) => ({
    ...g,
    hintsRevealed: g.hintsRevealed + 1,
    hintsUsed: g.hintsUsed + 1,
  }))

  return hint
}

export function completeLevel(): { stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || !$g.completed) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  saveToFile()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
