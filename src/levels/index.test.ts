import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { NetState, ParsedCommand } from '../lib/engine/network'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['net dig web'],
  'basics-02': ['net ping web', 'net fw allow 80', 'net ping web'],
  'basics-03': ['net fw deny 8080'],
  'basics-04': ['net fw allow 80', 'net fw deny 5432'],
  'challenges-01': ['net fw allow 80', 'net fw allow 443', 'net fw deny 5432', 'net ping web', 'net ping api'],
  'challenges-02': ['net fw allow 80', 'net fw deny 8080', 'net fw deny 21', 'net fw deny 23'],
  'challenges-03': [
    'net fw allow 80',
    'net fw allow 443',
    'net fw deny 6379',
    'net fw deny 5432',
    'net ping web',
    'net ping api',
  ],
  'challenges-04': [
    'net dig api',
    'net fw allow 80',
    'net fw allow 443',
    'net fw deny 5432',
    'net ping web',
    'net ping api',
  ],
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
      let state: NetState = level.initialState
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
