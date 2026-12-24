import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  filesRead: number
  permissionsChanged: number
  processesKilled: number
  envVarsSet: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-cat',
    title: 'Primer vistazo',
    description: 'Leé un archivo con cat por primera vez',
    check: (_, stats) => stats.filesRead >= 1,
  },
  {
    id: 'first-chmod-fix',
    title: 'Permiso concedido',
    description: 'Cambiá los permisos de un archivo con chmod por primera vez',
    check: (_, stats) => stats.permissionsChanged >= 1,
  },
  {
    id: 'first-kill',
    title: 'Mano dura',
    description: 'Terminá un proceso con kill por primera vez',
    check: (_, stats) => stats.processesKilled >= 1,
  },
  {
    id: 'all-levels-complete',
    title: 'Terminal domada',
    description: 'Completá todos los niveles',
    check: (progress, _stats, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Sin margen de error',
    description: 'Conseguí 3 estrellas en todos los niveles',
    check: (progress, _stats, totalLevels) =>
      Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
  },
]

export function checkAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
  totalLevels: number = 17,
): string[] {
  return ACHIEVEMENTS.filter((a) => a.check(progress, stats, totalLevels)).map((a) => a.id)
}

export function getAllAchievements(): Achievement[] {
  return ACHIEVEMENTS
}
