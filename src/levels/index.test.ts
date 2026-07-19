import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommandLine } from '../lib/engine/parser'
import { applyCommandLine } from '../lib/engine/simulator'
import type { LinuxState, ParsedCommand } from '../lib/engine/filesystem'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['cd docs', 'ls'],
  'basics-02': ['chmod 644 secreto.txt', 'cat secreto.txt'],
  'basics-03': ['ps', 'kill 4821'],
  'basics-04': ['export API_TOKEN=prod-9f1a'],
  'challenges-01': [
    'cd payments',
    'chmod 644 runbook.txt',
    'cat runbook.txt',
    'ps',
    'kill 7002',
    'export DB_HOST=payments-db.internal',
  ],
  'challenges-02': [
    'ls',
    'cd payments-live',
    'chmod 644 runbook.txt',
    'cat runbook.txt',
    'ps',
    'kill 7102',
    'export CACHE_MODE=bypass',
  ],
  'challenges-03': [
    'cd apps',
    'cd billing',
    'chmod 644 incident.log',
    'cat incident.log',
    'ps',
    'kill 8001',
    'export RETRY_LIMIT=3',
  ],
  'challenges-04': [
    'cd checkout',
    'cd logs',
    'chmod 644 postmortem.txt',
    'cat postmortem.txt',
    'ps',
    'kill 9001',
    'export FEATURE_FLAG=rollback-enabled',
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
      let state: LinuxState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const line = parseCommandLine(input)
        if (!line) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommandLine(state, line)
        state = result.state
        if (!result.error) ranCommands.push(...line.stages)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})
