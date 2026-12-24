import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  resourcesApplied: number
  driftsFixed: number
  importsUsed: number
  destroysUsed: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-apply',
    title: 'Primera aplicación',
    description: 'Aplicá tu primer recurso con iac apply.',
    check: (_, stats) => stats.resourcesApplied >= 1,
  },
  {
    id: 'first-drift-fixed',
    title: 'Cazador de drift',
    description: 'Corregí tu primer drift.',
    check: (_, stats) => stats.driftsFixed >= 1,
  },
  {
    id: 'first-import',
    title: 'Adopción exitosa',
    description: 'Importá tu primer recurso no gestionado.',
    check: (_, stats) => stats.importsUsed >= 1,
  },
  {
    id: 'infra-master',
    title: 'Maestro de la infraestructura',
    description: 'Completá todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: 'Conseguí 3 estrellas en todos los niveles.',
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
