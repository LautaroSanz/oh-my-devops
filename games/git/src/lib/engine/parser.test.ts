import { describe, it, expect } from 'vitest'
import { parseCommand } from './parser'

describe('parseCommand', () => {
  it('returns null for empty input', () => {
    expect(parseCommand('')).toBeNull()
    expect(parseCommand('   ')).toBeNull()
  })

  it('rejects non-git commands', () => {
    expect(parseCommand('ls -la')).toBeNull()
    expect(parseCommand('helm install web nginx')).toBeNull()
  })

  it('rejects unknown git verbs', () => {
    expect(parseCommand('git init')).toBeNull()
    expect(parseCommand('git status')).toBeNull()
  })

  it('parses git add with a path', () => {
    expect(parseCommand('git add README.md')).toEqual({ verb: 'add', path: 'README.md' })
  })

  it('parses git add with a missing path, leaving it undefined', () => {
    expect(parseCommand('git add')).toEqual({ verb: 'add', path: undefined })
  })

  it('parses git commit with a quoted message', () => {
    expect(parseCommand('git commit -m "Primer commit"')).toEqual({ verb: 'commit', message: 'Primer commit' })
  })

  it('parses git commit with an unquoted single-word message', () => {
    expect(parseCommand('git commit -m fix')).toEqual({ verb: 'commit', message: 'fix' })
  })

  it('parses git commit with a missing -m flag, leaving the message undefined', () => {
    expect(parseCommand('git commit')).toEqual({ verb: 'commit', message: undefined })
  })

  it('parses git branch with a name', () => {
    expect(parseCommand('git branch feature')).toEqual({ verb: 'branch', name: 'feature' })
  })

  it('parses git checkout with a branch name', () => {
    expect(parseCommand('git checkout feature')).toEqual({ verb: 'checkout', name: 'feature' })
  })

  it('parses git merge with a branch name', () => {
    expect(parseCommand('git merge feature')).toEqual({ verb: 'merge', name: 'feature' })
  })

  it('parses git log with no arguments', () => {
    expect(parseCommand('git log')).toEqual({ verb: 'log' })
  })

  it('handles quoted paths with spaces', () => {
    expect(parseCommand('git add "release notes.md"')).toEqual({ verb: 'add', path: 'release notes.md' })
  })

  it('parses a lightweight git tag', () => {
    expect(parseCommand('git tag v1.0')).toEqual({
      verb: 'tag', name: 'v1.0', annotated: false, message: undefined,
    })
  })

  it('parses an annotated git tag', () => {
    expect(parseCommand('git tag -a v1.0 -m "Release 1.0"')).toEqual({
      verb: 'tag', name: 'v1.0', annotated: true, message: 'Release 1.0',
    })
  })

  it('parses git cherry-pick with a commit id', () => {
    expect(parseCommand('git cherry-pick c2')).toEqual({ verb: 'cherry-pick', commitId: 'c2' })
  })

  it('parses git reset --soft', () => {
    expect(parseCommand('git reset --soft c1')).toEqual({ verb: 'reset', mode: 'soft', commitId: 'c1' })
  })

  it('parses git reset --mixed', () => {
    expect(parseCommand('git reset --mixed c1')).toEqual({ verb: 'reset', mode: 'mixed', commitId: 'c1' })
  })

  it('parses git reset --hard', () => {
    expect(parseCommand('git reset --hard c1')).toEqual({ verb: 'reset', mode: 'hard', commitId: 'c1' })
  })

  it('parses a bare git reset as mixed mode', () => {
    expect(parseCommand('git reset c1')).toEqual({ verb: 'reset', mode: 'mixed', commitId: 'c1' })
  })

  it('parses git rebase with a branch name', () => {
    expect(parseCommand('git rebase main')).toEqual({ verb: 'rebase', name: 'main' })
  })

  it('parses git push with a remote and branch', () => {
    expect(parseCommand('git push origin main')).toEqual({ verb: 'push', remote: 'origin', name: 'main' })
  })

  it('parses a bare git push, defaulting the remote to origin', () => {
    expect(parseCommand('git push')).toEqual({ verb: 'push', remote: 'origin', name: undefined })
  })

  it('parses git fetch with a remote', () => {
    expect(parseCommand('git fetch origin')).toEqual({ verb: 'fetch', remote: 'origin' })
  })

  it('parses a bare git fetch, defaulting the remote to origin', () => {
    expect(parseCommand('git fetch')).toEqual({ verb: 'fetch', remote: 'origin' })
  })

  it('parses git pull with a remote and branch', () => {
    expect(parseCommand('git pull origin main')).toEqual({ verb: 'pull', remote: 'origin', name: 'main' })
  })
})
