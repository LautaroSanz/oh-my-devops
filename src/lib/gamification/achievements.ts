import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  installsRun: number
  upgradesRun: number
  rollbacksRun: number
  uninstallsRun: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-install',
    title: 'Primer release',
    description: 'Instalá tu primer release con helm install',
    check: (_, stats) => stats.installsRun >= 1,
  },
  {
    id: 'first-upgrade',
    title: 'Actualización lista',
    description: 'Actualizá un release por primera vez con helm upgrade',
    check: (_, stats) => stats.upgradesRun >= 1,
  },
  {
    id: 'first-rollback',
    title: 'Vuelta atrás',
    description: 'Hacé tu primer rollback con helm rollback',
    check: (_, stats) => stats.rollbacksRun >= 1,
  },
  {
    id: 'first-uninstall',
    title: 'Limpieza',
    description: 'Desinstalá tu primer release con helm uninstall',
    check: (_, stats) => stats.uninstallsRun >= 1,
  },
  {
    id: 'helm-master',
    title: 'Maestro de Helm',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      totalLevels > 0 && Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles',
    check: (progress, _, totalLevels) =>
      totalLevels > 0 && Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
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
