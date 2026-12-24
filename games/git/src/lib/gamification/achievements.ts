import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  commitsCreated: number
  branchesCreated: number
  mergesRun: number
  checkoutsRun: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-commit',
    title: 'Primer commit',
    description: 'Creá tu primer commit',
    check: (_, stats) => stats.commitsCreated >= 1,
  },
  {
    id: 'first-branch',
    title: 'Primera rama',
    description: 'Creá tu primera rama',
    check: (_, stats) => stats.branchesCreated >= 1,
  },
  {
    id: 'first-merge',
    title: 'Primer merge',
    description: 'Corré tu primer merge',
    check: (_, stats) => stats.mergesRun >= 1,
  },
  {
    id: 'git-graduate',
    title: 'Graduado de Git',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
  },
]

export function checkAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
  totalLevels: number,
): string[] {
  return ACHIEVEMENTS.filter((a) => a.check(progress, stats, totalLevels)).map((a) => a.id)
}

export function getAllAchievements(): Achievement[] {
  return ACHIEVEMENTS
}
