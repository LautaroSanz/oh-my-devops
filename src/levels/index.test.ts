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
  'advanced-01': ['helm repo add bitnami https://charts.bitnami.com/bitnami', 'helm repo list'],
  'advanced-02': ['helm repo add bitnami https://charts.bitnami.com/bitnami', 'helm install web bitnami/nginx'],
  'advanced-03': ['helm install web nginx --set replicas=3'],
  'advanced-04': ['helm upgrade web nginx --set replicas=5'],
  'advanced-05': ['helm install db mysql', 'helm install site wordpress'],
  'advanced-06': ['helm install web nginx -n staging', 'helm install web nginx -n production'],
  'advanced-07': ['helm uninstall web -n staging'],
  'advanced-08': ['helm install cache redis'],
  'advanced-09': ['helm upgrade web nginx'],
  'advanced-10': [
    'helm repo add bitnami https://charts.bitnami.com/bitnami',
    'helm install db bitnami/mysql -n prod',
    'helm install site bitnami/wordpress -n prod --set replicas=2',
  ],
}

describe('level content', () => {
  it('registers exactly 18 levels', () => {
    expect(getAllLevels().length).toBe(18)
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

  it('has exactly 4 basics levels, 4 challenges levels, and 10 advanced levels', () => {
    const basics = getAllLevels().filter((l) => l.category === 'basics')
    const challenges = getAllLevels().filter((l) => l.category === 'challenges')
    const advanced = getAllLevels().filter((l) => l.category === 'advanced')
    expect(basics.length).toBe(4)
    expect(challenges.length).toBe(4)
    expect(advanced.length).toBe(10)
  })
})
