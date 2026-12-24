import type { LevelProgress } from '../game/objectives'
import { getAllLevels } from '../game/levelManager'

export interface PlayerStats {
  totalPodsCreated: number
  totalNamespacesUsed: number
  maxReplicasScaled: number
  totalApplyUsed: number
  totalSandboxResources: number
}

export interface Achievement {
  id: string
  title: string
  description: string
  check: (progress: Record<string, LevelProgress>, stats: PlayerStats, totalLevels: number) => boolean
}

const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first-pod',
    title: 'First Pod',
    description: 'Create your first pod',
    check: (_, stats) => stats.totalPodsCreated >= 1,
  },
  {
    id: 'namespace-navigator',
    title: 'Namespace Navigator',
    description: 'Use 3 distinct namespaces',
    check: (_, stats) => stats.totalNamespacesUsed >= 3,
  },
  {
    id: 'scale-master',
    title: 'Scale Master',
    description: 'Scale a deployment to 10 replicas',
    check: (_, stats) => stats.maxReplicasScaled >= 10,
  },
  {
    id: 'debugger',
    title: 'Debugger',
    description: 'Solve 5 debugging levels',
    check: (progress) => {
      const debugLevels = Object.keys(progress).filter((id) => id.startsWith('debug'))
      return debugLevels.filter((id) => progress[id].completed).length >= 5
    },
  },
  {
    id: 'speed-runner',
    title: 'Speed Runner',
    description: 'Complete 10 levels under time limit',
    check: (progress) =>
      Object.values(progress).filter((p) => p.completed && p.underTimeLimit).length >= 10,
  },
  {
    id: 'no-hints-needed',
    title: 'No Hints Needed',
    description: 'Complete a category without hints',
    check: (progress) => {
      const categories = ['basics', 'workloads', 'config', 'debugging', 'challenges', 'advanced']
      return categories.some((cat) => {
        const levels = Object.entries(progress).filter(([id]) => id.startsWith(cat))
        return levels.length >= 5 && levels.every(([, p]) => p.completed && p.hintsUsed === 0)
      })
    },
  },
  {
    id: 'cluster-admin',
    title: 'Cluster Admin',
    description: 'Complete all levels',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.completed).length >= totalLevels,
  },
  {
    id: 'perfectionist',
    title: 'Perfectionist',
    description: '3 stars on all levels',
    check: (progress, _, totalLevels) =>
      Object.values(progress).filter((p) => p.stars === 3).length >= totalLevels,
  },
  {
    id: 'sandbox-explorer',
    title: 'Sandbox Explorer',
    description: 'Create 20 resources in sandbox',
    check: (_, stats) => stats.totalSandboxResources >= 20,
  },
  {
    id: 'yaml-warrior',
    title: 'YAML Warrior',
    description: 'Use kubectl apply -f in 10 levels',
    check: (_, stats) => stats.totalApplyUsed >= 10,
  },
]

export function checkAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
  totalLevels: number = 30,
): string[] {
  return ACHIEVEMENTS.filter((a) => a.check(progress, stats, totalLevels)).map((a) => a.id)
}

export function checkCurrentAchievements(
  progress: Record<string, LevelProgress>,
  stats: PlayerStats,
): string[] {
  return checkAchievements(progress, stats, getAllLevels().length)
}

export function getAllAchievements(): Achievement[] {
  return ACHIEVEMENTS
}
