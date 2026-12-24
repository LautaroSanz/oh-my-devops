import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-cloud-save'

const defaultStats: PlayerStats = {
  instancesCreated: 0,
  instancesStopped: 0,
  iamGrantsIssued: 0,
  autoscaleConfigured: 0,
}

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { ...defaultStats },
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
    const totalScore = Object.values(updatedLevels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function recordInstanceCreated(): void {
  playerSave.update(($p) => ({ ...$p, stats: { ...$p.stats, instancesCreated: $p.stats.instancesCreated + 1 } }))
}

export function recordInstanceStopped(): void {
  playerSave.update(($p) => ({ ...$p, stats: { ...$p.stats, instancesStopped: $p.stats.instancesStopped + 1 } }))
}

export function recordIamGrantIssued(): void {
  playerSave.update(($p) => ({ ...$p, stats: { ...$p.stats, iamGrantsIssued: $p.stats.iamGrantsIssued + 1 } }))
}

export function recordAutoscaleConfigured(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, autoscaleConfigured: $p.stats.autoscaleConfigured + 1 },
  }))
}

export function setAchievements(ids: string[]): void {
  playerSave.update(($p) => ({ ...$p, achievements: ids }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToStorage()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultStats, ...parsed.stats },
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
    // corrupted localStorage data, keep current in-memory defaults
  }
}
