# oh-my-linux Wave 2b (fidelity + real time) — Implementation Plan

> **For agentic workers:** Use `superpowers:test-driven-development` per task. One combined plan covers both specs (`wave2b-i-fidelity-fixes-design.md` and `wave2b-ii-real-time-design.md`) because the total scope is small (5 implementation tasks) and Task 5 builds directly on the `handleLs` shape Task 3 leaves behind — splitting into two plan files would be ceremony without benefit. Tasks 1-3 implement 2b-i; Tasks 4-5 implement 2b-ii; Task 6 is final verification + push. Run tasks in order — Task 5 assumes Task 3's `handleLs` output shape.

**Goal:** Fix the chmod/symlink inconsistency, add a `ps` header row and an `ls` type-character prefix (2b-i), then add a real simulated clock and per-entry modification timestamp rendered honestly in `ls` (2b-ii) — with zero changes to any level JSON file and all 17 levels still solvable by their unmodified scripted solutions throughout.

**Reference specs:**
- `docs/superpowers/specs/2026-07-19-oh-my-linux-wave2b-i-fidelity-fixes-design.md`
- `docs/superpowers/specs/2026-07-19-oh-my-linux-wave2b-ii-real-time-design.md`

## Global Constraints

- **Zero level JSON edits.** All 17 `src/levels/*.json` files stay byte-for-byte unchanged. The two new state fields (`FileSystemEntry.modifiedAt?`, `LinuxState.time?`) are optional specifically so no level file needs a new key.
- **No `ObjectiveCheck` is affected.** Confirmed by both specs' Risk check sections — none of the 6 check variants read `permissions`, `time`, `modifiedAt`, or any command's rendered output text.
- **No `Date.now()`, no `setTimeout`, no real wall-clock, ever.** The clock is a plain incrementing `number` driven only by parsed command-line structure.
- **After EVERY task:** run `pnpm test` (full suite) and `pnpm check` (typecheck) — both must be 0 failures/0 errors. Additionally confirm `src/levels/index.test.ts`'s two structural assertions (`registers exactly 17 levels`, every level has a scripted solution) and all 17 `solving X satisfies all its objectives` tests are green — this is the empirical "no level regressed" proof required by the task, not an assumption.
- Commit after each task with a conventional-commit message matching this repo's existing style (`fix:`, `feat:`, `test:`, `docs:`).

---

## Task 1: `chmod` dereferences symlinks like `cat`/`grep` (2b-i, fix 1)

**Files:** Edit `src/lib/engine/simulator.ts`; Edit `src/lib/engine/simulator.test.ts`

