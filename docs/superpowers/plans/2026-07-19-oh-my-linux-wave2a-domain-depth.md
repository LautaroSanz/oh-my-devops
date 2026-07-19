# oh-my-linux Wave 2a (profundidad de dominio) — Implementation Plan

> **For agentic workers:** Use `superpowers:test-driven-development` per task. Tasks 1-9 touch a shared, growing set of files and MUST run in order (each task's tests assume the previous task's types/functions exist). Tasks 10-11 (levels, UI text) can happen after Task 9 in any order relative to each other, but still after it.

**Goal:** Add 6 domain-depth mechanics to `oh-my-linux` — pipes, redirection (+`echo`), `grep`, `find`, symlinks (`ln -s`), environment variable expansion — plus 2 new `ObjectiveCheck` variants and a third level tier `advanced` (9 new levels, gated behind completing all `challenges`), without touching any of the 8 existing level JSON files or breaking any existing test.

**Reference spec:** `docs/superpowers/specs/2026-07-19-oh-my-linux-wave2a-domain-depth-design.md`

## Global Constraints

- **Enum allowlist rule (the risk check for this repo):** `levelValidation.ts` validates via 3 strict `Set<string>` allowlists (`VALID_ENTRY_TYPES`, `VALID_VERBS`, `VALID_CHECK_TYPES`) plus an inline `VALID_CATEGORIES` set — NOT via field-by-field reconstruction (it ends with `return level as unknown as Level`, so fields are never silently stripped). The risk here is the opposite and LOUD, not silent: forgetting to add a new enum value to its `Set` makes `registerAllLevels()` throw at import time for any level that uses it. Every task below that introduces a new enum value (`'symlink'`, the 4 new verbs, the 2 new check types, `'advanced'`) updates its `Set` in `levelValidation.ts` in the SAME task/commit — never deferred to a later task.
- No new top-level key on `LinuxState` — symlinks live inside the existing `filesystem` map. `createLinuxState()` in `simulator.test.ts` keeps passing unmodified.
- No existing required field changes shape. New fields are optional additions; new enum members are additive union widenings, never renamed/removed cases.
- Zero edits to `src/levels/basics-*.json` or `challenges-*.json`. Only `src/levels/index.test.ts` (a test file, not level content) is edited, to switch its solution-runner to the pipeline API.
- `parseCommand(input): ParsedCommand | null` keeps its exact signature and behavior — never touched at the call-signature level, only internally refactored to share a private `parseTokens` helper with the new `parseCommandLine`.
- `applyCommand(state, cmd, stdin?)` gains one optional trailing parameter — all ~30 existing 2-arg call sites in `simulator.test.ts` keep compiling and behaving identically.
- No timers, `Math.random()`, or background/async execution — everything here is synchronous function composition.
- After EVERY task: run `pnpm test` and `pnpm check` and confirm 0 failures / 0 type errors, AND confirm the "registers exactly 8 levels" / "solving X satisfies all objectives" tests for the 8 pre-existing levels in `index.test.ts` are still green (they will be, until Task 10 adds the 9 new ones and bumps that assertion to 17 — call that out explicitly in Task 10).
- Commit after each task with a conventional-commit message, matching this repo's existing style (`feat:`, `test:`, `docs:`).

---

## Task 1: Extend engine types (additive only)

**Files:** Edit `src/lib/engine/filesystem.ts`

**Steps:**
1. Add `'symlink'` to `EntryType`.
2. Add `linkTarget?: string` to `FileSystemEntry`.
3. Add `'grep' | 'find' | 'ln' | 'echo'` to `LinuxVerb`.
4. Add `pattern?: string`, `linkTarget?: string`, `text?: string` to `ParsedCommand`.
5. Add new interfaces `RedirectSpec { mode: 'overwrite' | 'append'; path: string }` and `CommandLine { stages: ParsedCommand[]; redirect?: RedirectSpec }`.
6. Run `pnpm check` — expect PASS (pure type additions, nothing consumes the new fields yet, nothing is now invalid because all additions are optional/union-widening).
7. Run `pnpm test` — expect PASS, 152 tests, unchanged.
8. Commit: `feat: add symlink/pipe/redirect/grep/find/ln/echo types`

No test file for this task — it is pure type surface consumed by every later task's tests.

---

## Task 2: Parser — refactor to shared token parsing + new verbs + `parseCommandLine`

**Files:** Edit `src/lib/engine/parser.ts`; Edit `src/lib/engine/parser.test.ts`

**Step 1 — write failing tests.** Append to `parser.test.ts` (do not touch existing tests — they must keep passing unmodified as the refactor-safety net):

