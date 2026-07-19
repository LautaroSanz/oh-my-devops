import { describe, it, expect, vi } from 'vitest'
import { validateLevel, LevelValidationError } from './levelValidation'

function validRawLevel(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'test-level',
    title: 'Test',
    description: 'A test level',
    category: 'basics',
    initialState: {
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
      cwd: '/',
      processes: {},
      env: {},
    },
    objectives: [{ description: 'do a thing', check: { type: 'cwdEquals', path: '/' } }],
    hints: ['try this'],
    ...overrides,
  }
}

describe('validateLevel', () => {
  it('accepts a well-formed level and returns it typed as Level', () => {
    const level = validateLevel(validRawLevel(), 'test.json')
    expect(level.id).toBe('test-level')
  })

  it('accepts an optional maxCommands when it is a positive number', () => {
    const level = validateLevel(validRawLevel({ maxCommands: 3 }), 'test.json')
    expect(level.maxCommands).toBe(3)
  })

  it('throws when the raw value is not an object', () => {
    expect(() => validateLevel(null, 'test.json')).toThrow(LevelValidationError)
    expect(() => validateLevel('nope', 'test.json')).toThrow(LevelValidationError)
  })

  it('throws with the field name when id is missing', () => {
    const raw = validRawLevel({ id: undefined })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/field "id"/)
  })

  it('throws when category is not "basics" or "challenges"', () => {
    const raw = validRawLevel({ category: 'expert' })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/field "category"/)
  })

  it('throws when maxCommands is present but not a positive number', () => {
    const raw = validRawLevel({ maxCommands: 0 })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/field "maxCommands"/)
  })

  it('throws when initialState.filesystem is missing the root path', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/home': { type: 'dir', permissions: 'rwxr-xr-x' } },
        cwd: '/home',
        processes: {},
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/initialState\.filesystem/)
  })

  it('throws when a filesystem entry has an invalid permissions string', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/': { type: 'dir', permissions: 'not-valid' } },
        cwd: '/',
        processes: {},
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/permissions/)
  })

  it('throws when initialState.cwd does not exist in the filesystem', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
        cwd: '/nope',
        processes: {},
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/initialState\.cwd/)
  })

  it('throws when a process entry has an invalid status', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
        cwd: '/',
        processes: { '1': { name: 'worker', status: 'sleeping' } },
        env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/status/)
  })

  it('throws when objectives is empty', () => {
    const raw = validRawLevel({ objectives: [] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/objectives/)
  })

  it('throws when an objective check has an unknown type', () => {
    const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'teleport' } }] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/check\.type/)
  })

  it('throws when a commandRan check references an unknown verb', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'commandRan', verb: 'rm' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/verb/)
  })

  it('throws when a processStatus check has a non-numeric pid', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'processStatus', pid: '123', status: 'killed' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/pid/)
  })

  it('throws when an envVar check is missing value', () => {
    const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'envVar', name: 'X' } }] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/value/)
  })

  it('throws when hints is not an array of strings', () => {
    const raw = validRawLevel({ hints: ['ok', 42] })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/hints/)
  })

  it('accepts a symlink filesystem entry with a linkTarget', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: {
          '/': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/real' },
        },
        cwd: '/', processes: {}, env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).not.toThrow()
  })

  it('throws when a symlink entry is missing linkTarget', () => {
    const raw = validRawLevel({
      initialState: {
        filesystem: {
          '/': { type: 'dir', permissions: 'rwxr-xr-x' },
          '/atajo': { type: 'symlink', permissions: 'rwxrwxrwx' },
        },
        cwd: '/', processes: {}, env: {},
      },
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/linkTarget/)
  })

  it('accepts category "advanced"', () => {
    const raw = validRawLevel({ category: 'advanced' })
    expect(() => validateLevel(raw, 'test.json')).not.toThrow()
  })

  it('accepts a commandRan check referencing the new verbs (grep/find/ln/echo)', () => {
    for (const verb of ['grep', 'find', 'ln', 'echo']) {
      const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'commandRan', verb } }] })
      expect(() => validateLevel(raw, 'test.json')).not.toThrow()
    }
  })

  it('accepts a fileContentEquals check', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'fileContentEquals', path: '/out.txt', content: 'hola' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).not.toThrow()
  })

  it('throws when fileContentEquals is missing content', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'fileContentEquals', path: '/out.txt' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/content/)
  })

  it('accepts a symlinkTarget check', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'symlinkTarget', path: '/atajo', target: '/real' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).not.toThrow()
  })

  it('throws when symlinkTarget is missing target', () => {
    const raw = validRawLevel({
      objectives: [{ description: 'x', check: { type: 'symlinkTarget', path: '/atajo' } }],
    })
    expect(() => validateLevel(raw, 'test.json')).toThrow(/target/)
  })

  it('logs the error to the console before throwing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => validateLevel(validRawLevel({ id: undefined }), 'test.json')).toThrow()
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})
