import { describe, it, expect } from 'vitest'
import { assertValidLevel, LevelValidationError } from './levelValidation'

function validLevel(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'basics-01',
    title: 'Tu primer release',
    description: 'Instalá el chart disponible.',
    category: 'basics',
    initialState: {
      releases: {},
      availableCharts: { nginx: ['1.0.0'] },
    },
    objectives: [
      { description: 'Instalá nginx', check: { type: 'releaseStatus', name: 'web', status: 'deployed' } },
    ],
    hints: ['helm install web nginx'],
    ...overrides,
  }
}

describe('assertValidLevel', () => {
  it('accepts a well-formed level', () => {
    expect(() => assertValidLevel(validLevel())).not.toThrow()
  })

  it('accepts an optional maxCommands when it is a positive number', () => {
    expect(() => assertValidLevel(validLevel({ maxCommands: 3 }))).not.toThrow()
  })

  it('rejects non-object input', () => {
    expect(() => assertValidLevel('not an object')).toThrow(LevelValidationError)
    expect(() => assertValidLevel(null)).toThrow(LevelValidationError)
    expect(() => assertValidLevel(undefined)).toThrow(LevelValidationError)
    expect(() => assertValidLevel([1, 2, 3])).toThrow(LevelValidationError)
  })

  it('rejects a missing or empty id', () => {
    expect(() => assertValidLevel(validLevel({ id: '' }))).toThrow(/id/)
    expect(() => assertValidLevel(validLevel({ id: undefined }))).toThrow(/id/)
  })

  it('rejects a missing or empty title, naming the level id and the field', () => {
    expect(() => assertValidLevel(validLevel({ title: '' }))).toThrow(/basics-01/)
    expect(() => assertValidLevel(validLevel({ title: '' }))).toThrow(/title/)
  })

  it('rejects a non-string description', () => {
    expect(() => assertValidLevel(validLevel({ description: 42 }))).toThrow(/description/)
  })

  it('rejects an invalid category', () => {
    expect(() => assertValidLevel(validLevel({ category: 'legendary' }))).toThrow(/category/)
  })

  it('the invalid-category message names every actually-valid category, including advanced', () => {
    expect(() => assertValidLevel(validLevel({ category: 'legendary' }))).toThrow(/basics\|challenges\|advanced/)
  })

  it('rejects a missing or malformed initialState', () => {
    expect(() => assertValidLevel(validLevel({ initialState: undefined }))).toThrow(/initialState/)
    expect(() =>
      assertValidLevel(validLevel({ initialState: { releases: [], availableCharts: {} } })),
    ).toThrow(/initialState\.releases/)
    expect(() =>
      assertValidLevel(validLevel({ initialState: { releases: {}, availableCharts: null } })),
    ).toThrow(/initialState\.availableCharts/)
  })

  it('rejects objectives that are not a non-empty array', () => {
    expect(() => assertValidLevel(validLevel({ objectives: [] }))).toThrow(/objectives/)
    expect(() => assertValidLevel(validLevel({ objectives: 'nope' }))).toThrow(/objectives/)
  })

  it('rejects an objective with a non-string description', () => {
    const bad = validLevel({
      objectives: [{ description: 42, check: { type: 'releaseStatus', name: 'web', status: 'deployed' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/objectives\[0\]\.description/)
  })

  it('rejects an objective check with an invalid type', () => {
    const bad = validLevel({ objectives: [{ description: 'x', check: { type: 'bogus' } }] })
    expect(() => assertValidLevel(bad)).toThrow(/objectives\[0\]\.check\.type/)
  })

  it('rejects a releaseStatus check with an invalid status', () => {
    const bad = validLevel({
      objectives: [{ description: 'x', check: { type: 'releaseStatus', name: 'web', status: 'pending' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/check\.status/)
  })

  it('rejects a releaseValue check missing key or value', () => {
    const bad = validLevel({
      objectives: [{ description: 'x', check: { type: 'releaseValue', name: 'web', key: 'replicas' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/check\.value/)
  })

  it('rejects a releaseRevision check with a non-numeric revision', () => {
    const bad = validLevel({
      objectives: [{ description: 'x', check: { type: 'releaseRevision', name: 'web', revision: '1' } }],
    })
    expect(() => assertValidLevel(bad)).toThrow(/check\.revision/)
  })

  it('rejects a commandRan check with an invalid verb', () => {
    const bad = validLevel({ objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'destroy' } }] })
    expect(() => assertValidLevel(bad)).toThrow(/check\.verb/)
  })

  it('rejects hints that are not an array of strings', () => {
    expect(() => assertValidLevel(validLevel({ hints: 'nope' }))).toThrow(/hints/)
    expect(() => assertValidLevel(validLevel({ hints: [42] }))).toThrow(/hints/)
  })

  it('rejects a maxCommands that is zero, negative, or not a number', () => {
    expect(() => assertValidLevel(validLevel({ maxCommands: 0 }))).toThrow(/maxCommands/)
    expect(() => assertValidLevel(validLevel({ maxCommands: -1 }))).toThrow(/maxCommands/)
    expect(() => assertValidLevel(validLevel({ maxCommands: '3' }))).toThrow(/maxCommands/)
  })

  it('rejects a hookRan check with an invalid hook name', () => {
    const bad = validLevel({ objectives: [{ description: 'x', check: { type: 'hookRan', name: 'web', hook: 'mid-flight' } }] })
    expect(() => assertValidLevel(bad)).toThrow(/check\.hook/)
  })

  it('accepts optional initialState.repositories/chartDependencies/chartHooks when they are objects', () => {
    expect(() =>
      assertValidLevel(
        validLevel({
          initialState: {
            releases: {},
            availableCharts: {},
            repositories: {},
            chartDependencies: {},
            chartHooks: {},
          },
        }),
      ),
    ).not.toThrow()
  })

  it('rejects a non-object initialState.chartHooks when present', () => {
    expect(() =>
      assertValidLevel(validLevel({ initialState: { releases: {}, availableCharts: {}, chartHooks: [] } })),
    ).toThrow(/chartHooks/)
  })
})
