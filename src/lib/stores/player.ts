import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { HelmVerb } from '../engine/releases'
import type { PlayerStats } from '../gamification/achievements'

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
}

const STORAGE_KEY = 'oh-my-helm-save'

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: {
    installsRun: 0,
    upgradesRun: 0,
    rollbacksRun: 0,
    uninstallsRun: 0,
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
    const totalScore = Object.values(updatedLevels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...$p, levels: updatedLevels, totalScore }
  })
}

export function recordCommandRun(verb: HelmVerb): void {
  playerSave.update(($p) => {
    switch (verb) {
      case 'install':
        return { ...$p, stats: { ...$p.stats, installsRun: $p.stats.installsRun + 1 } }
      case 'upgrade':
        return { ...$p, stats: { ...$p.stats, upgradesRun: $p.stats.upgradesRun + 1 } }
      case 'rollback':
        return { ...$p, stats: { ...$p.stats, rollbacksRun: $p.stats.rollbacksRun + 1 } }
      case 'uninstall':
        return { ...$p, stats: { ...$p.stats, uninstallsRun: $p.stats.uninstallsRun + 1 } }
      default:
        return $p
    }
  })
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToFile()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
    levels: parsed.levels ?? defaultSave.levels,
    achievements: parsed.achievements ?? defaultSave.achievements,
  }
}

export function saveToFile(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
}

export function loadFromFile(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return
  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data — keep the defaults already in the store
  }
}
