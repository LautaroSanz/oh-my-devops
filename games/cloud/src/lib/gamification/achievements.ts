import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  instancesCreated: number
  instancesStopped: number
  iamGrantsIssued: number
  autoscaleConfigured: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-instance',
    title: 'Primera instancia',
    description: 'Creaste tu primera instancia de cómputo.',
    check: (_, stats) => stats.instancesCreated >= 1,
  },
  {
    id: 'cost-saver',
    title: 'Modo ahorro',
    description: 'Apagaste tu primera instancia para cortar costos.',
    check: (_, stats) => stats.instancesStopped >= 1,
  },
  {
    id: 'first-iam-grant',
    title: 'Acceso otorgado',
    description: 'Otorgaste tu primer rol de IAM.',
    check: (_, stats) => stats.iamGrantsIssued >= 1,
  },
  {
    id: 'first-autoscale',
    title: 'Elasticidad activada',
    description: 'Configuraste tu primer autoescalado.',
    check: (_, stats) => stats.autoscaleConfigured >= 1,
  },
  {
    id: 'cloud-architect',
    title: 'Arquitecto de la nube',
    description: 'Completaste todos los niveles.',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: 'Conseguiste 3 estrellas en todos los niveles.',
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
