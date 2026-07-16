import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { PlayerStats } from '../gamification/achievements'

export type ClusterViewMode = 'formal' | 'sketch'

export interface PlayerSettings {
  theme: 'dark' | 'light'
  fontSize: number
  locale: 'en' | 'es'
  learningMode: boolean
  clusterView: ClusterViewMode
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
  settings: { theme: 'dark', fontSize: 14, locale: 'en', learningMode: true, clusterView: 'sketch' as const },
  hasSeenOnboarding: false,
  seenConcepts: [],
  seenTutorials: [],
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
        }
      : progress

    const updatedLevels = { ...$p.levels, [levelId]: merged }
    const totalScore = Object.values(updatedLevels).reduce(
      (sum, lp) => sum + lp.stars * 100,
      0,
    )

    return { ...$p, levels: updatedLevels, totalScore }
  })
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

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    settings: { ...defaultSave.settings, ...parsed.settings },
    stats: { ...defaultSave.stats, ...parsed.stats },
    seenTutorials: parsed.seenTutorials ?? defaultSave.seenTutorials,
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
