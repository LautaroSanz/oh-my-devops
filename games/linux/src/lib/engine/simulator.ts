import type {
  LinuxState,
  FileSystemEntry,
  ProcessEntry,
  ParsedCommand,
  CommandResult,
  CommandLine,
  RedirectSpec,
  LinuxVerb,
} from './filesystem'

export function createLinuxState(): LinuxState {
  return {
    filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x', modifiedAt: 0 } },
    cwd: '/',
    processes: {},
    env: {},
    time: 0,
  }
}

function parentOf(path: string): string {
  if (path === '/') return '/'
  const idx = path.lastIndexOf('/')
  return idx <= 0 ? '/' : path.slice(0, idx)
}

function resolvePath(cwd: string, target: string): string {
  const stack = target.startsWith('/') ? [] : cwd.split('/').filter(Boolean)

  for (const segment of target.split('/').filter(Boolean)) {
    if (segment === '.') continue
    if (segment === '..') {
      stack.pop()
      continue
    }
    stack.push(segment)
  }

  return stack.length === 0 ? '/' : `/${stack.join('/')}`
}

// Allows up to MAX_SYMLINK_DEPTH - 1 chained symlink hops before the final real entry
// (the loop's last iteration is spent resolving that real entry, not following a link).
export const MAX_SYMLINK_DEPTH = 10

const TICK_SECONDS = 60
const MUTATING_VERBS: ReadonlySet<LinuxVerb> = new Set(['chmod', 'kill', 'export', 'ln'])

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
  return value.replace(ENV_VAR_PATTERN, (_match, braced: string | undefined, bare: string | undefined) => {
    const name = braced ?? bare!
    return env[name] ?? ''
  })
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

const MODE_DIGIT_TO_RWX: Record<string, string> = {
  '0': '---', '1': '--x', '2': '-w-', '3': '-wx',
  '4': 'r--', '5': 'r-x', '6': 'rw-', '7': 'rwx',
}

function modeToPermissions(mode: string): string | undefined {
  if (!/^[0-7]{3}$/.test(mode)) return undefined
  return mode.split('').map((digit) => MODE_DIGIT_TO_RWX[digit]).join('')
}

function formatSimTime(totalSeconds: number): string {
  const wrapped = totalSeconds % 86400
  const hours = Math.floor(wrapped / 3600)
  const minutes = Math.floor((wrapped % 3600) / 60)
  const seconds = wrapped % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

function handleLs(state: LinuxState): CommandResult {
  const children = Object.keys(state.filesystem)
    .filter((path) => path !== state.cwd && parentOf(path) === state.cwd)
    .sort()

  const lines = children.map((path) => {
    const entry = state.filesystem[path]
    const name = path.slice(path.lastIndexOf('/') + 1)
    const typeChar = entry.type === 'dir' ? 'd' : entry.type === 'symlink' ? 'l' : '-'
    const perms = `${typeChar}${entry.permissions}`
    const timeStr = formatSimTime(entry.modifiedAt ?? 0)
    if (entry.type === 'symlink') return `${perms}  ${timeStr}  ${name} -> ${entry.linkTarget}`
    const label = entry.type === 'dir' ? `${name}/` : name
    return `${perms}  ${timeStr}  ${label}`
  })

  return { state, output: lines.join('\n') }
}

function handleCd(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: 'cd: missing operand', error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const resolved = resolveEntry(state, target)

  if (!resolved) {
    return { state, output: `cd: ${cmd.path}: No such file or directory`, error: true }
  }
  if (resolved.entry.type !== 'dir') {
    return { state, output: `cd: ${cmd.path}: Not a directory`, error: true }
  }

  return { state: { ...state, cwd: resolved.path }, output: '' }
}

function handleCat(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: 'cat: missing operand', error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const resolved = resolveEntry(state, target)

  if (!resolved) {
    return { state, output: `cat: ${cmd.path}: No such file or directory`, error: true }
  }
  if (resolved.entry.type !== 'file') {
    return { state, output: `cat: ${cmd.path}: Is a directory`, error: true }
  }
  if (resolved.entry.permissions[0] !== 'r') {
    return { state, output: `cat: ${cmd.path}: Permission denied`, error: true }
  }

  return { state, output: resolved.entry.content ?? '' }
}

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

function handlePs(state: LinuxState): CommandResult {
  const entries = Object.entries(state.processes)
  if (entries.length === 0) return { state, output: 'No processes running.' }

  const header = `${'PID'.padEnd(8)}${'NAME'.padEnd(20)}STATUS`
  const lines = entries.map(([pid, proc]) => `${pid.padEnd(8)}${proc.name.padEnd(20)}${proc.status}`)
  return { state, output: [header, ...lines].join('\n') }
}

function handleKill(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (cmd.pid === undefined) {
    return { state, output: 'kill: missing pid operand', error: true }
  }

  const key = String(cmd.pid)
  const proc = state.processes[key]
  if (!proc) {
    return { state, output: `kill: (${cmd.pid}) - No such process`, error: true }
  }
  if (proc.status === 'killed') {
    return { state, output: `kill: (${cmd.pid}) - already terminated`, error: true }
  }

  const updated: ProcessEntry = { ...proc, status: 'killed' }

  return {
    state: { ...state, processes: { ...state.processes, [key]: updated } },
    output: '',
  }
}

function handleExport(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.varName || cmd.varValue === undefined) {
    return { state, output: 'export: usage: export VAR=value', error: true }
  }

  return {
    state: { ...state, env: { ...state.env, [cmd.varName]: cmd.varValue } },
    output: '',
  }
}

