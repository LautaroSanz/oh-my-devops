import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'

export type ClusterViewMode = 'formal' | 'sketch' | 'topology'

export interface PlayerSettings {
  theme: 'dark' | 'light'
  fontSize: number
  locale: 'en' | 'es'
  learningMode: boolean
  clusterView: ClusterViewMode
}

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
  settings: PlayerSettings
  hasSeenOnboarding: boolean
  seenConcepts: string[]
  seenTutorials: string[]
  streak: StreakState
}

const defaultSave: PlayerSave = {
  levels: {},
  achievements: [],
  totalScore: 0,
  stats: {
    totalPodsCreated: 0,
    totalNamespacesUsed: 0,
    maxReplicasScaled: 0,
    totalApplyUsed: 0,
    totalSandboxResources: 0,
  },
  settings: { theme: 'dark', fontSize: 14, locale: 'en', learningMode: true, clusterView: 'topology' as const },
  hasSeenOnboarding: false,
  seenConcepts: [],
  seenTutorials: [],
  streak: { current: 0, longest: 0, lastActiveDate: null },
}

export const playerSave = writable<PlayerSave>(defaultSave)

export function updateLevelProgress(levelId: string, progress: LevelProgress): void {
  playerSave.update(($p) => {
    const existing = $p.levels[levelId]
    const merged: LevelProgress = existing
      ? {
          completed: progress.completed || existing.completed,
          stars: Math.max(progress.stars, existing.stars),
          bestTime:
            progress.bestTime !== undefined
              ? existing.bestTime !== undefined
                ? Math.min(progress.bestTime, existing.bestTime)
                : progress.bestTime
              : existing.bestTime,
          bestCommands:
            progress.bestCommands !== undefined
              ? existing.bestCommands !== undefined
                ? Math.min(progress.bestCommands, existing.bestCommands)
                : progress.bestCommands
              : existing.bestCommands,
          hintsUsed: Math.min(progress.hintsUsed, existing.hintsUsed),
          underTimeLimit: Boolean(progress.underTimeLimit || existing.underTimeLimit),
        }
      : progress

    const updatedLevels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(updatedLevels).reduce(
      (sum, lp) => sum + lp.stars * 100,
      0,
    )

    return { ...$p, levels: updatedLevels, totalScore }
  })

  // A completed level counts as practising today — feed the daily streak.
  if (progress.completed) recordDailyActivity()
}

