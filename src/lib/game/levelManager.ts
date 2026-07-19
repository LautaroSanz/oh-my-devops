import type { HelmState, ParsedCommand } from '../engine/releases'
import { releaseKey } from '../engine/simulator'
import type { Level, LevelProgress, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: HelmState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'releaseStatus': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      return release?.status === check.status
    }
    case 'releaseRevision': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return current.number === check.revision
    }
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
    case 'releaseValue': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return current.values[check.key] === check.value
    }
    case 'hookRan': {
      const release = state.releases[releaseKey(check.name, check.namespace ?? 'default')]
      if (!release || release.status !== 'deployed') return false
      const current = release.revisions[release.revisions.length - 1]
      return !!current.hooksRun?.includes(check.hook)
    }
  }
}

export function checkAllObjectives(
  level: Level,
  state: HelmState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: Level): void {
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}

export function getUnlockedLevels(progress: Record<string, LevelProgress>): string[] {
  const allLevels = getAllLevels()
  const basics = allLevels.filter((l) => l.category === 'basics')
  const challenges = allLevels.filter((l) => l.category === 'challenges')
  const allBasicsComplete = basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
  const allChallengesComplete = challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)

  return allLevels
    .filter((l) => {
      if (l.category === 'basics') return true
      if (l.category === 'challenges') return allBasicsComplete
      return allBasicsComplete && allChallengesComplete
    })
    .map((l) => l.id)
}
