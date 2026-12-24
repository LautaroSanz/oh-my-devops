# oh-my-git MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 2-8 modify a shared set of files sequentially and MUST run in order, never in parallel.**

**Goal:** Build a playable walking-skeleton of oh-my-git: parse 6 `git` CLI commands, simulate a file-tracking + commit-graph + branch lifecycle (add/commit/branch/checkout/merge/log) against immutable state, and let a player clear 4 basic levels through a terminal.

**Architecture:** SvelteKit 2 + Svelte 5 SPA (no server, no Tauri) — same pure-reducer engine pattern as `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`. Like IaC and Helm, Git has a real, stable, universal CLI to mirror — in fact the most universal of the whole ecosystem, since the command namespace (`git`) is the literal real-world CLI name rather than an invented domain name. This MVP uses a terminal-only interaction model — no new dashboard component, no file editor, no working-directory-per-branch simulation.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Vitest, `@xterm/xterm` + `@xterm/addon-fit`, `adapter-static` (SPA fallback mode), `pnpm`.

**Reference spec:** `docs/superpowers/specs/2026-07-16-oh-my-git-mvp-design.md`

## Global Constraints

- No Tauri. Web-only SPA via `adapter-static` with `fallback: 'index.html'`.
- Command grammar is exactly 6 verbs, all under the real `git` namespace: `add`, `commit`, `branch`, `checkout`, `merge`, `log`. No `status`/`diff`/`reset`/`push`/`pull` in this MVP — the working-directory file set is fixed per level.
- Commit ids are deterministic and sequential (`c1`, `c2`, `c3`, ...), derived from the count of existing commits — never random hashes, never `Math.random`.
- Merge is fast-forward only — no conflict machinery, no 3-way merge.
- Execution is fully synchronous and deterministic — no timers, no `Math.random`.
- No persistence, no `unlocks`/progression graph. All 4 levels are always selectable.
- No tutorial overlay, no achievements, no sandbox mode, no visual dashboard (terminal only).
- `GitState` updates are always immutable.
- Every step that changes code shows the complete code — no partial diffs, no "similar to Task N".

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `svelte.config.js`, `vite.config.js`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/app.html`, `src/app.css`, `src/routes/+layout.ts`, `src/routes/+layout.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Produces: a working `pnpm build` before any engine code exists. `src/app.css` exposes the Catppuccin Mocha CSS custom properties consumed by every later component.

Identical to the sibling `oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm` scaffolds, only the project name/description/title changed.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "oh-my-git",
  "version": "0.1.0",
  "description": "Aprendé Git / control de versiones jugando — sexto juego del ecosistema oh-my-devops",
  "type": "module",
  "private": true,
  "scripts": {
    "prepare": "svelte-kit sync",
    "dev": "vite dev",
    "build": "vite build",
    "preview": "vite preview",
    "check": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json",
    "check:watch": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json --watch",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "license": "UNLICENSED",
  "dependencies": {
    "@xterm/addon-fit": "^0.11.0",
    "@xterm/xterm": "^6.0.0"
  },
  "devDependencies": {
    "@sveltejs/adapter-static": "^3.0.10",
    "@sveltejs/kit": "^2.68.0",
    "@sveltejs/vite-plugin-svelte": "^5.0.0",
    "svelte": "^5.56.4",
    "svelte-check": "^4.0.0",
    "typescript": "~5.6.3",
    "vite": "^6.4.3",
    "vitest": "^4.1.9"
  }
}
```

- [ ] **Step 2: Create `svelte.config.js`**

```js
// SPA mode: the whole game runs client-side with an internal screen
// state-machine (no server, no per-route pages) — same pattern as the
// sibling oh-my-kube/oh-my-docker/oh-my-pipeline/oh-my-iac/oh-my-helm projects, minus Tauri.
import adapter from '@sveltejs/adapter-static'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({
      fallback: 'index.html',
    }),
  },
}

export default config
```

- [ ] **Step 3: Create `vite.config.js`**

```js
import { defineConfig } from 'vite'
import { sveltekit } from '@sveltejs/kit/vite'

export default defineConfig({
  plugins: [sveltekit()],
})
```

- [ ] **Step 4: Create `tsconfig.json`**

```json
{
  "extends": "./.svelte-kit/tsconfig.json",
  "compilerOptions": {
    "allowJs": true,
    "checkJs": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "sourceMap": true,
    "strict": true,
    "moduleResolution": "bundler"
  }
}
```

- [ ] **Step 5: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
})
```

- [ ] **Step 6: Create `.gitignore`**

```
node_modules
.svelte-kit
build
.env
.env.*
!.env.example
```

- [ ] **Step 7: Create `src/app.html`**

```html
<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>oh-my-git</title>
    %sveltekit.head%
  </head>
  <body data-sveltekit-preload-data="hover">
    <div style="display: contents">%sveltekit.body%</div>
  </body>
</html>
```

- [ ] **Step 8: Create `src/app.css`**

