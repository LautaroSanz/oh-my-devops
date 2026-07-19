// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import LevelSelect from './LevelSelect.svelte'
import { registerLevel } from '../lib/game/levelManager'
import { playerSave } from '../lib/stores/player'
import type { Level, LevelProgress } from '../lib/game/objectives'

// Closes a real verification gap, not a re-test of isLevelLocked (already unit-tested in
// levelLock.test.ts). This renders the actual LevelSelect.svelte and reads the real DOM, so it
// would fail if the lock wiring in the component itself ever silently broke -- the exact thing
// the Wave 2a design doc flagged as never having been exercised end to end.

function level(id: string, category: Level['category']): Level {
  return {
    id,
    title: `Title ${id}`,
    description: 'desc',
    category,
    initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' },
    objectives: [],
    hints: [],
  }
}

function completed(): LevelProgress {
  return { completed: true, stars: 3, hintsUsed: 0 }
}

function setSave(levels: Record<string, LevelProgress> = {}): void {
  playerSave.set({
    levels,
    achievements: [],
    totalScore: 0,
    stats: { commitsCreated: 0, branchesCreated: 0, mergesRun: 0, checkoutsRun: 0 },
    hasSeenOnboarding: false,
  })
}

beforeAll(() => {
  registerLevel(level('ls-basics-1', 'basics'))
  registerLevel(level('ls-challenges-1', 'challenges'))
  registerLevel(level('ls-advanced-1', 'advanced'))
})

let instance: ReturnType<typeof mount> | undefined

function render(): void {
  instance = mount(LevelSelect, { target: document.body })
  flushSync()
}

afterEach(() => {
  if (instance) unmount(instance)
  instance = undefined
  document.body.innerHTML = ''
})

function buttonFor(levelId: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(`Title ${levelId}`),
  )
  if (!button) throw new Error(`no rendered button found for level "${levelId}"`)
  return button as HTMLButtonElement
}

describe('LevelSelect lock chain (real rendered DOM)', () => {
  it('leaves basics unlocked and locks challenges/advanced with no saved progress', () => {
    setSave()
    render()

    expect(buttonFor('ls-basics-1').disabled).toBe(false)
    expect(buttonFor('ls-challenges-1').disabled).toBe(true)
    expect(buttonFor('ls-advanced-1').disabled).toBe(true)
    expect(buttonFor('ls-challenges-1').textContent).toContain('🔒')
    expect(buttonFor('ls-advanced-1').textContent).toContain('🔒')
  })

  it('unlocks challenges once every basics level is completed, advanced stays locked', () => {
    setSave({ 'ls-basics-1': completed() })
    render()

    expect(buttonFor('ls-challenges-1').disabled).toBe(false)
    expect(buttonFor('ls-challenges-1').textContent).not.toContain('🔒')
    expect(buttonFor('ls-advanced-1').disabled).toBe(true)
  })

  it('unlocks advanced once every basics and challenges level is completed', () => {
    setSave({ 'ls-basics-1': completed(), 'ls-challenges-1': completed() })
    render()

    expect(buttonFor('ls-advanced-1').disabled).toBe(false)
    expect(buttonFor('ls-advanced-1').textContent).not.toContain('🔒')
  })
})
