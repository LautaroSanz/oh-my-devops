import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives, loadLevel } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { IacState, ParsedCommand } from '../lib/engine/resources'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['iac plan', 'iac apply'],
  'basics-02': ['iac plan', 'iac apply'],
  'basics-03': ['iac destroy storage.old-logs'],
  'basics-04': ['iac import database.legacy'],
  'challenges-01': ['iac apply', 'iac import database.legacy'],
  'challenges-02': ['iac apply'],
  'challenges-03': [
    'iac destroy instance.staging-web',
    'iac import database.staging',
    'iac destroy database.staging',
  ],
  'challenges-04': ['iac apply', 'iac import network.legacy', 'iac destroy database.deprecated'],
}

describe('level content', () => {
  it('registers exactly 8 levels', () => {
    expect(getAllLevels().length).toBe(8)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: IacState = level.initialState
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

describe('maxCommands retrofit', () => {
  it('each basics level declares a maxCommands matching its canonical solution length', () => {
    const expected: Record<string, number> = {
      'basics-01': 2,
      'basics-02': 2,
      'basics-03': 1,
      'basics-04': 1,
    }
    for (const [id, maxCommands] of Object.entries(expected)) {
      expect(loadLevel(id)?.maxCommands).toBe(maxCommands)
    }
  })
})

describe('challenges levels', () => {
  it('each challenges level declares a maxCommands matching its canonical solution length', () => {
    const expected: Record<string, number> = {
      'challenges-01': 2,
      'challenges-02': 1,
      'challenges-03': 3,
      'challenges-04': 3,
    }
    for (const [id, maxCommands] of Object.entries(expected)) {
      expect(loadLevel(id)?.maxCommands).toBe(maxCommands)
    }
  })

  it('challenges-03 cannot be solved by destroying the unmanaged resource directly', () => {
    const level = loadLevel('challenges-03')
    if (!level) throw new Error('challenges-03 not registered')

    const cmd = parseCommand('iac destroy database.staging')
    if (!cmd) throw new Error('unparseable command')

    const result = applyCommand(level.initialState, cmd)
    expect(result.error).toBe(true)
  })
})
