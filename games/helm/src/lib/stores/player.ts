import { writable, get } from 'svelte/store'
import type { LevelProgress } from '../game/objectives'
import type { HelmVerb } from '../engine/releases'
import type { PlayerStats } from '../gamification/achievements'

/** Qué eje del release muestra el panel: la procedencia del paquete o su línea de tiempo. */
export type HelmViewMode = 'lineage' | 'history'

export interface PlayerSettings {
  helmView: HelmViewMode
}

export interface PlayerSave {
  levels: Record<string, LevelProgress>
  achievements: string[]
  totalScore: number
  stats: PlayerStats
  hasSeenOnboarding: boolean
  settings: PlayerSettings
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
  settings: { helmView: 'history' },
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

export function setHelmView(mode: HelmViewMode): void {
  playerSave.update(($p) => ({ ...$p, settings: { ...$p.settings, helmView: mode } }))
  saveToFile()
}

export function setHasSeenOnboarding(seen: boolean): void {
  playerSave.update(($p) => ({ ...$p, hasSeenOnboarding: seen }))
  saveToFile()
}

const HELM_VIEW_MODES: readonly HelmViewMode[] = ['lineage', 'history']

/**
 * Un save viejo no tiene `settings`, y uno editado a mano puede tener cualquier cosa ahí.
 * Sin esta función el modo de vista se descartaría en silencio (o peor, entraría un valor
 * que ningún componente sabe renderizar) — el sanitizador es el tercer lugar que hay que
 * tocar al agregar un setting, después del tipo y del default.
 */
function sanitizeSettings(value: unknown): PlayerSettings {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const helmView = source.helmView
  return {
    helmView: HELM_VIEW_MODES.includes(helmView as HelmViewMode)
      ? (helmView as HelmViewMode)
      : defaultSave.settings.helmView,
  }
}

function mergeWithDefaults(parsed: Partial<PlayerSave>): PlayerSave {
  return {
    ...defaultSave,
    ...parsed,
    stats: { ...defaultSave.stats, ...parsed.stats },
    levels: parsed.levels ?? defaultSave.levels,
    achievements: parsed.achievements ?? defaultSave.achievements,
    settings: sanitizeSettings(parsed.settings),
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
