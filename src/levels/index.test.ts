import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, isLevelUnlocked } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { PipelineState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['pipeline trigger'],
  'basics-02': ['pipeline trigger', 'pipeline logs test', 'pipeline retry test'],
  'basics-03': ['pipeline trigger', 'pipeline approve'],
  'basics-04': ['pipeline cancel'],
  'challenges-01': [
    'pipeline trigger',
    'pipeline logs test',
    'pipeline retry test',
    'pipeline logs deploy',
    'pipeline retry deploy',
  ],
  'challenges-02': ['pipeline trigger', 'pipeline approve', 'pipeline approve'],
  'challenges-03': ['pipeline trigger', 'pipeline logs deploy', 'pipeline cancel'],
  'challenges-04': [
    'pipeline trigger',
    'pipeline logs test',
    'pipeline retry test',
    'pipeline approve',
    'pipeline logs deploy',
    'pipeline retry deploy',
  ],
  'advanced-01': ['pipeline trigger'],
  'advanced-02': ['pipeline trigger', 'pipeline logs testUnit', 'pipeline retry testUnit'],
  'advanced-03': ['pipeline trigger', 'pipeline artifacts'],
  'advanced-04': [
    'pipeline trigger',
    'pipeline logs package',
    'pipeline retry generate-changelog',
    'pipeline retry package',
  ],
  'advanced-05': ['pipeline trigger', 'pipeline skip lint'],
  'advanced-06': ['pipeline trigger', 'pipeline approve', 'pipeline approve'],
  'advanced-07': ['pipeline trigger'],
  'advanced-08': [
    'pipeline trigger',
    'pipeline logs testIntegration',
    'pipeline retry testIntegration',
    'pipeline approve',
    'pipeline approve',
  ],
  'advanced-09': [
    'pipeline trigger',
    'pipeline logs testIntegration',
    'pipeline retry testIntegration',
    'pipeline skip lint',
    'pipeline approve',
    'pipeline approve',
  ],
}

describe('level content', () => {
  it('registers exactly 17 levels', () => {
    expect(getAllLevels().length).toBe(17)
  })

  it('registers exactly 4 basics, 4 challenges, and 9 advanced levels', () => {
    const levels = getAllLevels()
    expect(levels.filter((l) => l.category === 'basics')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'challenges')).toHaveLength(4)
    expect(levels.filter((l) => l.category === 'advanced')).toHaveLength(9)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: PipelineState = level.initialState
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

    it(`${level.id}'s solution fits within its own maxCommands`, () => {
      if (level.maxCommands === undefined) return
      expect(SOLUTIONS[level.id].length).toBeLessThanOrEqual(level.maxCommands)
    })
  }
})

describe('challenges are locked until every basics level is complete', () => {
  const levels = getAllLevels()
  const anyChallenge = levels.find((l) => l.category === 'challenges')!

  it('is locked with no progress at all', () => {
    expect(isLevelUnlocked(anyChallenge, levels, {})).toBe(false)
  })

  it('unlocks once all 4 basics levels are completed', () => {
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-03': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-04': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(anyChallenge, levels, progress)).toBe(true)
  })
})

describe('advanced levels are locked until every challenges level is complete', () => {
  const levels = getAllLevels()
  const anyAdvanced = levels.find((l) => l.category === 'advanced')!

  it('is locked with no progress at all', () => {
    expect(isLevelUnlocked(anyAdvanced, levels, {})).toBe(false)
  })

  it('is locked with only basics complete', () => {
    const progress = {
      'basics-01': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-02': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-03': { completed: true, stars: 1, hintsUsed: 0 },
      'basics-04': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(anyAdvanced, levels, progress)).toBe(false)
  })

  it('unlocks once all 4 challenges levels are completed', () => {
    const progress = {
      'challenges-01': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-02': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-03': { completed: true, stars: 1, hintsUsed: 0 },
      'challenges-04': { completed: true, stars: 1, hintsUsed: 0 },
    }
    expect(isLevelUnlocked(anyAdvanced, levels, progress)).toBe(true)
  })
})
