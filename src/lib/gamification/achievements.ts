import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  alertsCreated: number
  alertsAcked: number
  metricsChecked: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-alert',
    title: 'Primera alerta',
    description: 'Creá tu primera regla de alerta.',
    check: (_, stats) => stats.alertsCreated >= 1,
  },
  {
    id: 'first-ack',
    title: 'Primer reconocimiento',
    description: 'Reconocé (ack) tu primera alerta.',
    check: (_, stats) => stats.alertsAcked >= 1,
  },
  {
    id: 'metric-watcher',
    title: 'Ojo clínico',
    description: 'Consultá métricas 10 veces.',
    check: (_, stats) => stats.metricsChecked >= 10,
  },
  {
    id: 'all-levels',
    title: 'SRE completo',
    description: 'Completá todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
  },
]

export function checkAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
  totalLevels: number = 8,
): string[] {
  return ACHIEVEMENTS.filter((a) => a.check(progress, stats, totalLevels)).map((a) => a.id)
}

export function getAllAchievements(): Achievement[] {
  return ACHIEVEMENTS
}
