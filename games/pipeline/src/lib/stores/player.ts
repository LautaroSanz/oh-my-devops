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

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { pipelinesTriggered: 0, approvalsGranted: 0, retriesUsed: 0, cancelsUsed: 0 },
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

export function incrementPipelinesTriggered(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, pipelinesTriggered: $p.stats.pipelinesTriggered + 1 },
  }))
}

export function incrementApprovalsGranted(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, approvalsGranted: $p.stats.approvalsGranted + 1 },
  }))
}

export function incrementRetriesUsed(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, retriesUsed: $p.stats.retriesUsed + 1 },
  }))
}

export function incrementCancelsUsed(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, cancelsUsed: $p.stats.cancelsUsed + 1 },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveProgress()
}

const STORAGE_KEY = 'oh-my-pipeline-save'

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function saveProgress(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

export function loadProgress(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return
  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data — keep whatever is currently in the store
  }
}