```ts
describe('new verbs', () => {
  it('parses grep with a pattern and a file', () => {
    expect(parseCommand('grep error log.txt')).toEqual({ verb: 'grep', pattern: 'error', path: 'log.txt' })
  })

  it('parses grep with only a pattern, leaving path undefined (piped usage)', () => {
    expect(parseCommand('grep error')).toEqual({ verb: 'grep', pattern: 'error', path: undefined })
  })

  it('parses find with a path and -name pattern', () => {
    expect(parseCommand('find /srv -name "*.log"')).toEqual({ verb: 'find', path: '/srv', pattern: '*.log' })
  })

  it('parses find with only -name pattern, searching from cwd', () => {
    expect(parseCommand('find -name config.txt')).toEqual({ verb: 'find', path: undefined, pattern: 'config.txt' })
  })

  it('parses ln -s with a target and link name', () => {
    expect(parseCommand('ln -s /var/log/real.log shortcut.log')).toEqual({
      verb: 'ln', linkTarget: '/var/log/real.log', path: 'shortcut.log',
    })
  })

  it('parses ln without -s as an unsupported/empty form', () => {
    expect(parseCommand('ln real.log shortcut.log')).toEqual({ verb: 'ln', linkTarget: undefined, path: undefined })
  })

  it('parses echo joining all remaining tokens with a space', () => {
    expect(parseCommand('echo hello world')).toEqual({ verb: 'echo', text: 'hello world' })
  })

  it('parses echo with a quoted argument as one token', () => {
    expect(parseCommand('echo "hello world"')).toEqual({ verb: 'echo', text: 'hello world' })
  })

  it('parses echo with no arguments as empty text', () => {
    expect(parseCommand('echo')).toEqual({ verb: 'echo', text: '' })
  })
})

describe('parseCommandLine', () => {
  it('parses a single command with no pipe or redirect the same as parseCommand', () => {
    expect(parseCommandLine('ls')).toEqual({ stages: [{ verb: 'ls' }], redirect: undefined })
  })

  it('returns null for empty input', () => {
    expect(parseCommandLine('   ')).toBeNull()
  })

  it('splits two stages on a pipe', () => {
    expect(parseCommandLine('cat log.txt | grep error')).toEqual({
      stages: [
        { verb: 'cat', path: 'log.txt' },
        { verb: 'grep', pattern: 'error', path: undefined },
      ],
      redirect: undefined,
    })
  })

  it('splits three stages on two pipes', () => {
    const result = parseCommandLine('ls | grep foo | grep bar')
    expect(result?.stages).toHaveLength(3)
  })

  it('returns null when a stage is empty (leading/trailing/double pipe)', () => {
    expect(parseCommandLine('ls | | grep x')).toBeNull()
    expect(parseCommandLine('| ls')).toBeNull()
    expect(parseCommandLine('ls |')).toBeNull()
  })

  it('parses an overwrite redirect', () => {
    expect(parseCommandLine('echo hola > out.txt')).toEqual({
      stages: [{ verb: 'echo', text: 'hola' }],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
  })

  it('parses an append redirect', () => {
    expect(parseCommandLine('echo hola >> out.txt')).toEqual({
      stages: [{ verb: 'echo', text: 'hola' }],
      redirect: { mode: 'append', path: 'out.txt' },
    })
  })

  it('combines a pipe with a trailing redirect', () => {
    expect(parseCommandLine('cat log.txt | grep error > errors.txt')).toEqual({
      stages: [
        { verb: 'cat', path: 'log.txt' },
        { verb: 'grep', pattern: 'error', path: undefined },
      ],
      redirect: { mode: 'overwrite', path: 'errors.txt' },
    })
  })

  it('returns null when redirect has no target path', () => {
    expect(parseCommandLine('echo hola >')).toBeNull()
  })

  it('returns null when any stage does not parse', () => {
    expect(parseCommandLine('ls | sudo rm')).toBeNull()
  })
})
```

