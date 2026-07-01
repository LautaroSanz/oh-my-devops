import { describe, it, expect } from 'vitest'
import { CONCEPTS, FIRST_LEVEL_FOR_CONCEPT } from './concepts'
import { registerAllLevels } from '../../levels'
import { loadLevel } from '../game/levelManager'

registerAllLevels()

describe('concept glossary', () => {
  const conceptIds = Object.keys(CONCEPTS)

  it('has a FIRST_LEVEL_FOR_CONCEPT entry for every concept', () => {
    for (const id of conceptIds) {
      expect(FIRST_LEVEL_FOR_CONCEPT[id as keyof typeof FIRST_LEVEL_FOR_CONCEPT]).toBeDefined()
    }
  })

  it('every FIRST_LEVEL_FOR_CONCEPT value is a real registered level', () => {
    for (const levelId of Object.values(FIRST_LEVEL_FOR_CONCEPT)) {
      expect(loadLevel(levelId)).toBeDefined()
    }
  })

  it('every concept has a non-empty title and explanation', () => {
    for (const id of conceptIds) {
      const entry = CONCEPTS[id as keyof typeof CONCEPTS]
      expect(entry.title.length).toBeGreaterThan(0)
      expect(entry.explanation.length).toBeGreaterThan(0)
    }
  })
})