```css
:root {
  --bg: #1e1e2e;
  --bg-surface: #181825;
  --bg-overlay: #313244;
  --text: #cdd6f4;
  --text-muted: #a6adc8;
  --border: #45475a;
  --green: #a6e3a1;
  --red: #f38ba8;
  --yellow: #f9e2af;
  --blue: #89b4fa;
  --orange: #fab387;
  --purple: #cba6f7;

  color-scheme: dark;
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
  overflow: hidden;
}
```

- [ ] **Step 9: Create `src/routes/+layout.ts`**

```ts
export const ssr = false
```

- [ ] **Step 10: Create `src/routes/+layout.svelte`** (placeholder — level registration wired in Task 8)

```svelte
<script lang="ts">
  import '../app.css'
  import type { Snippet } from 'svelte'

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
```

- [ ] **Step 11: Create `src/routes/+page.svelte`** (placeholder — real screen switch wired in Task 8)

```svelte
<h1>oh-my-git</h1>
```

- [ ] **Step 12: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm install
```

- [ ] **Step 13: Verify the scaffold builds**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm build
```

Expected: build succeeds, `build/index.html` created.

- [ ] **Step 14: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add package.json svelte.config.js vite.config.js tsconfig.json vitest.config.ts .gitignore src pnpm-lock.yaml
git commit -m "chore: scaffold SvelteKit project (SPA, no Tauri)"
```

---

## Task 2: Engine types and command parser

**Files:**
- Create: `src/lib/engine/repo.ts`, `src/lib/engine/parser.ts`
- Test: `src/lib/engine/parser.test.ts`

**Interfaces:**
- Produces: `FileStatus`, `Commit`, `GitState`, `GitVerb`, `ParsedCommand`, `CommandResult` (consumed by every later task); `parseCommand(input: string): ParsedCommand | null`.

- [ ] **Step 1: Create `src/lib/engine/repo.ts`**

```ts
export type FileStatus = 'untracked' | 'staged' | 'committed' | 'modified'

export interface Commit {
  id: string
  message: string
  parent: string | null
}

export interface GitState {
  files: Record<string, FileStatus>
  commits: Record<string, Commit>
  branches: Record<string, string>
  currentBranch: string
}

export type GitVerb = 'add' | 'commit' | 'branch' | 'checkout' | 'merge' | 'log'

export interface ParsedCommand {
  verb: GitVerb
  path?: string
  message?: string
  name?: string
}

export interface CommandResult {
  state: GitState
  output: string
  error?: boolean
  clear?: boolean
}
```

- [ ] **Step 2: Write the failing tests for the parser**

Create `src/lib/engine/parser.test.ts`:

```ts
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
    expect(parseCommand('git push')).toBeNull()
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
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `./parser` module does not exist yet.

- [ ] **Step 4: Create `src/lib/engine/parser.ts`**

```ts
import type { ParsedCommand, GitVerb } from './repo'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'add', 'commit', 'branch', 'checkout', 'merge', 'log',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'git') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(2)

  switch (verb as GitVerb) {
    case 'add':
      return { verb: 'add', path: rest[0] }
    case 'commit': {
      const flagIndex = rest.indexOf('-m')
      const message = flagIndex !== -1 ? rest[flagIndex + 1] : undefined
      return { verb: 'commit', message }
    }
    case 'branch':
      return { verb: 'branch', name: rest[0] }
    case 'checkout':
      return { verb: 'checkout', name: rest[0] }
    case 'merge':
      return { verb: 'merge', name: rest[0] }
    case 'log':
      return { verb: 'log' }
  }
}

function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let inQuote: string | null = null

  for (const ch of input) {
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null
      } else {
        current += ch
      }
    } else if (ch === '"' || ch === "'") {
      inQuote = ch
    } else if (ch === ' ' || ch === '\t') {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }

  if (current) tokens.push(current)
  return tokens
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all `parseCommand` tests green.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/engine/repo.ts src/lib/engine/parser.ts src/lib/engine/parser.test.ts
git commit -m "feat: add engine types and command parser"
```

---

## Task 3: Simulator (file/commit/branch lifecycle logic)

**Files:**
- Create: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:**
- Consumes: `GitState`, `Commit`, `ParsedCommand`, `CommandResult` from `./repo` (Task 2); `parseCommand` from `./parser` (Task 2, tests only).
- Produces: `createGitState(): GitState`, `applyCommand(state: GitState, cmd: ParsedCommand): CommandResult`.

- [ ] **Step 1: Write the failing tests for the simulator**

Create `src/lib/engine/simulator.test.ts`:

```ts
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
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `./simulator` module does not exist yet.

- [ ] **Step 3: Create `src/lib/engine/simulator.ts`**

```ts
import type { GitState, Commit, ParsedCommand, CommandResult } from './repo'

export function createGitState(): GitState {
  return { files: {}, commits: {}, branches: {}, currentBranch: 'main' }
}

