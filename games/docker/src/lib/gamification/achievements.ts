import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  imagesBuilt: number
  containersRun: number
  composeUpCount: number
  volumesCreated: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

// "basics" and "challenges" each have exactly 4 levels in this wave (see
// src/levels/index.ts) — the >= 4 threshold below is what makes "clearing
// a whole category" a meaningful bar rather than a single-level fluke.
const CATEGORIES_WITH_LEVEL_COUNT = [
  { prefix: 'basics', count: 4 },
  { prefix: 'challenges', count: 4 },
]

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'primera-imagen',
    title: 'Primera imagen',
    description: 'Construí tu primera imagen con docker build',
    check: (_, stats) => stats.imagesBuilt >= 1,
  },
  {
    id: 'capitan-de-contenedores',
    title: 'Capitán de contenedores',
    description: 'Corré 5 contenedores con docker run',
    check: (_, stats) => stats.containersRun >= 5,
  },
  {
    id: 'orquestador',
    title: 'Orquestador',
    description: 'Levantá un stack con docker compose up',
    check: (_, stats) => stats.composeUpCount >= 1,
  },
  {
    id: 'guardian-de-volumenes',
    title: 'Guardián de volúmenes',
    description: 'Creá 3 volúmenes con docker volume create',
    check: (_, stats) => stats.volumesCreated >= 3,
  },
  {
    id: 'docker-master',
    title: 'Docker Master',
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
  {
    id: 'sin-pistas',
    title: 'Sin pistas',
    description: 'Completá una categoría entera sin usar ninguna pista',
    check: (progress) =>
      CATEGORIES_WITH_LEVEL_COUNT.some(({ prefix, count }) => {
        const levels = Object.entries(progress).filter(([id]) => id.startsWith(prefix))
        return levels.length >= count && levels.every(([, p]) => p.completed && p.hintsUsed === 0)
      }),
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