**Step 2 — run to see it fail:** `pnpm test` — FAIL (`grep`/`find`/`ln`/`echo` unknown verbs return `null`; `parseCommandLine` doesn't exist).

**Step 3 — implement.** Rewrite `parser.ts`:

```ts
import type { ParsedCommand, LinuxVerb, CommandLine, RedirectSpec } from './filesystem'

const VALID_VERBS: ReadonlySet<string> = new Set([
  'ls', 'cd', 'cat', 'chmod', 'ps', 'kill', 'export',
  'grep', 'find', 'ln', 'echo',
])

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  return parseTokens(tokenize(trimmed))
}

function parseTokens(tokens: string[]): ParsedCommand | null {
  const verb = tokens[0]
  if (!VALID_VERBS.has(verb)) return null

  const rest = tokens.slice(1)

  switch (verb as LinuxVerb) {
    case 'ls':
      return { verb: 'ls' }
    case 'cd':
      return { verb: 'cd', path: rest[0] }
    case 'cat':
      return { verb: 'cat', path: rest[0] }
    case 'chmod':
      return { verb: 'chmod', mode: rest[0], path: rest[1] }
    case 'ps':
      return { verb: 'ps' }
    case 'kill': {
      const parsed = rest[0] !== undefined ? Number(rest[0]) : NaN
      return { verb: 'kill', pid: Number.isInteger(parsed) ? parsed : undefined }
    }
    case 'export': {
      const token = rest[0]
      if (token === undefined) return { verb: 'export', varName: undefined, varValue: undefined }
      const eq = token.indexOf('=')
      if (eq === -1) return { verb: 'export', varName: token, varValue: undefined }
      return { verb: 'export', varName: token.slice(0, eq), varValue: token.slice(eq + 1) }
    }
    case 'grep':
      return { verb: 'grep', pattern: rest[0], path: rest[1] }
    case 'find': {
      if (rest[0] === '-name') return { verb: 'find', pattern: rest[1] }
      if (rest[1] === '-name') return { verb: 'find', path: rest[0], pattern: rest[2] }
      return { verb: 'find', path: rest[0], pattern: undefined }
    }
    case 'ln': {
      if (rest[0] === '-s') return { verb: 'ln', linkTarget: rest[1], path: rest[2] }
      return { verb: 'ln', linkTarget: undefined, path: undefined }
    }
    case 'echo':
      return { verb: 'echo', text: rest.join(' ') }
  }
}

export function parseCommandLine(input: string): CommandLine | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  let tokens = tokenize(trimmed)
  let redirect: RedirectSpec | undefined

  const redirectIdx = tokens.findIndex((t) => t === '>' || t === '>>')
  if (redirectIdx !== -1) {
    const mode = tokens[redirectIdx] === '>>' ? 'append' : 'overwrite'
    const path = tokens[redirectIdx + 1]
    if (!path || redirectIdx + 2 < tokens.length) return null
    redirect = { mode, path }
    tokens = tokens.slice(0, redirectIdx)
  }

  const stageGroups: string[][] = [[]]
  for (const token of tokens) {
    if (token === '|') {
      stageGroups.push([])
    } else {
      stageGroups[stageGroups.length - 1].push(token)
    }
  }

  if (stageGroups.some((group) => group.length === 0)) return null

  const stages: ParsedCommand[] = []
  for (const group of stageGroups) {
    const parsed = parseTokens(group)
    if (!parsed) return null
    stages.push(parsed)
  }

  return { stages, redirect }
}

function tokenize(input: string): string[] {
  // unchanged from the existing implementation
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

**Step 4 — run to see it pass:** `pnpm test` — expect all `parser.test.ts` tests green (old + new), `pnpm check` clean.

**Step 5 — commit:** `feat: add grep/find/ln/echo verbs and pipe/redirect parsing`

---

## Task 3: Simulator — symlink dereference + new verb handlers + env expansion + pipeline

**Files:** Edit `src/lib/engine/simulator.ts`; Edit `src/lib/engine/simulator.test.ts`

**Step 1 — write failing tests.** Append new `describe` blocks to `simulator.test.ts` covering (do not modify any existing test):

- `resolveEntry`/dereference via `cd`/`cat` through a symlink-to-dir and symlink-to-file (including a 2-hop chain), a dangling symlink error, and a self-referential loop error.
- `ls` printing `name -> target` for a symlink entry.
- `chmod` erroring on a path that resolves to a symlink.
- `handleLn`: creates a symlink entry, errors on missing operands, errors on an existing path, allows a dangling target.
- `handleEcho`: returns its `text` verbatim, including empty string.
- `handleGrep`: filters a file's lines by substring (with permission-denied/no-such-file/is-a-directory errors matching `cat`'s), and filters `stdin` when no `path` is given; errors when neither `path` nor `stdin` are present.
- `handleFind`: finds by exact name and by `*` glob under a path, sorted, empty when nothing matches, errors when the base path doesn't exist.
- Env var expansion: `cd $HOME` moves into the directory named by `env.HOME`; `${VAR}` form; undefined var expands to empty string; expansion happens for `path`/`pattern`/`text`/`linkTarget`/`varValue`; a literal `$` with no matching identifier is left untouched.
- `applyCommandLine`: single command behaves like `applyCommand`; a 2-stage pipe passes stdout as stdin; a pipeline stops at the first error and does not run later stages; a successful pipeline with a redirect writes the file and returns empty output; `>>` appends with a newline separator when there was existing content; redirect to an existing directory errors; redirect to a symlink errors.

Representative excerpt (the full block is larger — write all of the above, following this repo's existing `describe`/`it` style and the `stateWith(overrides)` helper already in the file, extended with a `filesystem` entry for a symlink where needed):

```ts
describe('symlinks', () => {
  it('cd follows a symlink to its real directory', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs' },
      },
    })
    const result = applyCommand(state, parseCommand('cd atajo')!)
    expect(result.state.cwd).toBe('/home/user/docs')
  })

  it('cat follows a symlink to its real file', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/link.txt': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs/config.txt' },
      },
    })
    const result = applyCommand(state, parseCommand('cat link.txt')!)
    expect(result.output).toBe('puerto=8080')
  })

  it('errors with No such file or directory for a dangling symlink', () => {
    const state = stateWith({
      filesystem: { ...stateWith().filesystem, '/home/user/roto': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/no/existe' } },
    })
    const result = applyCommand(state, parseCommand('cat roto')!)
    expect(result.error).toBe(true)
  })

  it('errors on a symlink loop instead of hanging', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/a': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/b' },
        '/home/user/b': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/a' },
      },
    })
    const result = applyCommand(state, parseCommand('cat a')!)
    expect(result.error).toBe(true)
  })

  it('ls shows a symlink with -> target notation', () => {
    const state = stateWith({
      cwd: '/home/user',
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs' },
      },
    })
    const result = applyCommand(state, parseCommand('ls')!)
    expect(result.output).toContain('atajo -> /home/user/docs')
  })

  it('chmod refuses to operate on a symlink', () => {
    const state = stateWith({
      filesystem: { ...stateWith().filesystem, '/home/user/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs' } },
    })
    const result = applyCommand(state, parseCommand('chmod 644 atajo')!)
    expect(result.error).toBe(true)
  })
})

describe('ln', () => {
  it('creates a symlink entry', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln -s docs/config.txt atajo.txt')!)
    expect(result.error).toBeUndefined()
    expect(result.state.filesystem['/home/user/atajo.txt']).toEqual({
      type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs/config.txt',
    })
  })

  it('allows a dangling target', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln -s /no/existe fantasma')!)
    expect(result.error).toBeUndefined()
  })

  it('errors when the link path already exists', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln -s docs/config.txt docs')!)
    expect(result.error).toBe(true)
  })

  it('errors on missing operands (no -s)', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('ln docs/config.txt atajo.txt')!)
    expect(result.error).toBe(true)
  })
})

describe('echo', () => {
  it('prints its text verbatim', () => {
    const result = applyCommand(stateWith(), parseCommand('echo hola mundo')!)
    expect(result.output).toBe('hola mundo')
  })

  it('prints an empty line with no arguments', () => {
    const result = applyCommand(stateWith(), parseCommand('echo')!)
    expect(result.output).toBe('')
    expect(result.error).toBeUndefined()
  })
})

