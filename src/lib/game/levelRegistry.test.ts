import { describe, it, expect } from 'vitest'
import { getAllLevels } from './levelManager'

describe('level registry structural validation', () => {
  const levels = getAllLevels()
  const ids = new Set(levels.map((level) => level.id))

  it('has no duplicate level ids', () => {
    const seen = new Set<string>()
    const duplicates: string[] = []
    for (const level of levels) {
      if (seen.has(level.id)) duplicates.push(level.id)
      seen.add(level.id)
    }
    expect(duplicates).toEqual([])
  })

  it('every unlocks target references a level that exists in the registry', () => {
    const dangling: string[] = []
    for (const level of levels) {
      for (const target of level.unlocks) {
        if (!ids.has(target)) dangling.push(`${level.id} -> ${target}`)
      }
    }
    expect(dangling).toEqual([])
  })
})
