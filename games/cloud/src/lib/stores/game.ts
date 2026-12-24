import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/cloud'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives, getAllLevels } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { checkAchievements } from '../gamification/achievements'
import { cloudState, resetCloudState } from './cloud'
import {
  playerSave,
  updateLevelProgress,
  setAchievements,
  saveToStorage,
  recordInstanceCreated,
  recordInstanceStopped,
  recordIamGrantIssued,
  recordAutoscaleConfigured,
} from './player'

export type GameScreen = 'select' | 'game'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  commandCount: number
  hintsUsed: number
  objectiveResults: boolean[]
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  commandCount: 0,
  hintsUsed: 0,
  objectiveResults: [],
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetCloudState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

function recordVerbStat(verb: ParsedCommand['verb']): void {
  switch (verb) {
    case 'instance-create':
      recordInstanceCreated()
      break
    case 'instance-stop':
      recordInstanceStopped()
      break
    case 'iam-grant':
      recordIamGrantIssued()
      break
    case 'autoscale-set':
      recordAutoscaleConfigured()
      break
  }
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(cloudState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(cloudState)
  const result = applyCommand(state, cmd)
  cloudState.set(result.state)

  if (!result.error) {
    recordVerbStat(cmd.verb)
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, commandCount: g.commandCount + 1, objectiveResults }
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
  if (!$g.currentLevel) return null
  if ($g.objectiveResults.length === 0 || !$g.objectiveResults.every(Boolean)) return null

  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount)

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
  })

  const earned = checkAchievements(get(playerSave).levels, get(playerSave).stats, getAllLevels().length)
  setAchievements(earned)

  saveToStorage()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
