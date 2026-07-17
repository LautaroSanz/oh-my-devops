import { describe, it, expect } from 'vitest'
import { checkAchievements, getAllAchievements } from './achievements'

const emptyStats = { imagesBuilt: 0, containersRun: 0, composeUpCount: 0, volumesCreated: 0 }

describe('checkAchievements', () => {
  it('awards "primera-imagen" when at least one image has been built', () => {
    const achievements = checkAchievements({}, { ...emptyStats, imagesBuilt: 1 })
    expect(achievements).toContain('primera-imagen')
  })

  it('awards "capitan-de-contenedores" when 5+ containers have been run', () => {
    const achievements = checkAchievements({}, { ...emptyStats, containersRun: 5 })
    expect(achievements).toContain('capitan-de-contenedores')
  })

  it('does not award "capitan-de-contenedores" below the threshold', () => {
    const achievements = checkAchievements({}, { ...emptyStats, containersRun: 4 })
    expect(achievements).not.toContain('capitan-de-contenedores')
  })

  it('awards "orquestador" when compose up has been run at least once', () => {
    const achievements = checkAchievements({}, { ...emptyStats, composeUpCount: 1 })
    expect(achievements).toContain('orquestador')
  })

  it('awards "guardian-de-volumenes" when 3+ volumes have been created', () => {
    const achievements = checkAchievements({}, { ...emptyStats, volumesCreated: 3 })
    expect(achievements).toContain('guardian-de-volumenes')
  })

  it('awards "docker-master" when all levels completed', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, emptyStats, 8)).toContain('docker-master')
  })

  it('does not award "docker-master" when not all levels completed', () => {
    const progress = { 'level-1': { completed: true, stars: 3, hintsUsed: 0 } }
    expect(checkAchievements(progress, emptyStats, 8)).not.toContain('docker-master')
  })

  it('awards "perfeccionista" when 3 stars on all levels', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 8; i++) {
      progress[`level-${i}`] = { completed: true, stars: 3, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, emptyStats, 8)).toContain('perfeccionista')
  })

  it('does not award "perfeccionista" when some levels have fewer than 3 stars', () => {
    const progress = {
      'level-1': { completed: true, stars: 3, hintsUsed: 0 },
      'level-2': { completed: true, stars: 2, hintsUsed: 0 },
    }
    expect(checkAchievements(progress, emptyStats, 8)).not.toContain('perfeccionista')
  })

  it('awards "sin-pistas" when a full category is cleared with zero hints', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 4; i++) {
      progress[`basics-0${i}`] = { completed: true, stars: 2, hintsUsed: 0 }
    }
    expect(checkAchievements(progress, emptyStats)).toContain('sin-pistas')
  })

  it('does not award "sin-pistas" when hints were used in that category', () => {
    const progress: Record<string, { completed: boolean; stars: number; hintsUsed: number }> = {}
    for (let i = 1; i <= 4; i++) {
      progress[`basics-0${i}`] = { completed: true, stars: 2, hintsUsed: i === 1 ? 1 : 0 }
    }
    expect(checkAchievements(progress, emptyStats)).not.toContain('sin-pistas')
  })

  it('returns an empty array when no achievements are unlocked', () => {
    expect(checkAchievements({}, emptyStats)).toHaveLength(0)
  })
})

describe('getAllAchievements', () => {
  it('returns exactly 7 achievements', () => {
    expect(getAllAchievements()).toHaveLength(7)
  })

  it('every achievement has id, title, description, and check function', () => {
    for (const a of getAllAchievements()) {
      expect(typeof a.id).toBe('string')
      expect(typeof a.title).toBe('string')
      expect(typeof a.description).toBe('string')
      expect(typeof a.check).toBe('function')
    }
  })

  it('achievement ids are unique', () => {
    const ids = getAllAchievements().map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