describe('grep', () => {
  it('filters lines of a file by substring', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/log.txt': { type: 'file', permissions: 'rw-r--r--', content: 'ok\nerror: disk full\nok\nerror: timeout' },
      },
    })
    const result = applyCommand(state, parseCommand('grep error log.txt')!)
    expect(result.output).toBe('error: disk full\nerror: timeout')
  })

  it('filters stdin when no path is given', () => {
    const result = applyCommand(stateWith(), { verb: 'grep', pattern: 'error' }, 'ok\nerror: x\nok')
    expect(result.output).toBe('error: x')
  })

  it('errors when neither path nor stdin is available', () => {
    const result = applyCommand(stateWith(), { verb: 'grep', pattern: 'error' })
    expect(result.error).toBe(true)
  })

  it('respects permission checks like cat', () => {
    const result = applyCommand(stateWith(), parseCommand('grep clave secreto.txt')!)
    expect(result.error).toBe(true)
  })
})

describe('find', () => {
  it('finds a file by exact name under a path', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /home -name config.txt')!)
    expect(result.output).toBe('/home/user/docs/config.txt')
  })

  it('finds by glob pattern', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /home -name "*.txt"')!)
    expect(result.output.split('\n').sort()).toEqual(
      ['/home/user/docs/config.txt', '/home/user/secreto.txt'].sort(),
    )
  })

  it('searches from cwd when no path is given', () => {
    const state = stateWith({ cwd: '/home/user/docs' })
    const result = applyCommand(state, parseCommand('find -name config.txt')!)
    expect(result.output).toBe('/home/user/docs/config.txt')
  })

  it('returns empty output when nothing matches', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /home -name nope.txt')!)
    expect(result.output).toBe('')
  })

  it('errors when the base path does not exist', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('find /nope -name x')!)
    expect(result.error).toBe(true)
  })
})

describe('env var expansion', () => {
  it('expands $VAR in a cd path', () => {
    const state = stateWith({ env: { HOME: '/home/user/docs' } })
    const result = applyCommand(state, parseCommand('cd $HOME')!)
    expect(result.state.cwd).toBe('/home/user/docs')
  })

  it('expands ${VAR} form', () => {
    const state = stateWith({ env: { HOME: '/home/user/docs' } })
    const result = applyCommand(state, parseCommand('cd ${HOME}')!)
    expect(result.state.cwd).toBe('/home/user/docs')
  })

  it('expands an undefined variable to an empty string', () => {
    const state = stateWith()
    const result = applyCommand(state, parseCommand('cd $NOPE')!)
    expect(result.state.cwd).toBe('/home/user') // resolvePath('', cwd) is a no-op relative segment
  })

  it('never mutates the original ParsedCommand object', () => {
    const state = stateWith({ env: { HOME: '/home/user/docs' } })
    const cmd = parseCommand('cd $HOME')!
    applyCommand(state, cmd)
    expect(cmd.path).toBe('$HOME')
  })
})

describe('applyCommandLine', () => {
  it('behaves like applyCommand for a single non-piped, non-redirected stage', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('ls')!] })
    expect(result.output).toBe(applyCommand(state, parseCommand('ls')!).output)
  })

  it('pipes the output of the first stage into the second as stdin', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/log.txt': { type: 'file', permissions: 'rw-r--r--', content: 'ok\nerror: x' },
      },
    })
    const result = applyCommandLine(state, {
      stages: [parseCommand('cat log.txt')!, parseCommand('grep error')!],
    })
    expect(result.output).toBe('error: x')
  })

  it('stops the pipeline at the first error', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('cat nope.txt')!, parseCommand('grep x')!],
    })
    expect(result.error).toBe(true)
  })

  it('writes a redirect to a new file on success', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo hola')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.output).toBe('')
    expect(result.state.filesystem['/home/user/out.txt'].content).toBe('hola')
  })

  it('appends with a newline separator when the file already has content', () => {
    const state = stateWith({
      filesystem: { ...stateWith().filesystem, '/home/user/out.txt': { type: 'file', permissions: 'rw-r--r--', content: 'linea1' } },
    })
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo linea2')!],
      redirect: { mode: 'append', path: 'out.txt' },
    })
    expect(result.state.filesystem['/home/user/out.txt'].content).toBe('linea1\nlinea2')
  })

  it('errors when redirecting to an existing directory', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('echo x')!], redirect: { mode: 'overwrite', path: 'docs' } })
    expect(result.error).toBe(true)
  })
})
```

**Step 2 — run to see it fail:** `pnpm test` — FAIL (no `resolveEntry`, no new handlers, no expansion, no `applyCommandLine` exported yet).

**Step 3 — implement `simulator.ts`.** Add, alongside the existing code:

```ts
const MAX_SYMLINK_DEPTH = 10

function resolveEntry(state: LinuxState, path: string): { entry: FileSystemEntry; path: string } | undefined {
  let current = path
  for (let i = 0; i < MAX_SYMLINK_DEPTH; i++) {
    const entry = state.filesystem[current]
    if (!entry) return undefined
    if (entry.type !== 'symlink') return { entry, path: current }
    current = entry.linkTarget!
  }
  return undefined
}

const ENV_VAR_PATTERN = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g

function expandEnvVars(value: string | undefined, env: Record<string, string>): string | undefined {
  if (value === undefined) return undefined
  return value.replace(ENV_VAR_PATTERN, (_match, braced, bare) => env[braced ?? bare] ?? '')
}

function expandCommand(cmd: ParsedCommand, env: Record<string, string>): ParsedCommand {
  return {
    ...cmd,
    path: expandEnvVars(cmd.path, env),
    pattern: expandEnvVars(cmd.pattern, env),
    text: expandEnvVars(cmd.text, env),
    linkTarget: expandEnvVars(cmd.linkTarget, env),
    varValue: expandEnvVars(cmd.varValue, env),
  }
}

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`^${escaped}$`)
}

