import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-linux-save'
const STARS_SCORE_MULTIPLIER = 100

const defaultSave: PlayerSave = {
  levels: {},
  totalScore: 0,
  stats: {
    filesRead: 0,
    permissionsChanged: 0,
    processesKilled: 0,
    envVarsSet: 0,
  },
  hasSeenOnboarding: false,
}

export const playerSave = writable<PlayerSave>(defaultSave)

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update(($p) => {
    const existing = $p.levels[levelId]
    const merged: LevelProgress = existing
      ? {
          completed: progress.completed || existing.completed,
          stars: Math.max(progress.stars, existing.stars),
          bestCommands:
            progress.bestCommands !== undefined
              ? existing.bestCommands !== undefined
                ? Math.min(progress.bestCommands, existing.bestCommands)
                : progress.bestCommands
              : existing.bestCommands,
          hintsUsed: Math.min(progress.hintsUsed, existing.hintsUsed),
        }
      : progress

    const updatedLevels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(updatedLevels).reduce(
      (sum, lp) => sum + lp.stars * STARS_SCORE_MULTIPLIER,
      0,
    )

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function incrementFilesRead(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, filesRead: $p.stats.filesRead + 1 },
  }))
}

export function incrementPermissionsChanged(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, permissionsChanged: $p.stats.permissionsChanged + 1 },
  }))
}

export function incrementProcessesKilled(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, processesKilled: $p.stats.processesKilled + 1 },
  }))
}

export function incrementEnvVarsSet(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, envVarsSet: $p.stats.envVarsSet + 1 },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToStorage()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function saveToStorage(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

export function loadFromStorage(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return

  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted localStorage data, use defaults
  }
}