// Local calendar date as YYYY-MM-DD (streak is about "did you practise today",
// so local time, not UTC, is what the player expects).
function todayStr(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Whole days from `a` to `b` (both YYYY-MM-DD). Math.round absorbs the 23h/25h
// days at DST boundaries so consecutive calendar days always read as 1.
function daysBetween(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00`).getTime()
  const db = new Date(`${b}T00:00:00`).getTime()
  return Math.round((db - da) / 86_400_000)
}

export function recordDailyActivity(now: Date = new Date()): void {
  const today = todayStr(now)
  playerSave.update(($p) => {
    const last = $p.streak.lastActiveDate
    if (last === today) return $p // already counted today
    const current = last && daysBetween(last, today) === 1 ? $p.streak.current + 1 : 1
    const longest = Math.max($p.streak.longest, current)
    return { ...$p, streak: { current, longest, lastActiveDate: today } }
  })
  saveToFile()
}

export function incrementApplyUsed(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, totalApplyUsed: $p.stats.totalApplyUsed + 1 },
  }))
}

export function incrementPodsCreated(count: number): void {
  if (count <= 0) return
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, totalPodsCreated: $p.stats.totalPodsCreated + count },
  }))
}

export function recordNamespaceUsed(): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, totalNamespacesUsed: $p.stats.totalNamespacesUsed + 1 },
  }))
}

export function recordMaxReplicas(replicas: number): void {
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, maxReplicasScaled: Math.max($p.stats.maxReplicasScaled, replicas) },
  }))
}

export function incrementSandboxResources(count: number): void {
  if (count <= 0) return
  playerSave.update(($p) => ({
    ...$p,
    stats: { ...$p.stats, totalSandboxResources: $p.stats.totalSandboxResources + count },
  }))
}

export function setLearningMode(enabled: boolean): void {
  playerSave.update(($p) => ({
    ...$p,
    settings: { ...$p.settings, learningMode: enabled },
  }))
  saveToFile()
}

export function setClusterView(mode: ClusterViewMode): void {
  playerSave.update(($p) => ({
    ...$p,
    settings: { ...$p.settings, clusterView: mode },
  }))
  saveToFile()
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToFile()
}

export function markConceptsSeen(ids: string[]): void {
  playerSave.update(($p) => ({
    ...$p,
    seenConcepts: [...new Set([...$p.seenConcepts, ...ids])],
  }))
  saveToFile()
}

export function markTutorialSeen(levelId: string): void {
  playerSave.update(($p) => ({
    ...$p,
    seenTutorials: [...new Set([...$p.seenTutorials, levelId])],
  }))
  saveToFile()
}

export async function saveToFile(): Promise<void> {
  try {
    const { writeTextFile, BaseDirectory } = await import('@tauri-apps/plugin-fs')
    const data = JSON.stringify(get(playerSave), null, 2)
    await writeTextFile('oh-my-kube-save.json', data, { baseDir: BaseDirectory.AppData })
  } catch {
    localStorage.setItem('oh-my-kube-save', JSON.stringify(get(playerSave)))
  }
}

// ---------------------------------------------------------------------------
// Save validation
//
// Parsed save data is untrusted input: it may come from a hand-edited file,
// a corrupted write, or a stale schema from a previous app version. Every
// field is checked at runtime before it is allowed into the live store —
// anything with the wrong shape falls back to the default rather than being
// spread in unchecked (e.g. a `"levels": null` payload would otherwise
// overwrite the default `{}` and crash the next `Object.entries(progress)`
// call in level-unlock / achievement checks).
// ---------------------------------------------------------------------------

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidLevelProgress(value: unknown): value is LevelProgress {
  if (!isPlainObject(value)) return false
  const { completed, stars, hintsUsed, bestTime, bestCommands, underTimeLimit } = value
  if (typeof completed !== 'boolean') return false
  if (typeof stars !== 'number') return false
  if (typeof hintsUsed !== 'number') return false
  if (bestTime !== undefined && typeof bestTime !== 'number') return false
  if (bestCommands !== undefined && typeof bestCommands !== 'number') return false
  if (underTimeLimit !== undefined && typeof underTimeLimit !== 'boolean') return false
  return true
}

function sanitizeLevels(value: unknown): Record<string, LevelProgress> {
  if (!isPlainObject(value)) return {}

  const result: Record<string, LevelProgress> = {}
  for (const [id, entry] of Object.entries(value)) {
    if (isValidLevelProgress(entry)) result[id] = entry
  }
  return result
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function sanitizeStats(value: unknown, fallback: PlayerStats): PlayerStats {
  const source = isPlainObject(value) ? value : {}
  const numberOr = (key: keyof PlayerStats): number =>
    typeof source[key] === 'number' ? (source[key] as number) : fallback[key]

  return {
    totalPodsCreated: numberOr('totalPodsCreated'),
    totalNamespacesUsed: numberOr('totalNamespacesUsed'),
    maxReplicasScaled: numberOr('maxReplicasScaled'),
    totalApplyUsed: numberOr('totalApplyUsed'),
    totalSandboxResources: numberOr('totalSandboxResources'),
  }
}

function sanitizeSettings(value: unknown, fallback: PlayerSettings): PlayerSettings {
  const source = isPlainObject(value) ? value : {}

  return {
    theme: source.theme === 'dark' || source.theme === 'light' ? source.theme : fallback.theme,
    fontSize: typeof source.fontSize === 'number' ? source.fontSize : fallback.fontSize,
    locale: source.locale === 'en' || source.locale === 'es' ? source.locale : fallback.locale,
    learningMode:
      typeof source.learningMode === 'boolean' ? source.learningMode : fallback.learningMode,
    clusterView:
      source.clusterView === 'formal' ||
      source.clusterView === 'sketch' ||
      source.clusterView === 'topology'
        ? source.clusterView
        : fallback.clusterView,
  }
}

function sanitizeStreak(value: unknown, fallback: StreakState): StreakState {
  const source = isPlainObject(value) ? value : {}
  const numberOr = (key: keyof StreakState, fb: number): number =>
    typeof source[key] === 'number' && Number.isFinite(source[key]) ? (source[key] as number) : fb

  return {
    current: numberOr('current', fallback.current),
    longest: numberOr('longest', fallback.longest),
    lastActiveDate:
      typeof source.lastActiveDate === 'string' ? source.lastActiveDate : fallback.lastActiveDate,
  }
}

export function mergeWithDefaults(parsed: unknown): PlayerSave {
  const source = isPlainObject(parsed) ? parsed : {}

  return {
    levels: sanitizeLevels(source.levels),
    achievements: sanitizeStringArray(source.achievements),
    totalScore:
      typeof source.totalScore === 'number' && Number.isFinite(source.totalScore)
        ? source.totalScore
        : defaultSave.totalScore,
    stats: sanitizeStats(source.stats, defaultSave.stats),
    settings: sanitizeSettings(source.settings, defaultSave.settings),
    hasSeenOnboarding:
      typeof source.hasSeenOnboarding === 'boolean'
        ? source.hasSeenOnboarding
        : defaultSave.hasSeenOnboarding,
    seenConcepts: sanitizeStringArray(source.seenConcepts),
    seenTutorials: sanitizeStringArray(source.seenTutorials),
    streak: sanitizeStreak(source.streak, defaultSave.streak),
  }
}

export async function loadFromFile(): Promise<void> {
  try {
    const { readTextFile, BaseDirectory } = await import('@tauri-apps/plugin-fs')
    const data = await readTextFile('oh-my-kube-save.json', { baseDir: BaseDirectory.AppData })
    try {
      playerSave.set(mergeWithDefaults(JSON.parse(data)))
    } catch {
      // corrupted save file, use defaults
    }
  } catch {
    const local = localStorage.getItem('oh-my-kube-save')
    if (local) {
      try {
        playerSave.set(mergeWithDefaults(JSON.parse(local)))
      } catch {
        // corrupted localStorage data, use defaults
      }
    }
  }
}
