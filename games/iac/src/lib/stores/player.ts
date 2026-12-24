import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'
import { checkAchievements } from '../gamification/achievements'

export interface StreakState {
  current: number
  longest: number
  lastActiveDate: string | null
}

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
  streak: StreakState
}

const STORAGE_KEY = 'oh-my-iac-save'

function freshSave(): PlayerSave {
  return {
    levels: {},
    achievements: [],
    totalScore: 0,
    stats: {
      resourcesApplied: 0,
      driftsFixed: 0,
      importsUsed: 0,
      destroysUsed: 0,
    },
    hasSeenOnboarding: false,
    streak: { current: 0, longest: 0, lastActiveDate: null },
  }
}

export const playerSave = writable<PlayerSave>(freshSave())

export function resetPlayerSave(): void {
  playerSave.set(freshSave())
}

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update((p) => {
    const existing = p.levels[levelId]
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

    const levels = { ...p.levels, [levelId]: merged }
    const totalScore = Object.values(levels).reduce((sum, lp) => sum + lp.stars * 100, 0)

    return { ...p, levels, totalScore }
  })

  // A completed level counts as practising today — feed the daily streak.
  if (progress.completed) recordDailyActivity()
}

// Local calendar date as YYYY-MM-DD (streak is "did you practise today", so
// local time, not UTC).
function todayStr(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Whole days from `a` to `b` (YYYY-MM-DD). Math.round absorbs 23h/25h DST days.
function daysBetween(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00`).getTime()
  const db = new Date(`${b}T00:00:00`).getTime()
  return Math.round((db - da) / 86_400_000)
}

export function recordDailyActivity(now: Date = new Date()): void {
  const today = todayStr(now)
  playerSave.update((p) => {
    const last = p.streak.lastActiveDate
    if (last === today) return p // already counted today
    const current = last && daysBetween(last, today) === 1 ? p.streak.current + 1 : 1
    const longest = Math.max(p.streak.longest, current)
    return { ...p, streak: { current, longest, lastActiveDate: today } }
  })
  savePlayerSave()
}

export function incrementResourcesApplied(count: number): void {
  if (count <= 0) return
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, resourcesApplied: p.stats.resourcesApplied + count } }))
}

export function incrementDriftsFixed(count: number): void {
  if (count <= 0) return
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, driftsFixed: p.stats.driftsFixed + count } }))
}

export function incrementImportsUsed(): void {
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, importsUsed: p.stats.importsUsed + 1 } }))
}

export function incrementDestroysUsed(): void {
  playerSave.update((p) => ({ ...p, stats: { ...p.stats, destroysUsed: p.stats.destroysUsed + 1 } }))
}

export function refreshAchievements(totalLevels: number): void {
  playerSave.update((p) => ({ ...p, achievements: checkAchievements(p.levels, p.stats, totalLevels) }))
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update((p) => ({ ...p, hasSeenOnboarding: seen }))
  savePlayerSave()
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  const defaults = freshSave()
  return {
    ...defaults,
    ...parsed,
    stats: { ...defaults.stats, ...parsed.stats },
    streak: { ...defaults.streak, ...parsed.streak },
  }
}

export function savePlayerSave(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(get(playerSave)))
  } catch {
    // localStorage unavailable (private mode, quota exceeded, etc.) — ignore
  }
}

export function loadPlayerSave(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    playerSave.set(mergeWithDefaults(JSON.parse(raw)))
  } catch {
    // corrupted save data — keep defaults
  }
}
