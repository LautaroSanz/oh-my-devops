import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand, LinuxVerb } from '../engine/filesystem'
import { parseCommandLine } from '../engine/parser'
import { applyCommandLine } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { linuxState, resetLinuxState } from './linux'
import {
  updateLevelProgress,
  saveToStorage,
  incrementFilesRead,
  incrementPermissionsChanged,
  incrementProcessesKilled,
  incrementEnvVarsSet,
} from './player'

export type GameScreen = 'select' | 'game'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
  commandCount: number
  hintsUsed: number
  resultShown: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
  commandCount: 0,
  hintsUsed: 0,
  resultShown: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetLinuxState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

const STAT_INCREMENTERS: Partial<Record<LinuxVerb, () => void>> = {
  cat: incrementFilesRead,
  chmod: incrementPermissionsChanged,
  kill: incrementProcessesKilled,
  export: incrementEnvVarsSet,
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(linuxState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const line = parseCommandLine(input)
  if (!line) return null

  const state = get(linuxState)
  const result = applyCommandLine(state, line)
  linuxState.set(result.state)

  if (!result.error) {
    for (const stage of line.stages) {
      STAT_INCREMENTERS[stage.verb]?.()
    }
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, ...line.stages]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, objectiveResults, commandCount: g.commandCount + 1 }
  })

  return result
}

export function revealHint(): string | null {
  const $g = get(gameState)
  if (!$g.currentLevel) return null
  if ($g.hintsUsed >= $g.currentLevel.hints.length) return null

  const hint = $g.currentLevel.hints[$g.hintsUsed]
  gameState.update((g) => ({ ...g, hintsUsed: g.hintsUsed + 1 }))
  return hint
}

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || $g.resultShown) return null
  if ($g.objectiveResults.length === 0 || !$g.objectiveResults.every(Boolean)) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  saveToStorage()
  gameState.update((g) => ({ ...g, resultShown: true }))

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
