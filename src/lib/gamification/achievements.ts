import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  digsRun: number
  pingsRun: number
  fwRulesChanged: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'primera-resolucion',
    title: 'Primera resolución',
    description: 'Resolvé tu primer host con dig',
    check: (_, stats) => stats.digsRun >= 1,
  },
  {
    id: 'senal-recibida',
    title: 'Señal recibida',
    description: 'Lográ tu primer ping exitoso',
    check: (_, stats) => stats.pingsRun >= 1,
  },
  {
    id: 'guardian-del-firewall',
    title: 'Guardián del firewall',
    description: 'Cambiá tu primera regla de firewall',
    check: (_, stats) => stats.fwRulesChanged >= 1,
  },
  {
    id: 'explorador-dns',
    title: 'Explorador DNS',
    description: 'Resolvé 10 hosts con dig',
    check: (_, stats) => stats.digsRun >= 10,
  },
  {
    id: 'operador-de-red',
    title: 'Operador de red',
    description: 'Lográ 10 pings exitosos',
    check: (_, stats) => stats.pingsRun >= 10,
  },
  {
    id: 'arquitecto-de-red',
    title: 'Arquitecto de red',
    description: 'Cambiá 15 reglas de firewall',
    check: (_, stats) => stats.fwRulesChanged >= 15,
  },
  {
    id: 'red-completa',
    title: 'Red completa',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfeccionista',
    title: 'Perfeccionista',
    description: '3 estrellas en todos los niveles',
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