function handleLn(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.linkTarget || !cmd.path) {
    return { state, output: 'ln: usage: ln -s TARGET LINK_NAME', error: true }
  }

  const linkPath = resolvePath(state.cwd, cmd.path)
  if (state.filesystem[linkPath]) {
    return { state, output: `ln: ${cmd.path}: File exists`, error: true }
  }

  const targetPath = resolvePath(state.cwd, cmd.linkTarget)
  const entry: FileSystemEntry = { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: targetPath }

  return {
    state: { ...state, filesystem: { ...state.filesystem, [linkPath]: entry } },
    output: '',
  }
}

function handleEcho(cmd: ParsedCommand, state: LinuxState): CommandResult {
  return { state, output: cmd.text ?? '' }
}

function handleGrep(state: LinuxState, cmd: ParsedCommand, stdin?: string): CommandResult {
  if (!cmd.pattern) return { state, output: 'grep: missing pattern operand', error: true }

  if (cmd.path) {
    const target = resolvePath(state.cwd, cmd.path)
    const resolved = resolveEntry(state, target)
    if (!resolved) return { state, output: `grep: ${cmd.path}: No such file or directory`, error: true }
    if (resolved.entry.type !== 'file') return { state, output: `grep: ${cmd.path}: Is a directory`, error: true }
    if (resolved.entry.permissions[0] !== 'r') return { state, output: `grep: ${cmd.path}: Permission denied`, error: true }
    const lines = (resolved.entry.content ?? '').split('\n').filter((line) => line.includes(cmd.pattern!))
    return { state, output: lines.join('\n') }
  }

  if (stdin === undefined) return { state, output: 'grep: no input', error: true }
  const lines = stdin.split('\n').filter((line) => line.includes(cmd.pattern!))
  return { state, output: lines.join('\n') }
}

function handleFind(state: LinuxState, cmd: ParsedCommand): CommandResult {
  const basePath = cmd.path ? resolvePath(state.cwd, cmd.path) : state.cwd
  if (!state.filesystem[basePath]) {
    return { state, output: `find: '${cmd.path}': No such file or directory`, error: true }
  }
  if (!cmd.pattern) return { state, output: 'find: missing -name pattern', error: true }

  const regex = globToRegExp(cmd.pattern)
  const prefix = basePath === '/' ? '/' : `${basePath}/`
  const matches = Object.keys(state.filesystem)
    .filter((path) => path === basePath || path.startsWith(prefix))
    .filter((path) => regex.test(path.slice(path.lastIndexOf('/') + 1)))
    .sort()

  return { state, output: matches.join('\n') }
}
```

Update `handleCd`/`handleCat` to call `resolveEntry` instead of a direct `state.filesystem[target]` lookup (same error messages, same shape, just via the resolved entry — see spec Decision 9). Update `handleLs` to print `${entry.permissions}  ${name} -> ${entry.linkTarget}` for `type === 'symlink'` entries. Add an early symlink check at the top of `handleChmod`:

```ts
const currentEntry = state.filesystem[resolvePath(state.cwd, cmd.path ?? '')]
if (currentEntry?.type === 'symlink') {
  return { state, output: `chmod: ${cmd.path}: cannot operate on a symbolic link`, error: true }
}
```

Update `applyCommand`'s signature and switch:

```ts
export function applyCommand(state: LinuxState, cmd: ParsedCommand, stdin?: string): CommandResult {
  const expanded = expandCommand(cmd, state.env)
  switch (expanded.verb) {
    case 'ls': return handleLs(state)
    case 'cd': return handleCd(state, expanded)
    case 'cat': return handleCat(state, expanded)
    case 'chmod': return handleChmod(state, expanded)
    case 'ps': return handlePs(state)
    case 'kill': return handleKill(state, expanded)
    case 'export': return handleExport(state, expanded)
    case 'grep': return handleGrep(state, expanded, stdin)
    case 'find': return handleFind(state, expanded)
    case 'ln': return handleLn(state, expanded)
    case 'echo': return handleEcho(expanded, state)
  }
}
```

Add `applyCommandLine` and a private `writeRedirect`:

```ts
function writeRedirect(state: LinuxState, redirect: RedirectSpec, content: string): CommandResult {
  const target = resolvePath(state.cwd, redirect.path)
  const existing = state.filesystem[target]

  if (existing?.type === 'dir') return { state, output: `bash: ${redirect.path}: Is a directory`, error: true }
  if (existing?.type === 'symlink') {
    return { state, output: `bash: ${redirect.path}: redirection to a symlink is not supported`, error: true }
  }

  const newContent =
    redirect.mode === 'append' && existing?.content ? `${existing.content}\n${content}` : content
  const entry: FileSystemEntry = { type: 'file', permissions: existing?.permissions ?? 'rw-r--r--', content: newContent }

  return { state: { ...state, filesystem: { ...state.filesystem, [target]: entry } }, output: '' }
}

export function applyCommandLine(state: LinuxState, line: CommandLine): CommandResult {
  let currentState = state
  let output = ''

  for (let i = 0; i < line.stages.length; i++) {
    const result = applyCommand(currentState, line.stages[i], i === 0 ? undefined : output)
    currentState = result.state
    output = result.output
    if (result.error) return { state: currentState, output, error: true }
  }

  if (line.redirect) return writeRedirect(currentState, line.redirect, output)

  return { state: currentState, output }
}
```

Import `CommandLine`, `RedirectSpec` from `./filesystem` at the top.

**Step 4 — run to see it pass:** `pnpm test` — expect all new + existing `simulator.test.ts` tests green. `pnpm check` clean.

**Step 5 — regression check:** `pnpm test` full suite; confirm `index.test.ts`'s 8-level assertions are still green (they use `applyCommand` directly today — still untouched at this task, Task 9 migrates them).

**Step 6 — commit:** `feat: add symlink dereference, grep/find/ln/echo handlers, env var expansion, and command pipelines`

---

## Task 4: `objectives.ts` — new checks + `advanced` category

**Files:** Edit `src/lib/game/objectives.ts`

Add `'fileContentEquals'` and `'symlinkTarget'` variants to `ObjectiveCheck`; add `'advanced'` to `LevelCategory`. No test file (pure type addition; consumed by Task 5's tests).

```ts
export type ObjectiveCheck =
  | { type: 'cwdEquals'; path: string }
  | { type: 'commandRan'; verb: LinuxVerb }
  | { type: 'processStatus'; pid: number; status: ProcessStatus }
  | { type: 'envVar'; name: string; value: string }
  | { type: 'fileContentEquals'; path: string; content: string }
  | { type: 'symlinkTarget'; path: string; target: string }