function nextCommitId(commits: Record<string, Commit>): string {
  return `c${Object.keys(commits).length + 1}`
}

function isAncestor(commits: Record<string, Commit>, ancestorId: string, descendantId: string): boolean {
  let cursor: string | null = descendantId
  while (cursor) {
    if (cursor === ancestorId) return true
    cursor = commits[cursor]?.parent ?? null
  }
  return false
}

function handleAdd(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: '"git add" requires a file path.', error: true }
  }

  const status = state.files[cmd.path]
  if (status === undefined) {
    return { state, output: `error: pathspec '${cmd.path}' did not match any files`, error: true }
  }

  if (status === 'staged' || status === 'committed') {
    return { state, output: `"${cmd.path}" is already up to date.` }
  }

  return {
    state: { ...state, files: { ...state.files, [cmd.path]: 'staged' } },
    output: `Added "${cmd.path}" to the staging area.`,
  }
}

function handleCommit(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.message) {
    return { state, output: '"git commit" requires a message (-m "...").', error: true }
  }

  const stagedPaths = Object.entries(state.files)
    .filter(([, status]) => status === 'staged')
    .map(([path]) => path)

  if (stagedPaths.length === 0) {
    return { state, output: 'nothing to commit, staging area is empty', error: true }
  }

  const parent = state.branches[state.currentBranch] ?? null
  const id = nextCommitId(state.commits)
  const commit: Commit = { id, message: cmd.message, parent }

  const files = { ...state.files }
  for (const path of stagedPaths) files[path] = 'committed'

  return {
    state: {
      ...state,
      files,
      commits: { ...state.commits, [id]: commit },
      branches: { ...state.branches, [state.currentBranch]: id },
    },
    output: `[${state.currentBranch} ${id}] ${cmd.message}`,
  }
}

function handleBranch(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git branch" requires a branch name.', error: true }
  }

  const head = state.branches[state.currentBranch]
  if (head === undefined) {
    return { state, output: 'Error: no commits yet on the current branch.', error: true }
  }

  if (state.branches[cmd.name] !== undefined) {
    return { state, output: `Error: branch "${cmd.name}" already exists.`, error: true }
  }

  return {
    state: { ...state, branches: { ...state.branches, [cmd.name]: head } },
    output: `Branch "${cmd.name}" created.`,
  }
}

function handleCheckout(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git checkout" requires a branch name.', error: true }
  }

  if (state.branches[cmd.name] === undefined) {
    return { state, output: `error: pathspec '${cmd.name}' did not match any branch`, error: true }
  }

  return {
    state: { ...state, currentBranch: cmd.name },
    output: `Switched to branch '${cmd.name}'`,
  }
}

function handleMerge(state: GitState, cmd: ParsedCommand): CommandResult {
  if (!cmd.name) {
    return { state, output: '"git merge" requires a branch name.', error: true }
  }

  const targetHead = state.branches[cmd.name]
  if (targetHead === undefined) {
    return { state, output: `Error: branch "${cmd.name}" does not exist.`, error: true }
  }

  const currentHead = state.branches[state.currentBranch]
  if (currentHead === targetHead) {
    return { state, output: 'Already up to date.' }
  }

  if (currentHead !== undefined && !isAncestor(state.commits, currentHead, targetHead)) {
    return {
      state,
      output: `Error: cannot fast-forward "${state.currentBranch}" to "${cmd.name}" — the branches have diverged (not supported in this MVP).`,
      error: true,
    }
  }

  return {
    state: { ...state, branches: { ...state.branches, [state.currentBranch]: targetHead } },
    output: `Fast-forward: "${state.currentBranch}" now at ${targetHead}.`,
  }
}

function handleLog(state: GitState): CommandResult {
  const head = state.branches[state.currentBranch]
  if (head === undefined) {
    return { state, output: 'No commits yet.' }
  }

  const lines: string[] = []
  let cursor: string | null = head
  while (cursor) {
    const commit = state.commits[cursor]
    if (!commit) break
    lines.push(`${commit.id} ${commit.message}`)
    cursor = commit.parent
  }

  return { state, output: lines.join('\n') }
}

