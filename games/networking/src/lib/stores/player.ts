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

const STORAGE_KEY = 'oh-my-networking-save'

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: { digsRun: 0, pingsRun: 0, fwRulesChanged: 0 },
  hasSeenOnboarding: false,
}

export const playerSave = writable<PlayerSave>(defaultSave)

function mergeMinOptional(next: number | undefined, prev: number | undefined): number | undefined {
  if (next === undefined) return prev
  if (prev === undefined) return next
  return Math.min(next, prev)
}

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update(($p) => {
    const existing = $p.levels[levelId]
    const merged: LevelProgress = existing
      ? {
          completed: progress.completed || existing.completed,
          stars: Math.max(progress.stars, existing.stars),
          bestTime: mergeMinOptional(progress.bestTime, existing.bestTime),
          bestCommands: mergeMinOptional(progress.bestCommands, existing.bestCommands),
          hintsUsed: Math.min(progress.hintsUsed, existing.hintsUsed),
        }
      : progress

    const updatedLevels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(updatedLevels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function incrementDigsRun(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, digsRun: $p.stats.digsRun + 1 },
  }))
}

export function incrementPingsRun(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, pingsRun: $p.stats.pingsRun + 1 },
  }))
}

export function incrementFwRulesChanged(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, fwRulesChanged: $p.stats.fwRulesChanged + 1 },
  }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToLocalStorage()
}

export function saveToLocalStorage(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function loadFromLocalStorage(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return

  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted localStorage data, use defaults
  }
}
