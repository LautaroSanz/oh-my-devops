import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, isLevelUnlocked } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { CloudState, ParsedCommand } from '../lib/engine/cloud'
import type { LevelProgress } from '../lib/game/objectives'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['cloud instance create web us-east1'],
  'basics-02': ['cloud instance stop web'],
  'basics-03': ['cloud iam grant maria viewer'],
  'basics-04': ['cloud autoscale set 2 5'],
  'challenges-01': [
    'cloud instance stop api-legacy',
    'cloud instance create api us-east1',
    'cloud instance create api-replica us-west1',
  ],
  'challenges-02': ['cloud iam grant diego editor', 'cloud autoscale set 3 8'],
  'challenges-03': [
    'cloud storage create backups us-central1',
    'cloud iam grant backup-service viewer',
    'cloud instance stop staging-old',
  ],
  'challenges-04': [
    'cloud instance create app us-east1',
    'cloud instance create app-eu europe-west1',
    'cloud iam grant ops admin',
    'cloud autoscale set 4 12',
  ],
}

describe('level content', () => {
  it('registers exactly 8 levels', () => {
    expect(getAllLevels().length).toBe(8)
  })

  it('registers 4 basics and 4 challenges levels', () => {
    const levels = getAllLevels()
    expect(levels.filter((l) => l.category === 'basics')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'challenges')).toHaveLength(4)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: CloudState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const cmd = parseCommand(input)
        if (!cmd) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommand(state, cmd)
        state = result.state
        if (!result.error) ranCommands.push(cmd)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})

describe('challenges unlock rule (real registered levels)', () => {
  it('locks every challenges level when no basics are completed', () => {
    const levels = getAllLevels()
    const challenges = levels.filter((l) => l.category === 'challenges')
    for (const level of challenges) {
      expect(isLevelUnlocked(level, levels, {})).toBe(false)
    }
  })

  it('unlocks every challenges level once all 4 basics are completed', () => {
    const levels = getAllLevels()
    const basics = levels.filter((l) => l.category === 'basics')
    const progress: Record<string, LevelProgress> = {}
    for (const level of basics) {
      progress[level.id] = { completed: true, stars: 1, hintsUsed: 0 }
    }

    for (const level of levels.filter((l) => l.category === 'challenges')) {
      expect(isLevelUnlocked(level, levels, progress)).toBe(true)
    }
  })

  it('stays locked if even one basics level is missing from progress', () => {
    const levels = getAllLevels()
    const basics = levels.filter((l) => l.category === 'basics')
    const progress: Record<string, LevelProgress> = {}
    for (const level of basics.slice(0, -1)) {
      progress[level.id] = { completed: true, stars: 1, hintsUsed: 0 }
    }

    for (const level of levels.filter((l) => l.category === 'challenges')) {
      expect(isLevelUnlocked(level, levels, progress)).toBe(false)
    }
  })
})