export function applyCommand(state: GitState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'add': return handleAdd(state, cmd)
    case 'commit': return handleCommit(state, cmd)
    case 'branch': return handleBranch(state, cmd)
    case 'checkout': return handleCheckout(state, cmd)
    case 'merge': return handleMerge(state, cmd)
    case 'log': return handleLog(state)
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all `applyCommand` tests green, plus Task 2's parser tests still passing.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: add repository state simulator (add/commit/branch/checkout/merge/log)"
```

---

## Task 4: Objectives and level registry

**Files:**
- Create: `src/lib/game/objectives.ts`, `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:**
- Consumes: `GitState`, `ParsedCommand`, `GitVerb`, `FileStatus` from `../engine/repo` (Task 2).
- Produces: `ObjectiveCheck`, `Objective`, `Level` types; `checkObjective`, `checkAllObjectives`, `registerLevel`, `loadLevel`, `getAllLevels` — consumed by Task 5 and Task 6.

- [ ] **Step 1: Create `src/lib/game/objectives.ts`**

```ts
import type { GitState, GitVerb, FileStatus } from '../engine/repo'

export type ObjectiveCheck =
  | { type: 'fileStatus'; path: string; status: FileStatus }
  | { type: 'branchExists'; name: string }
  | { type: 'currentBranch'; name: string }
  | { type: 'branchHead'; name: string; commitId: string }
  | { type: 'commandRan'; verb: GitVerb; name?: string }

export interface Objective {
  description: string
  check: ObjectiveCheck
}

export interface Level {
  id: string
  title: string
  description: string
  initialState: GitState
  objectives: Objective[]
  hints: string[]
}
```

- [ ] **Step 2: Write the failing tests for `levelManager`**

Create `src/lib/game/levelManager.test.ts`:

```ts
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
      id: 'test-level', title: 'Test', description: '',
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
    const level: Level = { id: 'registry-test', title: 'RT', description: '', initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' }, objectives: [], hints: [] }
    registerLevel(level)
    expect(loadLevel('registry-test')).toEqual(level)
  })

  it('returns undefined for an unregistered id', () => {
    expect(loadLevel('does-not-exist')).toBeUndefined()
  })

  it('getAllLevels includes every registered level', () => {
    const level: Level = { id: 'registry-test-2', title: 'RT2', description: '', initialState: { files: {}, commits: {}, branches: {}, currentBranch: 'main' }, objectives: [], hints: [] }
    registerLevel(level)
    expect(getAllLevels().some((l) => l.id === 'registry-test-2')).toBe(true)
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `./levelManager` module does not exist yet.

- [ ] **Step 4: Create `src/lib/game/levelManager.ts`**

```ts
import type { GitState, ParsedCommand } from '../engine/repo'
import type { Level, ObjectiveCheck } from './objectives'

export function checkObjective(
  check: ObjectiveCheck,
  state: GitState,
  ranCommands: ParsedCommand[],
): boolean {
  switch (check.type) {
    case 'fileStatus':
      return state.files[check.path] === check.status
    case 'branchExists':
      return state.branches[check.name] !== undefined
    case 'currentBranch':
      return state.currentBranch === check.name
    case 'branchHead':
      return state.branches[check.name] === check.commitId
    case 'commandRan':
      return ranCommands.some(
        (cmd) => cmd.verb === check.verb && (!check.name || cmd.name === check.name),
      )
  }
}

export function checkAllObjectives(
  level: Level,
  state: GitState,
  ranCommands: ParsedCommand[],
): boolean[] {
  return level.objectives.map((obj) => checkObjective(obj.check, state, ranCommands))
}

const LEVEL_REGISTRY: Record<string, Level> = {}

export function registerLevel(level: Level): void {
  LEVEL_REGISTRY[level.id] = level
}

export function loadLevel(id: string): Level | undefined {
  return LEVEL_REGISTRY[id]
}

export function getAllLevels(): Level[] {
  return Object.values(LEVEL_REGISTRY)
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all `levelManager` tests green, plus every earlier test still passing.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/game/objectives.ts src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "feat: add objective checks and level registry"
```

---

## Task 5: Level content (4 basics levels)

**Files:**
- Create: `src/levels/basics-01.json`, `src/levels/basics-02.json`, `src/levels/basics-03.json`, `src/levels/basics-04.json`, `src/levels/index.ts`
- Test: `src/levels/index.test.ts`

**Interfaces:**
- Consumes: `Level` from `../lib/game/objectives` (Task 4); `registerLevel`, `getAllLevels`, `checkAllObjectives` from `../lib/game/levelManager` (Task 4); `parseCommand` from `../lib/engine/parser` (Task 2); `applyCommand` from `../lib/engine/simulator` (Task 3).
- Produces: `registerAllLevels(): void` — consumed by Task 7 and Task 8.

- [ ] **Step 1: Write the failing integration test**

Create `src/levels/index.test.ts` first:

```ts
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
}

describe('level content', () => {
  it('registers exactly 4 levels', () => {
    expect(getAllLevels().length).toBe(4)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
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
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: FAIL — `./index` module does not exist yet.

- [ ] **Step 3: Create `src/levels/basics-01.json`**

```json
{
  "id": "basics-01",
  "title": "Tu primer commit",
  "description": "Tenés un archivo nuevo sin trackear. Agregalo al staging area y commiteálo.",
  "initialState": {
    "files": { "README.md": "untracked" },
    "commits": {},
    "branches": {},
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Agregá README.md al staging area y commiteálo", "check": { "type": "fileStatus", "path": "README.md", "status": "committed" } },
    { "description": "Debe quedar un commit en main", "check": { "type": "branchHead", "name": "main", "commitId": "c1" } }
  ],
  "hints": ["Probá git add README.md", "git commit -m \"Primer commit\""]
}
```

- [ ] **Step 4: Create `src/levels/basics-02.json`**

```json
{
  "id": "basics-02",
  "title": "Crear una rama",
  "description": "Vas a probar una idea nueva sin tocar main. Creá la rama 'feature' y pasate a ella.",
  "initialState": {
    "files": { "README.md": "committed" },
    "commits": { "c1": { "id": "c1", "message": "Primer commit", "parent": null } },
    "branches": { "main": "c1" },
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Creá la rama 'feature'", "check": { "type": "branchExists", "name": "feature" } },
    { "description": "Pasate a la rama 'feature'", "check": { "type": "currentBranch", "name": "feature" } }
  ],
  "hints": ["Probá git branch feature", "git checkout feature"]
}
```

- [ ] **Step 5: Create `src/levels/basics-03.json`**

```json
{
  "id": "basics-03",
  "title": "Merge fast-forward",
  "description": "La rama 'feature' ya tiene un commit que main no tiene. Traelo a main con un merge.",
  "initialState": {
    "files": { "README.md": "committed", "feature.txt": "committed" },
    "commits": {
      "c1": { "id": "c1", "message": "Primer commit", "parent": null },
      "c2": { "id": "c2", "message": "Agrego feature.txt", "parent": "c1" }
    },
    "branches": { "main": "c1", "feature": "c2" },
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Mergeá 'feature' en 'main'", "check": { "type": "branchHead", "name": "main", "commitId": "c2" } }
  ],
  "hints": ["Ya estás parado en main", "Probá git merge feature"]
}
```

- [ ] **Step 6: Create `src/levels/basics-04.json`**

```json
{
  "id": "basics-04",
  "title": "Revisar el historial",
  "description": "Sumá un segundo commit y revisá el historial completo con git log.",
  "initialState": {
    "files": { "README.md": "committed", "CHANGELOG.md": "untracked" },
    "commits": { "c1": { "id": "c1", "message": "Primer commit", "parent": null } },
    "branches": { "main": "c1" },
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Agregá y commiteá CHANGELOG.md", "check": { "type": "branchHead", "name": "main", "commitId": "c2" } },
    { "description": "Revisá el historial con git log", "check": { "type": "commandRan", "verb": "log" } }
  ],
  "hints": ["Probá git add CHANGELOG.md", "git commit -m \"Agrego changelog\"", "git log"]
}
```

- [ ] **Step 7: Create `src/levels/index.ts`**

```ts
import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics-01.json'
import basics02 from './basics-02.json'
import basics03 from './basics-03.json'
import basics04 from './basics-04.json'

const ALL_LEVELS: Level[] = [
  basics01 as unknown as Level,
  basics02 as unknown as Level,
  basics03 as unknown as Level,
  basics04 as unknown as Level,
]

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
```

- [ ] **Step 8: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — `4 levels registered`, one passing test per level id, plus every earlier test still green.

- [ ] **Step 9: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/levels
git commit -m "feat: add 4 basics levels with solution-verification tests"
```

---

## Task 6: Stores (game state)

**Files:**
- Create: `src/lib/stores/git.ts`, `src/lib/stores/game.ts`
- Test: `src/lib/stores/game.test.ts`

**Interfaces:**
- Consumes: `GitState`, `CommandResult`, `ParsedCommand` from `../engine/repo` (Task 2); `parseCommand` from `../engine/parser` (Task 2); `applyCommand`, `createGitState` from `../engine/simulator` (Task 3); `checkAllObjectives` from `../game/levelManager` (Task 4); `Level` from `../game/objectives` (Task 4).
- Produces: `gitState`, `gameState`, `isLevelComplete`, `startLevel`, `executeCommand`, `setScreen` — consumed by Task 7 and Task 8.

Same store-testing convention as `oh-my-iac`/`oh-my-helm`: the orchestration layer (`game.ts`) gets its own test file since a whole-branch review of `oh-my-pipeline` flagged this exact layer as an under-tested seam in the first game that skipped it.

- [ ] **Step 1: Create `src/lib/stores/git.ts`**

```ts
import { writable } from 'svelte/store'
import type { GitState } from '../engine/repo'
import { createGitState } from '../engine/simulator'

export const gitState = writable<GitState>(createGitState())

export function resetGitState(initial?: GitState): void {
  gitState.set(initial ?? createGitState())
}
```

- [ ] **Step 2: Create `src/lib/stores/game.ts`**

```ts
import { writable, derived, get } from 'svelte/store'
import type { Level } from '../game/objectives'
import type { CommandResult, ParsedCommand } from '../engine/repo'
import { parseCommand } from '../engine/parser'
import { applyCommand } from '../engine/simulator'
import { checkAllObjectives } from '../game/levelManager'
import { gitState, resetGitState } from './git'

export type GameScreen = 'select' | 'game'

interface GameState {
  screen: GameScreen
  currentLevel: Level | null
  ranCommands: ParsedCommand[]
  objectiveResults: boolean[]
}

const initialGameState: GameState = {
  screen: 'select',
  currentLevel: null,
  ranCommands: [],
  objectiveResults: [],
}

export const gameState = writable<GameState>(initialGameState)

export const isLevelComplete = derived(
  gameState,
  ($g) => $g.objectiveResults.length > 0 && $g.objectiveResults.every(Boolean),
)

export function startLevel(level: Level): void {
  resetGitState(level.initialState)
  gameState.set({
    ...initialGameState,
    screen: 'game',
    currentLevel: level,
    objectiveResults: level.objectives.map(() => false),
  })
}

export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(gitState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const cmd = parseCommand(input)
  if (!cmd) return null

  const state = get(gitState)
  const result = applyCommand(state, cmd)
  gitState.set(result.state)

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, cmd]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, objectiveResults }
  })

  return result
}

export function setScreen(screen: GameScreen): void {
  gameState.update((g) => ({ ...g, screen }))
}
```

- [ ] **Step 3: Write the tests for the store**

Create `src/lib/stores/game.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { gameState, isLevelComplete, startLevel, executeCommand, setScreen } from './game'
import { gitState } from './git'
import type { Level } from '../game/objectives'

function testLevel(): Level {
  return {
    id: 'test-level',
    title: 'Test',
    description: '',
    initialState: {
      files: { 'README.md': 'untracked' },
      commits: {},
      branches: {},
      currentBranch: 'main',
    },
    objectives: [{ description: 'succeed', check: { type: 'fileStatus', path: 'README.md', status: 'staged' } }],
    hints: [],
  }
}

describe('startLevel', () => {
  it('resets git state and game state for the given level', () => {
    startLevel(testLevel())
    executeCommand('git add README.md')

    const otherLevel: Level = {
      ...testLevel(),
      id: 'other-level',
      initialState: {
        files: { 'CHANGELOG.md': 'committed' },
        commits: { c1: { id: 'c1', message: 'x', parent: null } },
        branches: { main: 'c1' },
        currentBranch: 'main',
      },
    }
    startLevel(otherLevel)

    expect(get(gameState).currentLevel?.id).toBe('other-level')
    expect(get(gameState).ranCommands).toEqual([])
    expect(get(gameState).objectiveResults).toEqual([false])
    expect(get(gitState).files['CHANGELOG.md']).toBe('committed')
  })
})

describe('executeCommand', () => {
  beforeEach(() => {
    startLevel(testLevel())
  })

  it('solves a level end-to-end and flips isLevelComplete', () => {
    executeCommand('git add README.md')

    expect(get(gameState).objectiveResults).toEqual([true])
    expect(get(isLevelComplete)).toBe(true)
  })

  it('does not add a failed command to ranCommands', () => {
    executeCommand('git checkout nope')

    expect(get(gameState).ranCommands).toEqual([])
  })

  it('adds a successful command to ranCommands', () => {
    executeCommand('git log')

    expect(get(gameState).ranCommands).toHaveLength(1)
    expect(get(gameState).ranCommands[0].verb).toBe('log')
  })

  it('handles the clear builtin without touching git state', () => {
    const before = get(gitState)
    const result = executeCommand('clear')

    expect(result?.clear).toBe(true)
    expect(get(gitState)).toEqual(before)
  })

  it('returns null for unparseable input', () => {
    expect(executeCommand('not a real command')).toBeNull()
  })
})

describe('setScreen', () => {
  it('updates the screen without touching other fields', () => {
    startLevel(testLevel())
    setScreen('select')

    expect(get(gameState).screen).toBe('select')
    expect(get(gameState).currentLevel?.id).toBe('test-level')
  })
})
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — all store tests green, plus every earlier test still passing.

- [ ] **Step 5: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/lib/stores
git commit -m "feat: add git and game state stores, with orchestration tests"
```

---

## Task 7: Terminal component

**Files:**
- Create: `src/components/Terminal.svelte`

**Interfaces:**
- Consumes: `executeCommand` from `../lib/stores/game` (Task 6).
- Produces: a `<Terminal />` component exposing `typeCommand(command: string): void` — consumed by Task 8.

No dedicated test file (xterm.js needs a real DOM surface; matches sibling-project convention).

- [ ] **Step 1: Create `src/components/Terminal.svelte`**

```svelte
<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import { Terminal } from '@xterm/xterm'
  import { FitAddon } from '@xterm/addon-fit'
  import '@xterm/xterm/css/xterm.css'
  import { executeCommand } from '../lib/stores/game'

  let terminalEl: HTMLDivElement
  let term: Terminal
  let fitAddon: FitAddon
  let currentLine = ''
  let history: string[] = []
  let historyIndex = -1

  const PROMPT = '$ '

  export function typeCommand(command: string): void {
    if (!term) return
    clearLine()
    currentLine = command
    term.write(command)
  }

  function clearLine() {
    for (let i = 0; i < currentLine.length; i++) {
      term.write('\b \b')
    }
  }

  onMount(() => {
    term = new Terminal({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
      theme: {
        background: '#1e1e2e',
        foreground: '#cdd6f4',
        cursor: '#f5e0dc',
        selectionBackground: '#585b70',
      },
      convertEol: true,
    })

    fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.open(terminalEl)
    fitAddon.fit()

    term.writeln('\x1b[1;36moh-my-git\x1b[0m — Aprendé Git de forma interactiva')
    term.writeln('Escribí \x1b[1mgit\x1b[0m para trackear archivos, commitear y manejar ramas.')
    term.write(PROMPT)

    term.onKey(({ key, domEvent }) => {
      const ev = domEvent

      if (ev.key === 'Enter') {
        term.writeln('')
        if (currentLine.trim()) {
          history = [...history, currentLine]
          historyIndex = history.length
          const result = executeCommand(currentLine)
          if (result) {
            if (result.clear) {
              term.clear()
            } else if (result.error) {
              term.writeln(`\x1b[31m${result.output}\x1b[0m`)
            } else {
              term.writeln(result.output)
            }
          } else {
            term.writeln(`\x1b[31mbash: ${currentLine.split(' ')[0]}: command not found\x1b[0m`)
          }
        }
        currentLine = ''
        term.write(PROMPT)
        return
      }

      if (ev.key === 'Backspace') {
        if (currentLine.length > 0) {
          currentLine = currentLine.slice(0, -1)
          term.write('\b \b')
        }
        return
      }

      if (ev.key === 'ArrowUp') {
        if (historyIndex > 0) {
          clearLine()
          historyIndex--
          currentLine = history[historyIndex]
          term.write(currentLine)
        }
        return
      }

      if (ev.key === 'ArrowDown') {
        clearLine()
        if (historyIndex < history.length - 1) {
          historyIndex++
          currentLine = history[historyIndex]
          term.write(currentLine)
        } else {
          historyIndex = history.length
          currentLine = ''
        }
        return
      }

      if (ev.ctrlKey || ev.altKey || ev.metaKey) return

      if (key.length === 1 && key.charCodeAt(0) >= 32) {
        currentLine += key
        term.write(key)
      }
    })

    const resizeObserver = new ResizeObserver(() => fitAddon.fit())
    resizeObserver.observe(terminalEl)

    return () => resizeObserver.disconnect()
  })

  onDestroy(() => {
    term?.dispose()
  })
</script>

<div class="terminal-container" bind:this={terminalEl}></div>

<style>
  .terminal-container {
    width: 100%;
    height: 100%;
    background: #1e1e2e;
    padding: 4px;
    box-sizing: border-box;
  }

  .terminal-container :global(.xterm) {
    height: 100%;
  }
</style>
```

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/components/Terminal.svelte
git commit -m "feat: add xterm.js terminal component"
```

---

## Task 8: Screens and routing

**Files:**
- Create: `src/screens/LevelSelect.svelte`, `src/screens/Game.svelte`
- Modify: `src/routes/+layout.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Consumes: `getAllLevels` from `../lib/game/levelManager` (Task 4); `registerAllLevels` from `../levels` (Task 5); `gameState`, `isLevelComplete`, `startLevel`, `setScreen` from `../lib/stores/game` (Task 6); `Terminal` component (Task 7).
- Produces: the complete playable app — Task 9 only verifies it.

No dedicated test file (leaf UI screens, same convention as sibling projects). No dashboard in this game — the terminal (`git log`) is the only way to inspect state, per the spec's decision to skip a visual dashboard for this MVP.

- [ ] **Step 1: Create `src/screens/LevelSelect.svelte`**

```svelte
<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'

  const levels = getAllLevels()
</script>

<div class="select-screen">
  <h1>oh-my-git</h1>
  <p>Elegí un nivel para empezar</p>
  <ul>
    {#each levels as level (level.id)}
      <li>
        <button onclick={() => startLevel(level)}>
          <span class="title">{level.title}</span>
          <span class="desc">{level.description}</span>
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .select-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 100vh;
    padding: 48px 16px;
    gap: 8px;
    overflow-y: auto;
  }

  h1 { font-size: 28px; }

  p { color: var(--text-muted); margin-bottom: 24px; }

  ul {
    list-style: none;
    width: 100%;
    max-width: 480px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  button {
    width: 100%;
    text-align: left;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px 16px;
    color: var(--text);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  button:hover { border-color: var(--blue); }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }
</style>
```

- [ ] **Step 2: Create `src/screens/Game.svelte`**

```svelte
<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, setScreen } from '../lib/stores/game'
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">{$gameState.currentLevel?.title ?? ''}</span>
  </header>

  <div class="main-area">
    <p class="description">{$gameState.currentLevel?.description ?? ''}</p>
    <ul class="objectives">
      {#each $gameState.currentLevel?.objectives ?? [] as objective, i}
        <li class:done={$gameState.objectiveResults[i]}>
          <span class="check">{$gameState.objectiveResults[i] ? '✓' : '○'}</span>
          {objective.description}
        </li>
      {/each}
    </ul>
    {#if $isLevelComplete}
      <p class="complete">¡Nivel completo!</p>
    {/if}
    <details class="hints">
      <summary>Ver pistas</summary>
      <ul>
        {#each $gameState.currentLevel?.hints ?? [] as hint}
          <li>{hint}</li>
        {/each}
      </ul>
    </details>
  </div>

  <div class="terminal-area">
    <Terminal />
  </div>
</div>

<style>
  .game-layout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    height: 40px;
    flex-shrink: 0;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
  }

  .back {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 14px;
  }

  .back:hover { color: var(--text); }

  .title { font-weight: bold; font-size: 16px; }

  .main-area {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    min-height: 0;
  }

  .description { color: var(--text-muted); margin-bottom: 16px; }

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; }

  .objectives li { display: flex; align-items: center; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .complete { color: var(--green); font-weight: bold; margin-top: 16px; }

  .hints { margin-top: 16px; color: var(--text-muted); }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
```

- [ ] **Step 3: Replace `src/routes/+layout.svelte`**

```svelte
<script lang="ts">
  import '../app.css'
  import { registerAllLevels } from '../levels'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
```

- [ ] **Step 4: Replace `src/routes/+page.svelte`**

```svelte
<script lang="ts">
  import { gameState } from '../lib/stores/game'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
</script>

{#if $gameState.screen === 'game'}
  <Game />
{:else}
  <LevelSelect />
{/if}
```

- [ ] **Step 5: Run the full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: PASS — same tests as Task 6 (this task adds no `.test.ts` files).

- [ ] **Step 6: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 7: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add src/screens src/routes
git commit -m "feat: add level select and game screens, wire up routing"
```

---

## Task 9: Full verification and README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm test
```

Expected: all tests pass — parser (Task 2), simulator (Task 3), levelManager (Task 4), level content (Task 5), stores (Task 6).

- [ ] **Step 2: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 3: Production build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm build
```

Expected: build succeeds.

```bash
grep -q "sveltekit" /home/lautaro/Documentos/GitHub/oh-my-git/build/index.html && echo "OK: build output present"
```

Expected output: `OK: build output present`

- [ ] **Step 4: Manual smoke check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
pnpm preview &
sleep 2
curl -s http://localhost:4173/ | grep -q "oh-my-git" && echo "OK: preview serves the app"
kill %1
```

Expected output: `OK: preview serves the app`

- [ ] **Step 5: Create `README.md`**

```markdown
# oh-my-git

Sexto juego del ecosistema oh-my-devops — aprendé Git / control de versiones jugando, con un CLI simulado que usa los verbos reales de `git`.

## MVP actual

- Motor de comandos: `git add`, `commit`, `branch`, `checkout`, `merge`, `log`.
- Ejecución 100% síncrona y determinística — IDs de commit secuenciales (`c1`, `c2`, ...), nunca hashes aleatorios.
- 4 niveles básicos: primer commit, crear y cambiar de rama, merge fast-forward, revisar historial.
- Solo terminal (xterm.js) — sin dashboard visual, sin editor de archivos, sin remotos ni Pull Requests todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-git-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

\`\`\`bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
\`\`\`
```

- [ ] **Step 6: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git add README.md
git commit -m "docs: add README for oh-my-git MVP"
```

- [ ] **Step 7: Confirm final state**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-git
git log --oneline
git status
```

Expected: 11 commits total (spec, plan, and Tasks 1-9's commits), clean working tree.

---

## Out of scope (confirmed in spec, not implemented here)

- `git status`/`git diff`/`git reset`/`push`/`pull` as playable commands — the grammar is exactly the 6 verbs defined above.
- Non-fast-forward merges, 3-way merge, and conflict resolution — merge only advances the pointer when possible, no conflict machinery.
- Working-directory-per-branch simulation — `files` is a single shared map; `checkout` only changes `currentBranch`, it never rewrites file state per branch.
- Real file editing (creating/modifying file contents) — the set of paths and their narrative content are fixed per level, same criterion as the fixed chart catalog in `oh-my-helm` and the fixed resources in `oh-my-iac`.
- `Remote`/`Pull Request` as a command mechanic (`push`/`pull`/`fetch`/PRs) — stays as thematic flavor in level descriptions, not as verbs.
- Tauri, tutorial overlay, achievements, sandbox mode, save/load, level unlock progression.
- Visual dashboard — the terminal (`git log`) is the only inspection surface.
- Time-based/async execution — everything resolves synchronously in one command; commit ids are derived from the existing commit count, never `Math.random` or timers.
- Updating `gameUrl`/`gameStatus` for the `git` node in the `oh-my-devops` hub.