function handleGrep(state: LinuxState, cmd: ParsedCommand, stdin?: string): CommandResult {
  if (!cmd.pattern) {
    return { state, output: 'grep: missing pattern operand', error: true }
  }

  if (cmd.path) {
    const target = resolvePath(state.cwd, cmd.path)
    const resolved = resolveEntry(state, target)
    if (!resolved) {
      return { state, output: `grep: ${cmd.path}: No such file or directory`, error: true }
    }
    if (resolved.entry.type !== 'file') {
      return { state, output: `grep: ${cmd.path}: Is a directory`, error: true }
    }
    if (resolved.entry.permissions[0] !== 'r') {
      return { state, output: `grep: ${cmd.path}: Permission denied`, error: true }
    }
    const lines = (resolved.entry.content ?? '').split('\n').filter((line) => line.includes(cmd.pattern!))
    return { state, output: lines.join('\n') }
  }

  if (stdin === undefined) {
    return { state, output: 'grep: no input', error: true }
  }
  const lines = stdin.split('\n').filter((line) => line.includes(cmd.pattern!))
  return { state, output: lines.join('\n') }
}

function handleFind(state: LinuxState, cmd: ParsedCommand): CommandResult {
  const basePath = cmd.path ? resolvePath(state.cwd, cmd.path) : state.cwd
  if (!state.filesystem[basePath]) {
    return { state, output: `find: '${cmd.path}': No such file or directory`, error: true }
  }
  if (!cmd.pattern) {
    return { state, output: 'find: missing -name pattern', error: true }
  }

  const regex = globToRegExp(cmd.pattern)
  const prefix = basePath === '/' ? '/' : `${basePath}/`
  const matches = Object.keys(state.filesystem)
    .filter((path) => path === basePath || path.startsWith(prefix))
    .filter((path) => regex.test(path.slice(path.lastIndexOf('/') + 1)))
    .sort()

  return { state, output: matches.join('\n') }
}

function handleLn(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.linkTarget || !cmd.path) {
    return { state, output: 'ln: usage: ln -s TARGET LINK_NAME', error: true }
  }

  const linkPath = resolvePath(state.cwd, cmd.path)
  if (!state.filesystem[parentOf(linkPath)]) {
    return { state, output: `ln: ${cmd.path}: No such file or directory`, error: true }
  }
  if (state.filesystem[linkPath]) {
    return { state, output: `ln: ${cmd.path}: File exists`, error: true }
  }

  const targetPath = resolvePath(state.cwd, cmd.linkTarget)
  const entry: FileSystemEntry = { type: 'symlink', permissions: 'rwxrwxrwx', linkTarget: targetPath, modifiedAt: state.time }

  return {
    state: { ...state, filesystem: { ...state.filesystem, [linkPath]: entry } },
    output: '',
  }
}

function handleEcho(state: LinuxState, cmd: ParsedCommand): CommandResult {
  return { state, output: cmd.text ?? '' }
}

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
    case 'echo': return handleEcho(state, expanded)
  }
}

function writeRedirect(state: LinuxState, redirect: RedirectSpec, content: string): CommandResult {
  const target = resolvePath(state.cwd, redirect.path)

  if (!state.filesystem[parentOf(target)]) {
    return { state, output: `bash: ${redirect.path}: No such file or directory`, error: true }
  }

  const existing = state.filesystem[target]

  if (existing?.type === 'dir') {
    return { state, output: `bash: ${redirect.path}: Is a directory`, error: true }
  }
  if (existing?.type === 'symlink') {
    return { state, output: `bash: ${redirect.path}: redirection to a symlink is not supported`, error: true }
  }

  const newContent =
    redirect.mode === 'append' && existing?.content ? `${existing.content}\n${content}` : content
  const entry: FileSystemEntry = {
    type: 'file',
    permissions: existing?.permissions ?? 'rw-r--r--',
    content: newContent,
    modifiedAt: state.time,
  }

  return {
    state: { ...state, filesystem: { ...state.filesystem, [target]: entry } },
    output: '',
  }
}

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
