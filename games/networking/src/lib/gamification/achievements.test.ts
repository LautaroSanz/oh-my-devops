import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'
import type { PlayerStats } from './achievements'
import type { LevelProgress } from '../game/objectives'

function stats(overrides: Partial<PlayerStats> = {}): PlayerStats {
  return { digsRun: 0, pingsRun: 0, fwRulesChanged: 0, ...overrides }
}

function progressOf(count: number, opts: Partial<LevelProgress> = {}): Record<string, LevelProgress> {
  const progress: Record<string, LevelProgress> = {}
  for (let i = 0; i < count; i++) {
    progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0, ...opts }
  }
  return progress
}

describe('checkAchievements', () => {
  it('returns no achievements for a fresh player', () => {
    expect(checkAchievements({}, stats(), 8)).toEqual([])
  })

  it('unlocks "primera-resolucion" after the first dig', () => {
    expect(checkAchievements({}, stats({ digsRun: 1 }), 8)).toContain('primera-resolucion')
  })

  it('unlocks "senal-recibida" after the first successful ping', () => {
    expect(checkAchievements({}, stats({ pingsRun: 1 }), 8)).toContain('senal-recibida')
  })

  it('unlocks "guardian-del-firewall" after the first firewall rule change', () => {
    expect(checkAchievements({}, stats({ fwRulesChanged: 1 }), 8)).toContain('guardian-del-firewall')
  })

  it('does not unlock "explorador-dns" before 10 digs', () => {
    expect(checkAchievements({}, stats({ digsRun: 9 }), 8)).not.toContain('explorador-dns')
  })

  it('unlocks "explorador-dns" at 10 digs', () => {
    expect(checkAchievements({}, stats({ digsRun: 10 }), 8)).toContain('explorador-dns')
  })

  it('unlocks "operador-de-red" at 10 successful pings', () => {
    expect(checkAchievements({}, stats({ pingsRun: 10 }), 8)).toContain('operador-de-red')
  })

  it('unlocks "arquitecto-de-red" at 15 firewall rule changes', () => {
    expect(checkAchievements({}, stats({ fwRulesChanged: 15 }), 8)).toContain('arquitecto-de-red')
  })

  it('unlocks "red-completa" only when every level is completed', () => {
    const almost = progressOf(7)
    expect(checkAchievements(almost, stats(), 8)).not.toContain('red-completa')

    const all = progressOf(8)
    expect(checkAchievements(all, stats(), 8)).toContain('red-completa')
  })

  it('unlocks "perfeccionista" only when every level has 3 stars', () => {
    const mixed = progressOf(8)
    mixed['level-0'].stars = 2
    expect(checkAchievements(mixed, stats(), 8)).not.toContain('perfeccionista')

    const all = progressOf(8)
    expect(checkAchievements(all, stats(), 8)).toContain('perfeccionista')
  })

  it('getAllAchievements returns every achievement definition', () => {
    expect(getAllAchievements().length).toBeGreaterThanOrEqual(8)
  })
})
