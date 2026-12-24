import { describe, it, expect } from 'vitest'
import { assertValidLevel, LevelValidationError } from './levelValidation'

function validLevelData(): Record<string, unknown> {
  return {
    id: 'test-level',
    title: 'Test',
    description: 'desc',
    category: 'basics',
    initialState: {
      files: { 'a.txt': 'untracked' },
      commits: { c1: { id: 'c1', message: 'x', parent: null } },
      branches: { main: 'c1' },
      currentBranch: 'main',
    },
    objectives: [{ description: 'do it', check: { type: 'currentBranch', name: 'main' } }],
    hints: ['hint 1'],
    maxCommands: 5,
  }
}

describe('assertValidLevel', () => {
  it('accepts a well-formed level and returns it unchanged', () => {
    const data = validLevelData()
    expect(assertValidLevel(data)).toEqual(data)
  })

  it('accepts a level with category "advanced"', () => {
    const data = validLevelData()
    data.category = 'advanced'
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('accepts a level without the optional maxCommands field', () => {
    const data = validLevelData()
    delete data.maxCommands
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('throws when the level is not an object', () => {
    expect(() => assertValidLevel('not an object')).toThrow(LevelValidationError)
  })

  it('throws naming the field when id is missing', () => {
    const data = validLevelData()
    delete data.id
    expect(() => assertValidLevel(data)).toThrow(/field "id"/)
  })

  it('throws naming the level id when category is invalid', () => {
    const data = validLevelData()
    data.category = 'not-a-real-category'
    expect(() => assertValidLevel(data)).toThrow(/Invalid level "test-level": field "category"/)
  })

  it('throws when initialState.files has an invalid status value', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    ;(initialState.files as Record<string, unknown>)['a.txt'] = 'not-a-status'
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.files\["a\.txt"\]"/)
  })

  it('throws when a commit is missing required fields', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    ;(initialState.commits as Record<string, unknown>).c1 = { id: 'c1' }
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.commits\["c1"\]"/)
  })

  it('throws when currentBranch is missing', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    delete initialState.currentBranch
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.currentBranch"/)
  })

  it('throws when an objective check has an unknown type', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'not-a-real-check' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.type"/)
  })

  it('throws when a fileStatus check has an invalid status', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'fileStatus', path: 'a.txt', status: 'bogus' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.status"/)
  })

  it('throws when a commandRan check has an unknown verb', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'clone' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.verb"/)
  })

  it('throws when hints is not an array of strings', () => {
    const data = validLevelData()
    data.hints = ['ok', 42]
    expect(() => assertValidLevel(data)).toThrow(/field "hints"/)
  })

  it('throws when maxCommands is present but not a number', () => {
    const data = validLevelData()
    data.maxCommands = 'five'
    expect(() => assertValidLevel(data)).toThrow(/field "maxCommands"/)
  })

  it('accepts a commandRan check for the tag verb', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'tag' }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('accepts a commandRan check for the cherry-pick verb', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'cherry-pick' }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('accepts a commandRan check for the reset verb', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'reset' }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('accepts a commandRan check for the rebase verb', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'commandRan', verb: 'rebase' }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('accepts commandRan checks for push, fetch, and pull', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    for (const verb of ['push', 'fetch', 'pull']) {
      objectives[0].check = { type: 'commandRan', verb }
      expect(() => assertValidLevel(data)).not.toThrow()
    }
  })

  it('accepts a remoteBranchHead check', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'remoteBranchHead', remote: 'origin', branch: 'main', commitId: 'c1' }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('throws when a remoteBranchHead check is missing a field', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'remoteBranchHead', remote: 'origin', branch: 'main' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.commitId"/)
  })

  it('accepts a well-formed initialState.remotes', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    initialState.remotes = { origin: { main: 'c1' } }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('throws when initialState.remotes has a malformed leaf', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    initialState.remotes = { origin: { main: 42 } }
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.remotes\["origin"\]\["main"\]"/)
  })

  it('accepts a tagExists check', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'tagExists', name: 'v1.0' }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('accepts a tagPoints check', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'tagPoints', name: 'v1.0', commitId: 'c1' }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('throws when a tagPoints check is missing commitId', () => {
    const data = validLevelData()
    const objectives = data.objectives as Record<string, unknown>[]
    objectives[0].check = { type: 'tagPoints', name: 'v1.0' }
    expect(() => assertValidLevel(data)).toThrow(/field "objectives\[0\]\.check\.commitId"/)
  })

  it('accepts a well-formed initialState.tags', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    initialState.tags = { 'v1.0': { name: 'v1.0', commitId: 'c1' } }
    expect(() => assertValidLevel(data)).not.toThrow()
  })

  it('throws when initialState.tags has a malformed entry', () => {
    const data = validLevelData()
    const initialState = data.initialState as Record<string, unknown>
    initialState.tags = { 'v1.0': { name: 'v1.0' } }
    expect(() => assertValidLevel(data)).toThrow(/field "initialState\.tags\["v1\.0"\]"/)
  })
})
