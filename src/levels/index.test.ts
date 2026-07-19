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
  'advanced-01': [
    'echo incidente resuelto > reporte.txt',
  ],
  'advanced-02': [
    'echo incidente cerrado: se amplio el disco >> incidentes.log',
  ],
  'advanced-03': [
    'grep zombie audit.log',
    'kill 9101',
  ],
  'advanced-04': [
    'ls | grep live',
    'cd billing-live',
  ],
  'advanced-05': [
    'find /srv -name rollback.sh',
    'cd /srv/apps/checkout/scripts',
  ],
  'advanced-06': [
    'cd logs-actuales',
    'cat postmortem.txt',
  ],
  'advanced-07': [
    'ln -s docs/runbook.txt runbook',
    'cat runbook',
  ],
  'advanced-08': [
    'export APP_HOME=/srv/apps/billing',
    'cd $APP_HOME',
  ],
  'advanced-09': [
    'cd checkout-logs',
    'cat incident.log | grep pid',
    'kill 9301',
    'export INCIDENT_STATUS=resuelto',
    'echo cierre: $INCIDENT_STATUS >> /home/user/reporte.txt',
  ],
}

describe('level content', () => {
  it('registers exactly 17 levels', () => {
    expect(getAllLevels().length).toBe(17)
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
