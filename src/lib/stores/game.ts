import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult } from '../engine/resources'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { calculateScore } from '../game/scoring'
import { clusterState, resetCluster } from './cluster'
import {
  updateLevelProgress,
  saveToFile,
  incrementApplyUsed,
  incrementPodsCreated,
  recordNamespaceUsed,
  recordMaxReplicas,
  incrementSandboxResources,
} from './player'
import { handleHelp } from '../engine/help'
import { countPods, countNamespaces, countSandboxResources, maxDeploymentReplicas } from '../gamification/stats'

export type GameScreen = 'menu' | 'game' | 'sandbox' | 'achievements' | 'settings' | 'onboarding'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  commandHistory: string[]
  commandCount: number
  hintsUsed: number
  hintsRevealed: number
  startTime: number
  objectiveResults: boolean[]
  completed: boolean
}

const initialGameState: GameState = {
  screen: 'menu',
  currentLevel: null,
  commandHistory: [],
  commandCount: 0,
  hintsUsed: 0,
  hintsRevealed: 0,
  startTime: 0,
  objectiveResults: [],
  completed: false,
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(gameState, ($g) =>
  $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetCluster(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
    startTime: Date.now(),
  })
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'help' || trimmed.startsWith('help ')) {
    return handleHelp(trimmed, get(clusterState))
  }
  if (trimmed === 'clear') {
    return { state: get(clusterState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const $g = get(gameState)
  const state = get(clusterState)
  const result = applyCommand(state, cmd, $g.currentLevel?.manifests ?? {})

  clusterState.set(result.state)

  if (cmd.verb === 'apply' && !result.error) {
    incrementApplyUsed()
  }

  const podsCreated = countPods(result.state) - countPods(state)
  if (podsCreated > 0) {
    incrementPodsCreated(podsCreated)
  }

  if (countNamespaces(result.state) > countNamespaces(state)) {
    recordNamespaceUsed()
  }

  if (cmd.verb === 'scale' && !result.error) {
    recordMaxReplicas(maxDeploymentReplicas(result.state))
  }

  if ($g.screen === 'sandbox') {
    const sandboxResourcesCreated = countSandboxResources(result.state) - countSandboxResources(state)
    if (sandboxResourcesCreated > 0) {
      incrementSandboxResources(sandboxResourcesCreated)
    }
  }

  gameState.update((g) => {
    const newHistory = [...g.commandHistory, input]
    const newCount = g.commandCount + 1
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state)
      : g.objectiveResults

    return {
      ...g,
      commandHistory: newHistory,
      commandCount: newCount,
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

export function getLevelResult(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || !$g.completed) return null

  const timeSeconds = Math.floor((Date.now() - $g.startTime) / 1000)
  return calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount, timeSeconds)
}

export function completeLevel(): { score: number; stars: number } | null {
  const $g = get(gameState)
  if (!$g.currentLevel || !$g.completed) return null

  const timeSeconds = Math.floor((Date.now() - $g.startTime) / 1000)
  const result = calculateScore($g.currentLevel, $g.hintsUsed, $g.commandCount, timeSeconds)
  const { timeLimit } = $g.currentLevel
  const underTimeLimit = timeLimit !== undefined && timeSeconds <= timeLimit

  updateLevelProgress($g.currentLevel.id, {
    completed: true,
    stars: result.stars,
    bestTime: timeSeconds,
    bestCommands: $g.commandCount,
    hintsUsed: $g.hintsUsed,
    underTimeLimit,
  })

  saveToFile()

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update(($g) => ({ ...$g, screen }))
}
