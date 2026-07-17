import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'
import { checkAchievements } from '../gamification/achievements'
import { getAllLevels } from '../game/levelManager'

const SAVE_KEY = 'oh-my-monitoring-save'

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
  stats: {
    alertsCreated: 0,
    alertsAcked: 0,
    metricsChecked: 0,
  },
  hasSeenOnboarding: false,
}

export const playerSave = writable<PlayerSave>(defaultSave)

function withRecomputedAchievements(save: PlayerSave): PlayerSave {
  const totalLevels = getAllLevels().length
  const achievements = checkAchievements(save.levels, save.stats, totalLevels)
  return { ...save, achievements }
}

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

    const levels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(levels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return withRecomputedAchievements({ ...$p, levels, totalScore })
  })
  saveProgress()
}

export function incrementAlertsCreated(): void {
  playerSave.update(($p) =>
    withRecomputedAchievements({ ...$p, stats: { ...$p.stats, alertsCreated: $p.stats.alertsCreated + 1 } }),
  )
  saveProgress()
}

export function incrementAlertsAcked(): void {
  playerSave.update(($p) =>
    withRecomputedAchievements({ ...$p, stats: { ...$p.stats, alertsAcked: $p.stats.alertsAcked + 1 } }),
  )
  saveProgress()
}

export function incrementMetricsChecked(): void {
  playerSave.update(($p) =>
    withRecomputedAchievements({ ...$p, stats: { ...$p.stats, metricsChecked: $p.stats.metricsChecked + 1 } }),
  )
  saveProgress()
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveProgress()
}

export function saveProgress(): void {
  localStorage.setItem(SAVE_KEY, JSON.stringify(get(playerSave)))
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
  }
}

export function loadProgress(): void {
  const raw = localStorage.getItem(SAVE_KEY)
  if (!raw) return

  try {
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data, keep defaults
  }
}
