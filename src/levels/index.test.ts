import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { MonitoringState, ParsedCommand } from '../lib/engine/monitoring'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['mon metrics cpu_usage'],
  'basics-02': ['mon alert create high_cpu cpu_usage 80'],
  'basics-03': ['mon ack high_cpu'],
  'basics-04': ['mon logs checkout'],
  'challenges-01': [
    'mon metrics cpu_usage',
    'mon metrics disk_usage_pct',
    'mon ack high_cpu',
    'mon ack disk_pressure',
  ],
  'challenges-02': [
    'mon logs payments',
    'mon ack high_payments_latency',
    'mon alert create high_queue_depth queue_depth 200',
  ],
  'challenges-03': ['mon alert create high_memory memory_usage_pct 90', 'mon ack high_memory'],
  'challenges-04': ['mon logs checkout', 'mon ack high_checkout_latency', 'mon ack high_checkout_errors'],
  'advanced-01': ['mon metrics http_error_rate{region=us-east}'],
  'advanced-02': ['mon alert create high_cpu cpu_usage 80 --for 3', 'mon tick', 'mon tick', 'mon tick'],
  'advanced-03': ['mon metrics set checkout_latency_ms 400', 'mon tick'],
  'advanced-04': ['mon metrics set connections_pct 80', 'mon tick'],
  'advanced-05': ['mon record error_ratio errors_total / requests_total'],
  'advanced-06': [
    'mon metrics set success_rate 99.95',
    'mon slo create checkout_slo success_rate 99.9',
    'mon slo checkout_slo',
  ],
  'advanced-07': ['mon silence flaky_check 5'],
  'advanced-08': ['mon silence high_cpu 2', 'mon tick', 'mon tick'],
  'advanced-09': [
    'mon tick',
    'mon tick',
    'mon logs checkout',
    'mon metrics set error_rate_pct 2',
    'mon tick',
  ],
  'advanced-10': [
    'mon metrics latency_p99_ms{service=payments}',
    'mon metrics set checkout_success_pct 99.95',
    'mon slo create checkout_slo checkout_success_pct 99.9',
    'mon metrics set connections_pct 80',
    'mon tick',
    'mon silence flaky_check 5',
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

  it('every level id has a category consistent with its file prefix', () => {
    for (const level of getAllLevels()) {
      const expectedCategory = level.id.startsWith('challenges')
        ? 'challenges'
        : level.id.startsWith('advanced')
          ? 'advanced'
          : 'basics'
      expect(level.category).toBe(expectedCategory)
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: MonitoringState = level.initialState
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

  for (const level of getAllLevels().filter((l) => l.category === 'challenges')) {
    it(`${level.id} solves within its maxCommands budget`, () => {
      expect(level.maxCommands).toBeDefined()
      expect(SOLUTIONS[level.id].length).toBeLessThanOrEqual(level.maxCommands as number)
    })
  }
})