export type LevelCategory = 'basics' | 'challenges' | 'advanced'
```

Run `pnpm check && pnpm test` — PASS (nothing consumes the new union members yet, existing switch statements over `ObjectiveCheck.type` in `levelManager.ts` are NOT exhaustively type-checked by a `never` fallthrough today — verify this compiles; if TS complains about a non-exhaustive switch once the union grows, Task 5 fixes it immediately in the same run, so treat Tasks 4+5 as one type-check checkpoint).

Commit: `feat: add fileContentEquals/symlinkTarget checks and advanced category`

---

## Task 5: `levelManager.ts` — handle the 2 new checks

**Files:** Edit `src/lib/game/levelManager.ts`; Edit `src/lib/game/levelManager.test.ts`

**Step 1 — failing tests.** Add to `levelManager.test.ts`:

```ts
it('fileContentEquals matches the content of a file at the given path', () => {
  const state = baseState({ filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' }, '/out.txt': { type: 'file', permissions: 'rw-r--r--', content: 'hola' } } })
  expect(checkObjective({ type: 'fileContentEquals', path: '/out.txt', content: 'hola' }, state, [])).toBe(true)
  expect(checkObjective({ type: 'fileContentEquals', path: '/out.txt', content: 'chau' }, state, [])).toBe(false)
})

it('fileContentEquals is false when the path does not exist', () => {
  expect(checkObjective({ type: 'fileContentEquals', path: '/nope.txt', content: 'x' }, baseState(), [])).toBe(false)
})

it('symlinkTarget matches a symlink entry pointing at the expected target', () => {
  const state = baseState({ filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' }, '/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/real' } } })
  expect(checkObjective({ type: 'symlinkTarget', path: '/atajo', target: '/real' }, state, [])).toBe(true)
  expect(checkObjective({ type: 'symlinkTarget', path: '/atajo', target: '/otro' }, state, [])).toBe(false)
})

it('symlinkTarget is false when the path is not a symlink', () => {
  expect(checkObjective({ type: 'symlinkTarget', path: '/', target: '/real' }, baseState(), [])).toBe(false)
})
```

**Step 2:** `pnpm test` — FAIL (switch doesn't handle new cases; TS error on non-exhaustive switch too).

**Step 3 — implement.** In `checkObjective`'s switch:

```ts
case 'fileContentEquals':
  return state.filesystem[check.path]?.content === check.content
case 'symlinkTarget': {
  const entry = state.filesystem[check.path]
  return entry?.type === 'symlink' && entry.linkTarget === check.target
}
```

**Step 4:** `pnpm test && pnpm check` — PASS.

**Step 5 — commit:** `feat: check fileContentEquals and symlinkTarget objectives`

---

## Task 6: `levelValidation.ts` — allowlists + 2 validation branches (the risk-check task)

**Files:** Edit `src/lib/game/levelValidation.ts`; Edit `src/lib/game/levelValidation.test.ts`

This is the task called out in the spec's Risk check: every enum this repo's validator gates on a `Set` must be updated here, in this same task, or newly-authored `advanced-*` levels will throw `LevelValidationError` at registration in Task 10.

**Step 1 — failing tests.** Add to `levelValidation.test.ts`:

```ts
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
      filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' }, '/atajo': { type: 'symlink', permissions: 'rwxrwxrwx' } },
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
  const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'fileContentEquals', path: '/out.txt', content: 'hola' } }] })
  expect(() => validateLevel(raw, 'test.json')).not.toThrow()
})

it('throws when fileContentEquals is missing content', () => {
  const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'fileContentEquals', path: '/out.txt' } }] })
  expect(() => validateLevel(raw, 'test.json')).toThrow(/content/)
})

it('accepts a symlinkTarget check', () => {
  const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'symlinkTarget', path: '/atajo', target: '/real' } }] })
  expect(() => validateLevel(raw, 'test.json')).not.toThrow()
})

it('throws when symlinkTarget is missing target', () => {
  const raw = validRawLevel({ objectives: [{ description: 'x', check: { type: 'symlinkTarget', path: '/atajo' } }] })
  expect(() => validateLevel(raw, 'test.json')).toThrow(/target/)
})
```

**Step 2:** `pnpm test` — FAIL (`'symlink'`/`'advanced'`/new verbs/new check types all rejected today).

**Step 3 — implement.**
- `VALID_ENTRY_TYPES` → add `'symlink'`.
- `VALID_VERBS` → add `'grep'`, `'find'`, `'ln'`, `'echo'`.
- `VALID_CHECK_TYPES` → add `'fileContentEquals'`, `'symlinkTarget'`.
- `VALID_CATEGORIES` → add `'advanced'`.
- In `validateFileSystemEntry`, after the existing `content` check, add:
  ```ts
  if (type === 'symlink') {
    requireNonEmptyString(entry.linkTarget, levelId, `${field}.linkTarget`)
  }
  ```
- In `validateObjectiveCheck`, add two branches before the final `envVar` fallback:
  ```ts
  if (type === 'fileContentEquals') {
    if (typeof check.path !== 'string') fail(levelId, `${field}.path`, 'must be a string for fileContentEquals')
    if (typeof check.content !== 'string') fail(levelId, `${field}.content`, 'must be a string for fileContentEquals')
    return
  }

  if (type === 'symlinkTarget') {
    if (typeof check.path !== 'string') fail(levelId, `${field}.path`, 'must be a string for symlinkTarget')
    if (typeof check.target !== 'string') fail(levelId, `${field}.target`, 'must be a string for symlinkTarget')
    return
  }
  ```

**Step 4:** `pnpm test && pnpm check` — PASS. Also re-run the full suite to confirm the 8 existing levels still validate/register (they use none of the new enum values, so this is a pure superset change).

**Step 5 — commit:** `feat: validate symlink entries and new verb/check enums in level content`

---

## Task 7: `progression.ts` — third lock tier

**Files:** Edit `src/lib/game/progression.ts`; Edit `src/lib/game/progression.test.ts`

**Step 1 — failing tests.** Add to `progression.test.ts`:

```ts
const ALL_LEVELS_WITH_ADVANCED: Level[] = [
  level('basics-01', 'basics'),
  level('challenges-01', 'challenges'),
  level('advanced-01', 'advanced'),
]