**Step 1 — write failing tests.** In the `describe('symlinks', ...)` block, replace the existing `'chmod refuses to operate on a symlink'` test (this behavior is the bug being fixed, so the old test's assertion is intentionally being replaced, not preserved) with:

```ts
it('chmod dereferences a symlink and updates the real target directory permissions', () => {
  const state = stateWith({
    filesystem: {
      ...stateWith().filesystem,
      '/home/user/atajo': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs' },
    },
  })
  const result = applyCommand(state, parseCommand('chmod 700 atajo')!)
  expect(result.error).toBeUndefined()
  expect(result.state.filesystem['/home/user/docs'].permissions).toBe('rwx------')
  expect(result.state.filesystem['/home/user/atajo'].permissions).toBe('rwxrwxrwx') // the symlink entry itself is untouched
})

it('chmod dereferences a symlink and updates the real target file permissions', () => {
  const state = stateWith({
    filesystem: {
      ...stateWith().filesystem,
      '/home/user/link.txt': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/home/user/docs/config.txt' },
    },
  })
  const result = applyCommand(state, parseCommand('chmod 600 link.txt')!)
  expect(result.error).toBeUndefined()
  expect(result.state.filesystem['/home/user/docs/config.txt'].permissions).toBe('rw-------')
})

it('chmod errors with No such file or directory for a dangling symlink', () => {
  const state = stateWith({
    filesystem: {
      ...stateWith().filesystem,
      '/home/user/roto': { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: '/no/existe' },
    },
  })
  const result = applyCommand(state, parseCommand('chmod 644 roto')!)
  expect(result.error).toBe(true)
  expect(result.output).toContain('No such file or directory')
})
```

**Step 2 — run to see it fail:** `pnpm test` — the old symlink-refusal test is gone (replaced), new tests FAIL (chmod still refuses/direct-lookups today).

**Step 3 — implement.** In `simulator.ts`, rewrite `handleChmod` to resolve through symlinks and mutate the resolved entry:

```ts
function handleChmod(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.mode || !cmd.path) {
    return { state, output: 'chmod: missing operand', error: true }
  }

  const permissions = modeToPermissions(cmd.mode)
  if (!permissions) {
    return { state, output: `chmod: invalid mode: '${cmd.mode}'`, error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const resolved = resolveEntry(state, target)
  if (!resolved) {
    return { state, output: `chmod: ${cmd.path}: No such file or directory`, error: true }
  }

  const updated: FileSystemEntry = { ...resolved.entry, permissions }

  return {
    state: { ...state, filesystem: { ...state.filesystem, [resolved.path]: updated } },
    output: '',
  }
}
```

This removes the old direct-lookup + explicit symlink-rejection branch entirely — `resolveEntry` (already used by `handleCat`/`handleGrep`) now handles chmod's target resolution the same way.

**Step 4 — run to see it pass:** `pnpm test` — all `simulator.test.ts` tests green, including the 3 new ones and the pre-existing `chmod`-on-a-plain-file tests (unaffected — `resolveEntry` on a non-symlink path returns that same entry immediately, identical to the old direct lookup).

**Step 5 — regression check:** confirm `src/levels/index.test.ts` still shows 17/17 solvable (no level chmods a symlink, so this is a pure behavior widening, not a narrowing).

**Step 6 — commit:** `fix: chmod dereferences symlinks like cat/grep instead of refusing`

---

## Task 2: `ps` prints a header row (2b-i, fix 2)

**Files:** Edit `src/lib/engine/simulator.ts`; Edit `src/lib/engine/simulator.test.ts`

**Step 1 — write failing test.** In `describe('ps', ...)`, add:

```ts
it('prints a header row before the process rows', () => {
  const state = stateWith()
  const result = applyCommand(state, parseCommand('ps')!)
  const [header, ...rows] = result.output.split('\n')
  expect(header).toBe(`${'PID'.padEnd(8)}${'NAME'.padEnd(20)}STATUS`)
  expect(rows).toHaveLength(2)
})

it('does not print a header when there are no processes', () => {
  const state = stateWith({ processes: {} })
  const result = applyCommand(state, parseCommand('ps')!)
  expect(result.output).toBe('No processes running.')
})
```

(Leave the two pre-existing `ps` tests — `'lists every process...'` and `'reports when there are no processes'` — completely untouched; they use `toContain`/exact-match on the no-op case and both keep passing unmodified.)

**Step 2 — run to see it fail:** `pnpm test` — FAIL (no header today).

**Step 3 — implement.** In `handlePs`:

```ts
function handlePs(state: LinuxState): CommandResult {
  const entries = Object.entries(state.processes)
  if (entries.length === 0) return { state, output: 'No processes running.' }

  const header = `${'PID'.padEnd(8)}${'NAME'.padEnd(20)}STATUS`
  const lines = entries.map(([pid, proc]) => `${pid.padEnd(8)}${proc.name.padEnd(20)}${proc.status}`)
  return { state, output: [header, ...lines].join('\n') }
}
```

**Step 4 — run to see it pass:** `pnpm test && pnpm check` — PASS.

**Step 5 — regression check:** re-run `index.test.ts` — no objective reads `ps` output text, all 17 still solvable.

**Step 6 — commit:** `feat: add header row to ps output`

---

## Task 3: `ls` prepends a real type character to the permissions column (2b-i, fix 3)

**Files:** Edit `src/lib/engine/simulator.ts`; Edit `src/lib/engine/simulator.test.ts`

**Step 1 — write failing tests.** Update the two exact-match `ls` tests in `describe('ls', ...)`:

```ts
it('lists the direct children of cwd, sorted, with permissions', () => {
  const state = stateWith()
  const result = applyCommand(state, parseCommand('ls')!)
  expect(result.error).toBeUndefined()
  expect(result.output).toBe('drwxr-xr-x  docs/\n----r--r--  secreto.txt')
})

it('lists only the direct children, not deeper descendants', () => {
  const state = stateWith({ cwd: '/home/user/docs' })
  const result = applyCommand(state, parseCommand('ls')!)
  expect(result.output).toBe('-rw-r--r--  config.txt')
})
```

(`'never mutates state'` test and the symlink-notation test `'ls shows a symlink with -> target notation'` — which uses `toContain('atajo -> /home/user/docs')` — need no change; the substring they check is unaffected by a prefix earlier in the line.)

**Step 2 — run to see it fail:** `pnpm test` — FAIL (current output has no leading type character).

**Step 3 — implement.** In `handleLs`:

```ts
function handleLs(state: LinuxState): CommandResult {
  const children = Object.keys(state.filesystem)
    .filter((path) => path !== state.cwd && parentOf(path) === state.cwd)
    .sort()

  const lines = children.map((path) => {
    const entry = state.filesystem[path]
    const name = path.slice(path.lastIndexOf('/') + 1)
    const typeChar = entry.type === 'dir' ? 'd' : entry.type === 'symlink' ? 'l' : '-'
    const perms = `${typeChar}${entry.permissions}`
    if (entry.type === 'symlink') return `${perms}  ${name} -> ${entry.linkTarget}`
    const label = entry.type === 'dir' ? `${name}/` : name
    return `${perms}  ${label}`
  })

  return { state, output: lines.join('\n') }
}
```

**Step 4 — run to see it pass:** `pnpm test && pnpm check` — PASS.

**Step 5 — regression check:** `index.test.ts` — no objective reads `ls` output text; all 17 still solvable. `game.test.ts`'s `'ls | grep live'`-style test uses `toContain('payments-live')`, unaffected.

**Step 6 — commit:** `feat: prepend real type character (d/-/l) to ls permission column`

---

## Task 4: Add `modifiedAt`/`time` types (2b-ii, data model)

**Files:** Edit `src/lib/engine/filesystem.ts`

**Steps:**
1. Add `modifiedAt?: number` to `FileSystemEntry` (with a one-line comment: simulated mtime, value of `LinuxState.time` at last create/modify).
2. Add `time?: number` to `LinuxState` (comment: simulated clock in seconds, advanced only by `applyCommandLine`'s single tick point).
3. Run `pnpm check` — expect PASS (pure optional additions, nothing consumes them yet, both fields optional so no existing literal needs updating).
4. Run `pnpm test` — expect PASS, unchanged count.
5. Commit: `feat: add modifiedAt/time fields for simulated clock (types only)`

No test file for this task — pure additive type surface, consumed by Task 5's tests (same pattern as Wave 2a's Task 1).

---

## Task 5: Real clock — tick point, stamping, and `ls` render (2b-ii, behavior)

**Files:** Edit `src/lib/engine/simulator.ts`; Edit `src/lib/engine/simulator.test.ts`

**Step 1 — write failing tests.**

Update the exact-object `createLinuxState` test:

```ts
it('createLinuxState returns the root directory only, cwd at root, empty processes and env', () => {
  expect(createLinuxState()).toEqual({
    filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x', modifiedAt: 0 } },
    cwd: '/',
    processes: {},
    env: {},
    time: 0,
  })
})
```

Update the two `ls` exact-match tests from Task 3 once more, this time adding the time column (entries created via `stateWith()` have no `modifiedAt`, so they default to `00:00:00`):

```ts
it('lists the direct children of cwd, sorted, with permissions', () => {
  const state = stateWith()
  const result = applyCommand(state, parseCommand('ls')!)
  expect(result.output).toBe('drwxr-xr-x  00:00:00  docs/\n----r--r--  00:00:00  secreto.txt')
})

it('lists only the direct children, not deeper descendants', () => {
  const state = stateWith({ cwd: '/home/user/docs' })
  const result = applyCommand(state, parseCommand('ls')!)
  expect(result.output).toBe('-rw-r--r--  00:00:00  config.txt')
})
```

Add a new test confirming `ls` renders a non-zero, non-default `modifiedAt` honestly:

```ts
it('renders a non-default modifiedAt as a real elapsed time, not always 00:00:00', () => {
  const state = stateWith({
    filesystem: {
      ...stateWith().filesystem,
      '/home/user/reciente.txt': { type: 'file', permissions: 'rw-r--r--', content: 'x', modifiedAt: 125 },
    },
  })
  const result = applyCommand(state, parseCommand('ls')!)
  expect(result.output).toContain('00:02:05  reciente.txt')
})
```

New `describe('simulated clock', ...)` block, testing through `applyCommandLine` (the tick's single point of entry):

```ts
describe('simulated clock', () => {
  it('does not advance time for a read-only command line', () => {
    const state = stateWith({ time: 5 })
    const result = applyCommandLine(state, { stages: [parseCommand('ls')!] })
    expect(result.state.time).toBe(5)
  })

  it('does not advance time for cd', () => {
    const state = stateWith({ time: 5 })
    const result = applyCommandLine(state, { stages: [parseCommand('cd docs')!] })
    expect(result.state.time).toBe(5)
  })

  it('advances time by one tick for chmod', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('chmod 644 secreto.txt')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time by one tick for kill', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('kill 4821')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time by one tick for export', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('export FOO=bar')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time by one tick for ln', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('ln -s docs/config.txt atajo.txt')!] })
    expect(result.state.time).toBe(60)
  })

  it('advances time for a redirect even though the piped verbs are read-only', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo hola')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.state.time).toBe(60)
  })

  it('accumulates ticks across sequential mutating command lines', () => {
    const first = applyCommandLine(stateWith(), { stages: [parseCommand('kill 4821')!] })
    const second = applyCommandLine(first.state, { stages: [parseCommand('export FOO=bar')!] })
    expect(second.state.time).toBe(120)
  })

  it('still advances time when the mutating command line ultimately errors', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('kill 9999')!] }) // no such pid
    expect(result.error).toBe(true)
    expect(result.state.time).toBe(60)
  })

  it('stamps modifiedAt on a new symlink created via ln', () => {
    const state = stateWith()
    const result = applyCommandLine(state, { stages: [parseCommand('ln -s docs/config.txt atajo.txt')!] })
    expect(result.state.filesystem['/home/user/atajo.txt'].modifiedAt).toBe(60)
  })

  it('stamps modifiedAt on a file written via redirect', () => {
    const state = stateWith()
    const result = applyCommandLine(state, {
      stages: [parseCommand('echo hola')!],
      redirect: { mode: 'overwrite', path: 'out.txt' },
    })
    expect(result.state.filesystem['/home/user/out.txt'].modifiedAt).toBe(60)
  })

  it('does not change an existing modifiedAt when chmod changes only permissions', () => {
    const state = stateWith({
      filesystem: {
        ...stateWith().filesystem,
        '/home/user/secreto.txt': { type: 'file', permissions: '---r--r--', content: 'clave=hunter2', modifiedAt: 30 },
      },
    })
    const result = applyCommandLine(state, { stages: [parseCommand('chmod 644 secreto.txt')!] })
    expect(result.state.time).toBe(60) // clock still advances...
    expect(result.state.filesystem['/home/user/secreto.txt'].modifiedAt).toBe(30) // ...but mtime is untouched, matching real chmod
  })
})
```

**Step 2 — run to see it fail:** `pnpm test` — FAIL (`state.time` never advances yet; `modifiedAt` never stamped; `ls` doesn't render a time column).

**Step 3 — implement** in `simulator.ts`:

1. `createLinuxState()`:
   ```ts
   export function createLinuxState(): LinuxState {
     return {
       filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x', modifiedAt: 0 } },
       cwd: '/',
       processes: {},
       env: {},
       time: 0,
     }
   }
   ```
2. Module constants (near the top, alongside `MAX_SYMLINK_DEPTH`):
   ```ts
   const TICK_SECONDS = 60
   const MUTATING_VERBS: ReadonlySet<LinuxVerb> = new Set(['chmod', 'kill', 'export', 'ln'])
   ```
3. `formatSimTime` helper (private, near `handleLs`):
   ```ts
   function formatSimTime(totalSeconds: number): string {
     const wrapped = totalSeconds % 86400
     const hours = Math.floor(wrapped / 3600)
     const minutes = Math.floor((wrapped % 3600) / 60)
     const seconds = wrapped % 60
     const pad = (n: number) => String(n).padStart(2, '0')
     return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
   }
   ```
4. `handleLs` gains the time column (between the type+permissions column and the name, per Task 3's shape):
   ```ts
   const timeStr = formatSimTime(entry.modifiedAt ?? 0)
   if (entry.type === 'symlink') return `${perms}  ${timeStr}  ${name} -> ${entry.linkTarget}`
   const label = entry.type === 'dir' ? `${name}/` : name
   return `${perms}  ${timeStr}  ${label}`
   ```
5. `handleLn`'s created entry gains `modifiedAt: state.time`:
   ```ts
   const entry: FileSystemEntry = { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: targetPath, modifiedAt: state.time }
   ```
6. `writeRedirect`'s created/replaced entry gains `modifiedAt: state.time`:
   ```ts
   const entry: FileSystemEntry = {
     type: 'file',
     permissions: existing?.permissions ?? 'rw-r--r--',
     content: newContent,
     modifiedAt: state.time,
   }
   ```
   (`handleChmod` needs no change — its `{ ...resolved.entry, permissions }` spread already preserves whatever `modifiedAt` the entry already had, satisfying the mtime-vs-ctime distinction for free.)
7. `applyCommandLine` gains the single tick point:
   ```ts
   export function applyCommandLine(state: LinuxState, line: CommandLine): CommandResult {
     const isMutating = line.stages.some((s) => MUTATING_VERBS.has(s.verb)) || line.redirect !== undefined
     let currentState = isMutating ? { ...state, time: (state.time ?? 0) + TICK_SECONDS } : state
     let output = ''

     for (let i = 0; i < line.stages.length; i++) {
       const result = applyCommand(currentState, line.stages[i], i === 0 ? undefined : output)
       currentState = result.state
       output = result.output
       if (result.error) {
         return { state: currentState, output, error: true }
       }
     }

     if (line.redirect) {
       const expandedRedirect: RedirectSpec = {
         ...line.redirect,
         path: expandEnvVars(line.redirect.path, currentState.env)!,
       }
       return writeRedirect(currentState, expandedRedirect, output)
     }

     return { state: currentState, output }
   }
   ```
   (Only the first two lines are new; the rest of the function is unchanged except renaming references from `state` to `currentState`, which the existing code already does throughout the loop.)

**Step 4 — run to see it pass:** `pnpm test && pnpm check` — expect all new + existing tests green.

**Step 5 — regression check:** confirm `index.test.ts` still shows 17/17 levels solvable — none of their scripted solutions assert on `ls`/`ps` output text or on `state.time`/`modifiedAt`, so this is expected to be a pure pass-through, but verify empirically, not by assumption.

**Step 6 — commit:** `feat: add real simulated clock and honest modification-time column to ls`

---

## Task 6: Final full-suite verification, README update, push

- [ ] `pnpm test` — expect all tests passing (246 original + new tests from Tasks 1-3, 5).
- [ ] `pnpm check` — expect 0 errors, 0 warnings.
- [ ] Explicitly re-run/inspect `src/levels/index.test.ts` output: confirm `registers exactly 17 levels` passes and all 17 `solving <id> satisfies all its objectives` tests are present and green — this is the concrete, empirical "no level regressed" evidence, not an assumption from reading code.
- [ ] Self-review `git diff` against the previous pushed commit against both specs' Decisions/Risk check sections — confirm no level JSON file appears in the diff at all, confirm `PERMISSIONS_PATTERN` in `levelValidation.ts` is untouched, confirm both new fields are optional.
- [ ] Update `README.md`'s "Estado actual" bullets to mention the honest `ls` type-character + modification-time column and the real simulated clock; add a reference line to both new spec docs (matching the existing pattern that lists each wave's design doc).
- [ ] Commit: `docs: update README for Wave 2b fidelity and real-time hardening`
- [ ] `git push origin master`.
