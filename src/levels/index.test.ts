import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { HelmState, ParsedCommand } from '../lib/engine/releases'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['helm install web nginx'],
  'basics-02': ['helm upgrade web nginx'],
  'basics-03': ['helm rollback web 1'],
  'basics-04': ['helm uninstall web'],
  'challenges-01': ['helm rollback api 1'],
  'challenges-02': ['helm uninstall cache', 'helm install cache redis'],
  'challenges-03': ['helm upgrade web nginx', 'helm uninstall legacy'],
  'challenges-04': [
    'helm install billing python-app',
    'helm upgrade billing python-app',
    'helm rollback billing 1',
    'helm history billing',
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
      let state: HelmState = level.initialState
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

  it('has exactly 4 basics levels and 4 challenges levels', () => {
    const basics = getAllLevels().filter((l) => l.category === 'basics')
    const challenges = getAllLevels().filter((l) => l.category === 'challenges')
    expect(basics.length).toBe(4)
    expect(challenges.length).toBe(4)
  })
})