describe('areChallengesComplete', () => {
  it('is false when no challenges levels are completed', () => {
    expect(areChallengesComplete({}, ALL_LEVELS_WITH_ADVANCED)).toBe(false)
  })

  it('is true when every challenges level is completed', () => {
    const progress: Record<string, LevelProgress> = { 'challenges-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(areChallengesComplete(progress, ALL_LEVELS_WITH_ADVANCED)).toBe(true)
  })

  it('is false when there are no challenges levels at all', () => {
    expect(areChallengesComplete({}, [level('basics-01', 'basics')])).toBe(false)
  })
})

describe('isLevelLocked for advanced', () => {
  it('locks an advanced level when challenges are not all complete', () => {
    expect(isLevelLocked(level('advanced-01', 'advanced'), {}, ALL_LEVELS_WITH_ADVANCED)).toBe(true)
  })

  it('unlocks an advanced level once all challenges are complete', () => {
    const progress: Record<string, LevelProgress> = { 'challenges-01': { completed: true, stars: 1, hintsUsed: 0 } }
    expect(isLevelLocked(level('advanced-01', 'advanced'), progress, ALL_LEVELS_WITH_ADVANCED)).toBe(false)
  })
})
```

(Update the `level()` helper's type parameter to `'basics' | 'challenges' | 'advanced'`.)

**Step 2:** `pnpm test` — FAIL (`areChallengesComplete` doesn't exist; `advanced` always unlocked today).

**Step 3 — implement:**

```ts
export function areChallengesComplete(
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  const challenges = allLevels.filter((l) => l.category === 'challenges')
  return challenges.length > 0 && challenges.every((l) => levels[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  if (level.category === 'challenges') return !areBasicsComplete(levels, allLevels)
  if (level.category === 'advanced') return !areChallengesComplete(levels, allLevels)
  return false
}
```

**Step 4:** `pnpm test && pnpm check` — PASS.

**Step 5 — commit:** `feat: lock advanced levels until all challenges are complete`

---

## Task 8: `game.ts` — switch the executor to the pipeline API

**Files:** Edit `src/lib/stores/game.ts`; Edit `src/lib/stores/game.test.ts`

**Step 1 — failing tests.** Add to `game.test.ts` (inside `executeCommand`'s `describe`, after `beforeEach(() => startLevel(testLevel()))`):

```ts
it('supports a pipe: filters ls output through grep', () => {
  startLevel(testLevel({
    initialState: {
      filesystem: {
        '/': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/payments-old': { type: 'dir', permissions: 'rwxr-xr-x' },
        '/payments-live': { type: 'dir', permissions: 'rwxr-xr-x' },
      },
      cwd: '/', processes: {}, env: {},
    },
  }))
  const result = executeCommand('ls | grep live')
  expect(result?.output).toContain('payments-live')
  expect(get(gameState).ranCommands.map((c) => c.verb)).toEqual(['ls', 'grep'])
})

it('supports redirection: echo writes a new file', () => {
  executeCommand('echo hola > out.txt')
  expect(get(linuxState).filesystem['/out.txt']?.content).toBe('hola')
})

it('does not add any stage to ranCommands when the pipeline errors', () => {
  executeCommand('cat nope.txt | grep x')
  expect(get(gameState).ranCommands).toEqual([])
})
```

**Step 2:** `pnpm test` — FAIL (`executeCommand` still single-command only).

**Step 3 — implement.** In `game.ts`, replace the `parseCommand`/`applyCommand` import and usage:

```ts
import { parseCommandLine } from '../engine/parser'
import { applyCommandLine } from '../engine/simulator'
// ...
export function executeCommand(input: string): CommandResult | null {
  const trimmed = input.trim()
  if (trimmed === 'clear') {
    return { state: get(linuxState), output: '\x1b[2J\x1b[H', clear: true }
  }

  const line = parseCommandLine(input)
  if (!line) return null

  const state = get(linuxState)
  const result = applyCommandLine(state, line)
  linuxState.set(result.state)

  if (!result.error) {
    for (const stage of line.stages) {
      STAT_INCREMENTERS[stage.verb]?.()
    }
  }

  gameState.update((g) => {
    const ranCommands = result.error ? g.ranCommands : [...g.ranCommands, ...line.stages]
    const objectiveResults = g.currentLevel
      ? checkAllObjectives(g.currentLevel, result.state, ranCommands)
      : g.objectiveResults

    return { ...g, ranCommands, objectiveResults, commandCount: g.commandCount + 1 }
  })

  return result
}
```

**Step 4:** `pnpm test && pnpm check` — PASS, including every pre-existing `game.test.ts` test (single-command behavior is preserved because `parseCommandLine` on a plain input returns a 1-stage `CommandLine`).

**Step 5 — commit:** `feat: run commands through the pipeline executor in the game store`

---

## Task 9: `src/levels/index.test.ts` — migrate the solution-runner to the pipeline API

**Files:** Edit `src/levels/index.test.ts`

This is the last shared-infrastructure task before levels are authored. No new mechanic here — just switching the harness so Task 10's `advanced-*` solutions (which use `|`/`>`) can be verified the same way the 8 existing levels are.

**Step 1 — this task IS the "test" for itself:** rewrite the harness to use `parseCommandLine`/`applyCommandLine`, keeping `SOLUTIONS` and the existing 8 entries byte-for-byte:

```ts
import { registerAllLevels } from './index'
import { getAllLevels, checkAllObjectives } from '../lib/game/levelManager'
import { parseCommandLine } from '../lib/engine/parser'
import { applyCommandLine } from '../lib/engine/simulator'
import type { LinuxState, ParsedCommand } from '../lib/engine/filesystem'

registerAllLevels()

const SOLUTIONS: Record<string, string[]> = {
  // ...unchanged 8 existing entries...
}

describe('level content', () => {
  it('registers exactly 8 levels', () => {
    expect(getAllLevels().length).toBe(8)
  })

  it('every registered level has a scripted solution to verify against', () => {
    for (const level of getAllLevels()) {
      expect(SOLUTIONS[level.id]).toBeDefined()
    }
  })

  for (const level of getAllLevels()) {
    it(`solving ${level.id} satisfies all its objectives`, () => {
      let state: LinuxState = level.initialState
      const ranCommands: ParsedCommand[] = []

      for (const input of SOLUTIONS[level.id]) {
        const line = parseCommandLine(input)
        if (!line) throw new Error(`unparseable solution command: ${input}`)
        const result = applyCommandLine(state, line)
        state = result.state
        if (!result.error) ranCommands.push(...line.stages)
      }

      const results = checkAllObjectives(level, state, ranCommands)
      expect(results.every(Boolean)).toBe(true)
    })
  }
})
```

**Step 2:** `pnpm test` — expect PASS, unchanged (`registers exactly 8 levels` still asserts 8 — Task 10 bumps this to 17 alongside adding the 9 new `SOLUTIONS` entries, never before).

**Step 3 — commit:** `test: run level solutions through the pipeline executor`

---

## Task 10: 9 new `advanced-*` levels + wiring

**Files:**
- Create: `src/levels/advanced-01.json` .. `advanced-09.json`
- Edit: `src/levels/index.ts` (import + register the 9 new sources)
- Edit: `src/levels/index.test.ts` (add 9 `SOLUTIONS` entries; bump `registers exactly N levels` from 8 to 17)

Author each level per the spec's Scope §9 narrative (echo+redirect, append, grep-to-find-a-pid, ls|grep, find, symlink traversal, ln -s creation, env var expansion, capstone). For each level:

- [ ] Write the level JSON (id, title, description in Spanish matching existing tone, `category: 'advanced'`, `initialState`, `objectives` using the check types appropriate to what it teaches, `hints` as a step-by-step scripted solution).
- [ ] Add its exact solution script to `SOLUTIONS` in `index.test.ts`.
- [ ] Set `maxCommands` to the exact length of that solution script.
- [ ] Run `pnpm test` after EACH level is added (not batched) — a validation or objective-check bug surfaces immediately against a single level instead of being buried under 9.

After all 9 are added:

- [ ] Update `src/levels/index.ts`: import the 9 new JSON files, add them to `ALL_LEVEL_SOURCES`.
- [ ] Update `index.test.ts`: `expect(getAllLevels().length).toBe(17)`.
- [ ] Run the FULL suite: `pnpm test && pnpm check` — expect PASS, 17/17 levels solvable, 0 type errors.
- [ ] Manually re-confirm (grep the test output) that all 8 original `basics-*`/`challenges-*` "solving X satisfies all its objectives" tests are still present and green — they must not have been renamed or removed.
- [ ] Commit: `feat: add 9 advanced levels teaching pipes, redirection, grep, find, symlinks, and env var expansion`

---

## Task 11: UI text updates (no logic, no tests)

**Files:** Edit `src/components/Terminal.svelte` (welcome `writeln`); Edit `src/components/OnboardingOverlay.svelte` (command list paragraph + a tip mentioning the `advanced` unlock)

- [ ] Terminal welcome line mentions `grep`, `find`, `ln`, `echo`, and the `|`/`>`/`>>` syntax.
- [ ] Onboarding paragraph's command list includes the 4 new verbs; add one tip line: `Los niveles "advanced" se destraban cuando completás los 4 "challenges".`
- [ ] `pnpm check` — PASS (Svelte files aren't covered by Vitest per this repo's convention; typecheck is the only automated signal here).
- [ ] Commit: `docs: mention new verbs and pipe/redirect syntax in onboarding and terminal welcome text`

---

## Task 12: Final full-suite verification, README update, push

- [ ] `pnpm test` — expect all tests passing (152 original + new engine/level-validation/progression/game-store tests + 9 new level tests).
- [ ] `pnpm check` — expect 0 errors, 0 warnings.
- [ ] Self-review diff (`git diff` against the previous pushed commit) against the spec's Decisions and Risk check — confirm every new enum value has a matching `Set` entry in `levelValidation.ts`, confirm no existing level JSON was touched, confirm `LinuxState`'s shape is unchanged.
- [ ] Update `README.md`'s "MVP actual" bullet list to mention pipes/redirection/grep/find/symlinks/env expansion and the 3-tier lock; update the reference to this wave's spec doc path.
- [ ] Commit: `docs: update README for Wave 2a domain depth`
- [ ] `git push origin master`.
