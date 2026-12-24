import { describe, it, expect } from 'vitest'
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommand } from '../lib/engine/parser'
import { applyCommand } from '../lib/engine/simulator'
import type { GitState, ParsedCommand } from '../lib/engine/repo'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  'basics-01': ['git add README.md', 'git commit -m "Primer commit"'],
  'basics-02': ['git branch feature', 'git checkout feature'],
  'basics-03': ['git merge feature'],
  'basics-04': ['git add CHANGELOG.md', 'git commit -m "Agrego changelog"', 'git log'],
  'challenges-01': [
    'git branch feature-a',
    'git checkout feature-a',
    'git add feature-a.txt',
    'git commit -m "Trabajo en feature-a"',
    'git branch feature-b',
    'git checkout feature-b',
    'git add feature-b.txt',
    'git commit -m "Trabajo en feature-b"',
    'git checkout main',
    'git merge feature-a',
    'git merge feature-b',
  ],
  'challenges-02': [
    'git branch hotfix-1',
    'git checkout hotfix-1',
    'git add hotfix-1.txt',
    'git commit -m "Fix 1"',
    'git checkout main',
    'git merge hotfix-1',
    'git branch hotfix-2',
    'git checkout hotfix-2',
    'git add hotfix-2.txt',
    'git commit -m "Fix 2"',
    'git checkout main',
    'git merge hotfix-2',
    'git branch hotfix-3',
    'git checkout hotfix-3',
    'git add hotfix-3.txt',
    'git commit -m "Fix 3"',
    'git checkout main',
    'git merge hotfix-3',
  ],
  'challenges-03': [
    'git checkout staging',
    'git add staging.txt',
    'git commit -m "Cambio en staging"',
    'git checkout hotfix',
    'git add hotfix.txt',
    'git commit -m "Cambio en hotfix"',
    'git checkout staging',
  ],
  'challenges-04': [
    'git branch auth',
    'git checkout auth',
    'git add auth.txt',
    'git commit -m "Modulo de auth"',
    'git checkout main',
    'git merge auth',
    'git branch billing',
    'git checkout billing',
    'git add billing.txt',
    'git commit -m "Modulo de billing"',
    'git checkout main',
    'git merge billing',
    'git log',
  ],
  'advanced-01': ['git tag v1.0'],
  'advanced-02': ['git add CHANGELOG.md', 'git commit -m "Preparar release 1.0"', 'git tag -a v1.0 -m "Release 1.0"'],
  'advanced-03': [
    'git checkout hotfix',
    'git add hotfix.txt',
    'git commit -m "Fix critico de seguridad"',
    'git checkout main',
    'git cherry-pick c2',
  ],
  'advanced-04': ['git reset --soft c1'],
  'advanced-05': ['git reset c1'],
  'advanced-06': ['git reset --hard c1'],
  'advanced-07': [
    'git add feature.txt',
    'git commit -m "Trabajo en feature"',
    'git checkout main',
    'git add main-update.txt',
    'git commit -m "Actualizacion en main"',
    'git checkout feature',
    'git rebase main',
  ],
  'advanced-08': ['git push origin main', 'git add a.txt', 'git commit -m "Nueva funcionalidad"', 'git push origin main'],
  'advanced-09': ['git fetch origin', 'git merge origin/main'],
  'advanced-10': [
    'git checkout hotfix',
    'git add hotfix.txt',
    'git commit -m "Fix critico"',
    'git checkout release-prep',
    'git add release-notes.txt',
    'git commit -m "Notas de release"',
    'git checkout main',
    'git cherry-pick c2',
    'git checkout release-prep',
    'git rebase main',
    'git checkout main',
    'git merge release-prep',
    'git tag -a v2.0 -m "Release 2.0"',
    'git push origin main',
  ],
}

describe('level content', () => {
  it('registers exactly 18 levels', () => {
    expect(getAllLevels().length).toBe(18)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  it('every challenge/advanced level declares maxCommands matching its scripted solution length', () => {
    for (const level of getAllLevels()) {
      if (level.category !== 'challenges' && level.category !== 'advanced') continue
      expect(level.maxCommands).toBe(SOLUTIONS[level.id].length)
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: GitState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const cmd = parseCommand(input)
        if (!cmd) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommand(state, cmd)
        state = result.state
        if (!result.error) ranCommands.push(cmd)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})
