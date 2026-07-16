import type { LinuxState, FileSystemEntry, ProcessEntry, ParsedCommand, CommandResult } from './filesystem'

export function createLinuxState(): LinuxState {
  return {
    filesystem: { '/': { type: 'dir', permissions: 'rwxr-xr-x' } },
    cwd: '/',
    processes: {},
    env: {},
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

const MODE_DIGIT_TO_RWX: Record<string, string> = {
  '0': '---', '1': '--x', '2': '-w-', '3': '-wx',
  '4': 'r--', '5': 'r-x', '6': 'rw-', '7': 'rwx',
}

function modeToPermissions(mode: string): string | undefined {
  if (!/^[0-7]{3}$/.test(mode)) return undefined
  return mode.split('').map((digit) => MODE_DIGIT_TO_RWX[digit]).join('')
}

function handleLs(state: LinuxState): CommandResult {
  const children = Object.keys(state.filesystem)
    .filter((path) => path !== state.cwd && parentOf(path) === state.cwd)
    .sort()

  const lines = children.map((path) => {
    const entry = state.filesystem[path]
    const name = path.slice(path.lastIndexOf('/') + 1)
    const label = entry.type === 'dir' ? `${name}/` : name
    return `${entry.permissions}  ${label}`
  })

  return { state, output: lines.join('\n') }
}

function handleCd(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: 'cd: missing operand', error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const entry = state.filesystem[target]

  if (!entry) {
    return { state, output: `cd: ${cmd.path}: No such file or directory`, error: true }
  }
  if (entry.type !== 'dir') {
    return { state, output: `cd: ${cmd.path}: Not a directory`, error: true }
  }

  return { state: { ...state, cwd: target }, output: '' }
}

function handleCat(state: LinuxState, cmd: ParsedCommand): CommandResult {
  if (!cmd.path) {
    return { state, output: 'cat: missing operand', error: true }
  }

  const target = resolvePath(state.cwd, cmd.path)
  const entry = state.filesystem[target]

  if (!entry) {
    return { state, output: `cat: ${cmd.path}: No such file or directory`, error: true }
  }
  if (entry.type !== 'file') {
    return { state, output: `cat: ${cmd.path}: Is a directory`, error: true }
  }
  if (entry.permissions[0] !== 'r') {
    return { state, output: `cat: ${cmd.path}: Permission denied`, error: true }
  }

  return { state, output: entry.content ?? '' }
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
  const entry = state.filesystem[target]
  if (!entry) {
    return { state, output: `chmod: ${cmd.path}: No such file or directory`, error: true }
  }

  const updated: FileSystemEntry = { ...entry, permissions }

  return {
    state: { ...state, filesystem: { ...state.filesystem, [target]: updated } },
    output: '',
  }
}

function handlePs(state: LinuxState): CommandResult {
  const entries = Object.entries(state.processes)
  if (entries.length === 0) return { state, output: 'No processes running.' }

  const lines = entries.map(([pid, proc]) => `${pid.padEnd(8)}${proc.name.padEnd(20)}${proc.status}`)
  return { state, output: lines.join('\n') }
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

export function applyCommand(state: LinuxState, cmd: ParsedCommand): CommandResult {
  switch (cmd.verb) {
    case 'ls': return handleLs(state)
    case 'cd': return handleCd(state, cmd)
    case 'cat': return handleCat(state, cmd)
    case 'chmod': return handleChmod(state, cmd)
    case 'ps': return handlePs(state)
    case 'kill': return handleKill(state, cmd)
    case 'export': return handleExport(state, cmd)
  }
}
