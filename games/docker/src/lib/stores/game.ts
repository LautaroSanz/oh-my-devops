import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/resources'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { dockerState, resetDockerState } from './docker'
import { updateLevelProgress, incrementStat, saveProgress } from './player'
import type { PlayerStats } from '../gamification/achievements'

export type GameScreen = 'select' | 'game' | 'onboarding' | 'achievements'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  commandCount: number
  hintsUsed: number
  hintsRevealed: number
  objectiveResults: boolean[]
  completed: boolean
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  commandCount: 0,
  hintsUsed: 0,
  hintsRevealed: 0,
  objectiveResults: [],
  completed: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetDockerState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

// Maps a successful command's verb to the PlayerStats field it feeds —
// mirrors oh-my-kube's `incrementApplyUsed()` call for successful `apply`,
// generalized to 4 stats instead of 1.
const STAT_BY_VERB: Partial<Record<ParsedCommand['verb'], keyof PlayerStats>> = {
  run: 'containersRun',
  build: 'imagesBuilt',
  composeUp: 'composeUpCount',
  volumeCreate: 'volumesCreated',
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(dockerState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const $g = get(gameState)
  const state = get(dockerState)
  const result = applyCommand(state, cmd, $g.currentLevel?.composeServices ?? [])
  dockerState.set(result.state)

  if (!result.error) {
    const statKey = STAT_BY_VERB[cmd.verb]
    if (statKey) incrementStat(statKey)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return {
      ...g,
      ranCommands,
      commandCount: g.commandCount + 1,
      objectiveResults,
      completed: objectiveResults.every(Boolean),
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

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || !$g.completed) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  saveProgress()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
