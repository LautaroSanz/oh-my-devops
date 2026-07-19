import { describe, it, expect } from 'vitest'
import { createGitState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { GitState } from './repo'

function stateWith(overrides: Partial<GitState> = {}): GitState {
  return {
    files: {},
    commits: {},
    branches: {},
    currentBranch: 'main',
    ...overrides,
  }
}

describe('applyCommand', () => {
  describe('add', () => {
    it('stages an untracked file', () => {
      const state = stateWith({ files: { 'README.md': 'untracked' } })
      const result = applyCommand(state, parseCommand('git add README.md')!)
      expect(result.error).toBeUndefined()
      expect(result.state.files['README.md']).toBe('staged')
    })

    it('stages a modified file', () => {
      const state = stateWith({ files: { 'README.md': 'modified' } })
      const result = applyCommand(state, parseCommand('git add README.md')!)
      expect(result.state.files['README.md']).toBe('staged')
    })

    it('is a no-op when the file is already staged', () => {
      const state = stateWith({ files: { 'README.md': 'staged' } })
      const result = applyCommand(state, parseCommand('git add README.md')!)
      expect(result.error).toBeUndefined()
      expect(result.state.files['README.md']).toBe('staged')
    })

    it('is a no-op when the file is already committed', () => {
      const state = stateWith({ files: { 'README.md': 'committed' } })
      const result = applyCommand(state, parseCommand('git add README.md')!)
      expect(result.error).toBeUndefined()
      expect(result.state.files['README.md']).toBe('committed')
    })

    it('errors when the file does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('git add missing.txt')!)
      expect(result.error).toBe(true)
    })

    it('never mutates state', () => {
      const state = stateWith({ files: { 'README.md': 'untracked' } })
      applyCommand(state, parseCommand('git add README.md')!)
      expect(state.files['README.md']).toBe('untracked')
    })
  })

  describe('commit', () => {
    it('creates the first commit with no parent', () => {
      const state = stateWith({ files: { 'README.md': 'staged' } })
      const result = applyCommand(state, parseCommand('git commit -m "Primer commit"')!)
      expect(result.error).toBeUndefined()
      expect(result.state.commits['c1']).toEqual({ id: 'c1', message: 'Primer commit', parent: null })
      expect(result.state.branches['main']).toBe('c1')
      expect(result.state.files['README.md']).toBe('committed')
    })

    it('creates a second commit whose parent is the previous head', () => {
      const state = stateWith({
        files: { 'README.md': 'committed', 'CHANGELOG.md': 'staged' },
        commits: { c1: { id: 'c1', message: 'Primer commit', parent: null } },
        branches: { main: 'c1' },
      })
      const result = applyCommand(state, parseCommand('git commit -m "Agrego changelog"')!)
      expect(result.state.commits['c2']).toEqual({ id: 'c2', message: 'Agrego changelog', parent: 'c1' })
      expect(result.state.branches['main']).toBe('c2')
    })

    it('errors when there is no message', () => {
      const state = stateWith({ files: { 'README.md': 'staged' } })
      const result = applyCommand(state, parseCommand('git commit')!)
      expect(result.error).toBe(true)
    })

    it('errors when the staging area is empty', () => {
      const state = stateWith({ files: { 'README.md': 'untracked' } })
      const result = applyCommand(state, parseCommand('git commit -m "nada"')!)
      expect(result.error).toBe(true)
    })
  })

  describe('branch', () => {
    it('creates a new branch pointing at the current head, without switching', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git branch feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['feature']).toBe('c1')
      expect(result.state.currentBranch).toBe('main')
    })

    it('errors when there are no commits yet', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('git branch feature')!)
      expect(result.error).toBe(true)
    })

    it('errors when the branch already exists', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1', feature: 'c1' } })
      const result = applyCommand(state, parseCommand('git branch feature')!)
      expect(result.error).toBe(true)
    })
  })

  describe('checkout', () => {
    it('switches the current branch', () => {
      const state = stateWith({ branches: { main: 'c1', feature: 'c1' } })
      const result = applyCommand(state, parseCommand('git checkout feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.currentBranch).toBe('feature')
    })

    it('errors when the branch does not exist', () => {
      const state = stateWith({ branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git checkout feature')!)
      expect(result.error).toBe(true)
    })
  })

  describe('merge', () => {
    it('fast-forwards the current branch to the target head', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c1', feature: 'c2' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git merge feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c2')
    })

    it('is a no-op when already up to date', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1', feature: 'c1' },
      })
      const result = applyCommand(state, parseCommand('git merge feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c1')
    })

    it('is a no-op when the target branch is already fully contained in the current branch', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c2', feature: 'c1' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git merge feature')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('Already up to date.')
      expect(result.state.branches['main']).toBe('c2')
    })

    it('errors when the branches have diverged', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
          c3: { id: 'c3', message: 'z', parent: 'c1' },
        },
        branches: { main: 'c2', feature: 'c3' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git merge feature')!)
      expect(result.error).toBe(true)
    })

    it('errors when the branch does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('git merge feature')!)
      expect(result.error).toBe(true)
    })

    it('fast-forwards when the current branch has no commits yet', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { feature: 'c1' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git merge feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c1')
    })
  })

  describe('tag', () => {
    it('errors when there is no tag name', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git tag')!)
      expect(result.error).toBe(true)
    })

    it('errors when there are no commits yet', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('git tag v1.0')!)
      expect(result.error).toBe(true)
    })

    it('errors when the tag name already exists', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1' },
        tags: { 'v1.0': { name: 'v1.0', commitId: 'c1' } },
      })
      const result = applyCommand(state, parseCommand('git tag v1.0')!)
      expect(result.error).toBe(true)
    })

    it('creates a lightweight tag at the current branch head, with no message field', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git tag v1.0')!)
      expect(result.error).toBeUndefined()
      expect(result.state.tags?.['v1.0']).toEqual({ name: 'v1.0', commitId: 'c1' })
    })

    it('creates an annotated tag with a message', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git tag -a v1.0 -m "Release 1.0"')!)
      expect(result.error).toBeUndefined()
      expect(result.state.tags?.['v1.0']).toEqual({ name: 'v1.0', commitId: 'c1', message: 'Release 1.0' })
    })

    it('never mutates state', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      applyCommand(state, parseCommand('git tag v1.0')!)
      expect(state.tags).toBeUndefined()
    })
  })

  describe('cherry-pick', () => {
    it('errors when there is no commit id', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git cherry-pick')!)
      expect(result.error).toBe(true)
    })

    it('errors when the commit id does not exist', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git cherry-pick c9')!)
      expect(result.error).toBe(true)
    })

    it('errors when the commit is already the current branch head', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git cherry-pick c1')!)
      expect(result.error).toBe(true)
    })

    it('errors when the commit is an ancestor of the current branch head', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c2' },
      })
      const result = applyCommand(state, parseCommand('git cherry-pick c1')!)
      expect(result.error).toBe(true)
    })

    it('replays a commit from another branch onto the current branch tip', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'base', parent: null },
          c2: { id: 'c2', message: 'feature work', parent: 'c1' },
        },
        branches: { main: 'c1', feature: 'c2' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git cherry-pick c2')!)
      expect(result.error).toBeUndefined()
      expect(result.state.commits['c3']).toEqual({ id: 'c3', message: 'feature work', parent: 'c1', replayedFrom: 'c2' })
      expect(result.state.branches['main']).toBe('c3')
      // original commit and branch are untouched
      expect(result.state.branches['feature']).toBe('c2')
    })

    it('never mutates state', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'base', parent: null },
          c2: { id: 'c2', message: 'feature work', parent: 'c1' },
        },
        branches: { main: 'c1', feature: 'c2' },
      })
      applyCommand(state, parseCommand('git cherry-pick c2')!)
      expect(state.commits['c3']).toBeUndefined()
      expect(state.branches['main']).toBe('c1')
    })
  })

  describe('reset', () => {
    function twoCommitState(overrides: Partial<GitState> = {}): GitState {
      return stateWith({
        commits: {
          c1: { id: 'c1', message: 'first', parent: null },
          c2: { id: 'c2', message: 'second', parent: 'c1' },
        },
        branches: { main: 'c2' },
        ...overrides,
      })
    }

    it('errors when there is no commit id', () => {
      const result = applyCommand(twoCommitState(), parseCommand('git reset --soft')!)
      expect(result.error).toBe(true)
    })

    it('errors when the commit id does not exist', () => {
      const result = applyCommand(twoCommitState(), parseCommand('git reset --soft c9')!)
      expect(result.error).toBe(true)
    })

    it('errors when the commit id is not an ancestor of the current head', () => {
      const state = twoCommitState({
        commits: {
          c1: { id: 'c1', message: 'first', parent: null },
          c2: { id: 'c2', message: 'second', parent: 'c1' },
          c3: { id: 'c3', message: 'sibling', parent: 'c1' },
        },
        branches: { main: 'c2' },
      })
      const result = applyCommand(state, parseCommand('git reset --soft c3')!)
      expect(result.error).toBe(true)
    })

    it('--soft moves the branch pointer, leaves a staged file staged, and produces no output (matches real git)', () => {
      const state = twoCommitState({ files: { 'a.txt': 'staged' } })
      const result = applyCommand(state, parseCommand('git reset --soft c1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c1')
      expect(result.state.files['a.txt']).toBe('staged')
      expect(result.output).toBe('')
    })

    it('--mixed unstages a staged file, leaving committed files untouched, and reports it real-git style', () => {
      const state = twoCommitState({ files: { 'a.txt': 'staged', 'b.txt': 'committed' } })
      const result = applyCommand(state, parseCommand('git reset --mixed c1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c1')
      expect(result.state.files['a.txt']).toBe('modified')
      expect(result.state.files['b.txt']).toBe('committed')
      expect(result.output).toBe('Unstaged changes after reset:\nM\ta.txt')
    })

    it('--mixed produces no output when there is nothing to unstage (matches real git)', () => {
      const state = twoCommitState({ files: { 'b.txt': 'committed' } })
      const result = applyCommand(state, parseCommand('git reset --mixed c1')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toBe('')
    })

    it('bare reset (default mixed) unstages a staged file', () => {
      const state = twoCommitState({ files: { 'a.txt': 'staged' } })
      const result = applyCommand(state, parseCommand('git reset c1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.files['a.txt']).toBe('modified')
      expect(result.output).toBe('Unstaged changes after reset:\nM\ta.txt')
    })

    it('--hard moves the pointer, discards staged and modified changes, and reports the target commit real-git style', () => {
      const state = twoCommitState({ files: { 'a.txt': 'staged', 'b.txt': 'modified' } })
      const result = applyCommand(state, parseCommand('git reset --hard c1')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c1')
      expect(result.state.files['a.txt']).toBe('committed')
      expect(result.state.files['b.txt']).toBe('committed')
      expect(result.output).toBe('HEAD is now at c1 first')
    })

    it('never mutates state', () => {
      const state = twoCommitState({ files: { 'a.txt': 'staged' } })
      applyCommand(state, parseCommand('git reset --hard c1')!)
      expect(state.branches['main']).toBe('c2')
      expect(state.files['a.txt']).toBe('staged')
    })
  })

  describe('rebase', () => {
    it('errors when the target branch does not exist', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git rebase feature')!)
      expect(result.error).toBe(true)
    })

    it('Case A: is a no-op when both branches are at the same commit, with real git wording', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1', feature: 'c1' },
      })
      const result = applyCommand(state, parseCommand('git rebase feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c1')
      expect(Object.keys(result.state.commits)).toHaveLength(1)
      expect(result.output).toBe('Current branch main is up to date.')
    })

    it('Case B: is a no-op when the target is already fully contained in the current branch, with real git wording', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c2', feature: 'c1' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git rebase feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c2')
      expect(Object.keys(result.state.commits)).toHaveLength(2)
      expect(result.output).toBe('Current branch main is up to date.')
    })

    it('Case C: fast-forwards when the current branch has no unique commits', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c1', feature: 'c2' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git rebase feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c2')
      expect(Object.keys(result.state.commits)).toHaveLength(2)
    })

    it('Case C: fast-forwards when the current branch has no commits at all yet', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { feature: 'c1' },
        currentBranch: 'main',
      })
      const result = applyCommand(state, parseCommand('git rebase feature')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c1')
    })

    it('Case D: replays diverged commits on top of the target, oldest first, with new sequential ids', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'base', parent: null },
          c2: { id: 'c2', message: 'main work', parent: 'c1' },
          c3: { id: 'c3', message: 'feature work 1', parent: 'c1' },
          c4: { id: 'c4', message: 'feature work 2', parent: 'c3' },
        },
        branches: { main: 'c2', feature: 'c4' },
        currentBranch: 'feature',
      })
      const result = applyCommand(state, parseCommand('git rebase main')!)
      expect(result.error).toBeUndefined()
      expect(result.state.commits['c5']).toEqual({ id: 'c5', message: 'feature work 1', parent: 'c2', replayedFrom: 'c3' })
      expect(result.state.commits['c6']).toEqual({ id: 'c6', message: 'feature work 2', parent: 'c5', replayedFrom: 'c4' })
      expect(result.state.branches['feature']).toBe('c6')
      // main (and the original c3/c4 commits) are untouched
      expect(result.state.branches['main']).toBe('c2')
      expect(result.state.commits['c3']).toEqual({ id: 'c3', message: 'feature work 1', parent: 'c1' })
    })

    it('never mutates state', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'base', parent: null },
          c2: { id: 'c2', message: 'main work', parent: 'c1' },
          c3: { id: 'c3', message: 'feature work', parent: 'c1' },
        },
        branches: { main: 'c2', feature: 'c3' },
        currentBranch: 'feature',
      })
      applyCommand(state, parseCommand('git rebase main')!)
      expect(state.branches['feature']).toBe('c3')
      expect(Object.keys(state.commits)).toHaveLength(3)
    })
  })

  describe('push', () => {
    it('errors when the remote does not exist', () => {
      const state = stateWith({ commits: { c1: { id: 'c1', message: 'x', parent: null } }, branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git push origin main')!)
      expect(result.error).toBe(true)
    })

    it('errors when the local branch does not exist', () => {
      const state = stateWith({ remotes: { origin: {} } })
      const result = applyCommand(state, parseCommand('git push origin main')!)
      expect(result.error).toBe(true)
    })

    it('first push sets the remote branch to the local head, with a real-git-shaped message', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1' },
        remotes: { origin: {} },
      })
      const result = applyCommand(state, parseCommand('git push origin main')!)
      expect(result.error).toBeUndefined()
      expect(result.state.remotes?.origin.main).toBe('c1')
      expect(result.output).toBe('To origin\n * [new branch]      main -> main')
    })

    it('is a no-op when the remote already matches the local head', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1' },
        remotes: { origin: { main: 'c1' } },
      })
      const result = applyCommand(state, parseCommand('git push origin main')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('up-to-date')
      expect(result.state.remotes?.origin.main).toBe('c1')
    })

    it('fast-forwards the remote when local is ahead, with a real-git-shaped range message', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c2' },
        remotes: { origin: { main: 'c1' } },
      })
      const result = applyCommand(state, parseCommand('git push origin main')!)
      expect(result.error).toBeUndefined()
      expect(result.state.remotes?.origin.main).toBe('c2')
      expect(result.output).toBe('To origin\n   c1..c2  main -> main')
    })

    it('rejects when the remote has commits the local branch does not, with a real-git-shaped message', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c1' },
        remotes: { origin: { main: 'c2' } },
      })
      const result = applyCommand(state, parseCommand('git push origin main')!)
      expect(result.error).toBe(true)
      expect(result.state.remotes?.origin.main).toBe('c2')
      expect(result.output).toBe('To origin\n ! [rejected]        main -> main (non-fast-forward, fetch first)')
    })

    it('never mutates state', () => {
      const state = stateWith({
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1' },
        remotes: { origin: {} },
      })
      applyCommand(state, parseCommand('git push origin main')!)
      expect(state.remotes?.origin.main).toBeUndefined()
    })
  })

  describe('fetch', () => {
    it('errors when the remote does not exist', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('git fetch origin')!)
      expect(result.error).toBe(true)
    })

    it('materializes a local tracking ref per remote branch, without touching local branches', () => {
      const state = stateWith({
        branches: { main: 'c1' },
        remotes: { origin: { main: 'c3', develop: 'c5' } },
      })
      const result = applyCommand(state, parseCommand('git fetch origin')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['origin/main']).toBe('c3')
      expect(result.state.branches['origin/develop']).toBe('c5')
      expect(result.state.branches['main']).toBe('c1')
    })
  })

  describe('pull', () => {
    it('errors when the remote does not exist', () => {
      const state = stateWith({ branches: { main: 'c1' } })
      const result = applyCommand(state, parseCommand('git pull origin main')!)
      expect(result.error).toBe(true)
    })

    it('fetches then fast-forwards local main when origin/main is ahead', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c1' },
        remotes: { origin: { main: 'c2' } },
      })
      const result = applyCommand(state, parseCommand('git pull origin main')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c2')
      expect(result.state.branches['origin/main']).toBe('c2')
    })

    it('is a no-op when local already has everything the remote has', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'x', parent: null },
          c2: { id: 'c2', message: 'y', parent: 'c1' },
        },
        branches: { main: 'c2' },
        remotes: { origin: { main: 'c1' } },
      })
      const result = applyCommand(state, parseCommand('git pull origin main')!)
      expect(result.error).toBeUndefined()
      expect(result.state.branches['main']).toBe('c2')
      expect(result.state.branches['origin/main']).toBe('c1')
    })
  })

  describe('log', () => {
    it('lists commits from the current branch head to the root, most recent first', () => {
      const state = stateWith({
        commits: {
          c1: { id: 'c1', message: 'Primer commit', parent: null },
          c2: { id: 'c2', message: 'Segundo commit', parent: 'c1' },
        },
        branches: { main: 'c2' },
      })
      const result = applyCommand(state, parseCommand('git log')!)
      const lines = result.output.split('\n')
      expect(lines[0]).toContain('c2')
      expect(lines[1]).toContain('c1')
    })

    it('reports no commits yet on an empty repo', () => {
      const state = stateWith({})
      const result = applyCommand(state, parseCommand('git log')!)
      expect(result.error).toBeUndefined()
      expect(result.output).toContain('No commits yet')
    })
  })

  it('createGitState returns an empty repo on main with no commits', () => {
    expect(createGitState()).toEqual({ files: {}, commits: {}, branches: {}, currentBranch: 'main' })
  })

  describe('nextCommitId (gapped commit map)', () => {
    it('derives the next id from the highest existing numeric suffix, not the commit count', () => {
      // a hand-built gap: 2 commits present (c1, c3), so count-based logic would compute "c3" next
      // and silently collide with the existing c3 entry -- the fix must derive "c4" instead.
      const state = stateWith({
        files: { 'a.txt': 'staged' },
        commits: {
          c1: { id: 'c1', message: 'first', parent: null },
          c3: { id: 'c3', message: 'third (gap before it)', parent: 'c1' },
        },
        branches: { main: 'c3' },
      })
      const result = applyCommand(state, parseCommand('git commit -m "fourth"')!)
      expect(result.error).toBeUndefined()
      expect(result.state.commits['c4']).toEqual({ id: 'c4', message: 'fourth', parent: 'c3' })
      expect(result.state.commits['c3']).toEqual({ id: 'c3', message: 'third (gap before it)', parent: 'c1' })
    })
  })
})
