import type { LevelProgress } from '../game/objectives'

export interface PlayerStats {
  pipelinesTriggered: number
  approvalsGranted: number
  retriesUsed: number
  cancelsUsed: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

// Levels whose win condition is the pipeline turning fully green
// (`pipelineSucceeded`). `basics-04` and `challenges-03` are cancel/abort
// scenarios instead (see the Wave 1 spec, Decision 5), so they intentionally
// don't count toward "first green pipeline". All 9 Wave 2a `advanced-*`
// levels end in `pipelineSucceeded` (none are cancel-themed), so all of them
// are included here too.
const GREEN_PIPELINE_LEVEL_IDS: ReadonlySet<string> = new Set([
  'basics-01',
  'basics-02',
  'basics-03',
  'challenges-01',
  'challenges-02',
  'challenges-04',
  'advanced-01',
  'advanced-02',
  'advanced-03',
  'advanced-04',
  'advanced-05',
  'advanced-06',
  'advanced-07',
  'advanced-08',
  'advanced-09',
])

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-green-pipeline',
    title: 'Primer pipeline verde',
    description: 'Completá un pipeline con todos los stages en success',
    check: (progress) => [...GREEN_PIPELINE_LEVEL_IDS].some((id) => progress[id]?.completed),
  },
  {
    id: 'first-approval',
    title: 'Primera aprobación',
    description: 'Aprobá un stage que estaba esperando luz verde',
    check: (_, stats) => stats.approvalsGranted >= 1,
  },
  {
    id: 'first-retry-to-success',
    title: 'De fallo a éxito',
    description: 'Reintentá un stage fallido y lográ que el pipeline continúe',
    check: (_, stats) => stats.retriesUsed >= 1,
  },
  {
    id: 'pipeline-master',
    title: 'Maestro del pipeline',
    description: 'Completá todos los niveles',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Todo en verde',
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
