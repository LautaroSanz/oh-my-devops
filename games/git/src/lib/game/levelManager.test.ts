import { describe, it, expect } from 'vitest'
import { checkObjective, checkAllObjectives, registerLevel, loadLevel, getAllLevels } from './levelManager'
import type { GitState, ParsedCommand } from '../engine/repo'
import type { Level } from './objectives'

describe('checkObjective', () => {
  it('fileStatus matches a file in the expected status', () => {
    const state: GitState = { files: { 'README.md': 'committed' }, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkObjective({ type: 'fileStatus', path: 'README.md', status: 'committed' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'fileStatus', path: 'README.md', status: 'staged' }, state, [])).toBe(false)
  })

  it('fileStatus is false when the file does not exist', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkObjective({ type: 'fileStatus', path: 'README.md', status: 'committed' }, state, [])).toBe(false)
  })

  it('branchExists matches an existing branch', () => {
    const state: GitState = { files: {}, commits: {}, branches: { main: 'c1', feature: 'c1' }, currentBranch: 'main' }
    expect(checkObjective({ type: 'branchExists', name: 'feature' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'branchExists', name: 'other' }, state, [])).toBe(false)
  })

  it('currentBranch matches the active branch', () => {
    const state: GitState = { files: {}, commits: {}, branches: { main: 'c1' }, currentBranch: 'feature' }
    expect(checkObjective({ type: 'currentBranch', name: 'feature' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'currentBranch', name: 'main' }, state, [])).toBe(false)
  })

  it('branchHead matches the commit id a branch points to', () => {
    const state: GitState = { files: {}, commits: {}, branches: { main: 'c2' }, currentBranch: 'main' }
    expect(checkObjective({ type: 'branchHead', name: 'main', commitId: 'c2' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'branchHead', name: 'main', commitId: 'c1' }, state, [])).toBe(false)
  })

  it('branchHead is false when the branch does not exist', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkObjective({ type: 'branchHead', name: 'main', commitId: 'c1' }, state, [])).toBe(false)
  })

  it('tagExists matches an existing tag', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main', tags: { 'v1.0': { name: 'v1.0', commitId: 'c1' } } }
    expect(checkObjective({ type: 'tagExists', name: 'v1.0' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'tagExists', name: 'v2.0' }, state, [])).toBe(false)
  })

  it('tagExists is false when there are no tags at all', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkObjective({ type: 'tagExists', name: 'v1.0' }, state, [])).toBe(false)
  })

  it('tagPoints matches the commit id a tag points to', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main', tags: { 'v1.0': { name: 'v1.0', commitId: 'c2' } } }
    expect(checkObjective({ type: 'tagPoints', name: 'v1.0', commitId: 'c2' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'tagPoints', name: 'v1.0', commitId: 'c1' }, state, [])).toBe(false)
  })

  it('tagPoints is false when the tag does not exist', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkObjective({ type: 'tagPoints', name: 'v1.0', commitId: 'c1' }, state, [])).toBe(false)
  })

  it('remoteBranchHead matches the commit id a remote branch points to', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main', remotes: { origin: { main: 'c2' } } }
    expect(checkObjective({ type: 'remoteBranchHead', remote: 'origin', branch: 'main', commitId: 'c2' }, state, [])).toBe(true)
    expect(checkObjective({ type: 'remoteBranchHead', remote: 'origin', branch: 'main', commitId: 'c1' }, state, [])).toBe(false)
  })

  it('remoteBranchHead is false when the remote or branch does not exist', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main', remotes: { origin: { main: 'c2' } } }
    expect(checkObjective({ type: 'remoteBranchHead', remote: 'upstream', branch: 'main', commitId: 'c2' }, state, [])).toBe(false)
    expect(checkObjective({ type: 'remoteBranchHead', remote: 'origin', branch: 'develop', commitId: 'c2' }, state, [])).toBe(false)
  })

  it('remoteBranchHead is false when there are no remotes at all', () => {
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkObjective({ type: 'remoteBranchHead', remote: 'origin', branch: 'main', commitId: 'c1' }, state, [])).toBe(false)
  })

  it('commandRan matches a successfully-run verb, optionally scoped by name', () => {
    const ranCommands: ParsedCommand[] = [{ verb: 'checkout', name: 'feature' }]
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkObjective({ type: 'commandRan', verb: 'checkout' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'checkout', name: 'feature' }, state, ranCommands)).toBe(true)
    expect(checkObjective({ type: 'commandRan', verb: 'checkout', name: 'main' }, state, ranCommands)).toBe(false)
    expect(checkObjective({ type: 'commandRan', verb: 'log' }, state, ranCommands)).toBe(false)
  })
})

describe('checkAllObjectives', () => {
  it('returns a boolean per objective in order', () => {
    const level: Level = {
      id: 'test-level', title: 'Test', description: '', category: 'basics',
      initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' },
      objectives: [
        { description: 'a', check: { type: 'currentBranch', name: 'main' } },
        { description: 'b', check: { type: 'currentBranch', name: 'feature' } },
      ],
      hints: [],
    }
    const state: GitState = { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
    expect(checkAllObjectives(level, state, [])).toEqual([true, false])
  })
})

describe('level registry', () => {
  it('registers and loads a level by id', () => {
    const level: Level = { id: 'registry-test', title: 'RT', description: '', category: 'basics', initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', category: 'basics', initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })

  it('throws instead of registering a malformed level', () => {
    expect(() => registerLevel({ id: 'bad-level' })).toThrow(/Invalid level "bad-level"/)
    expect(loadLevel('bad-level')).toBeUndefined()
  })
})
