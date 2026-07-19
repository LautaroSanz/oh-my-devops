# oh-my-networking: Wave 2a Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add subnet-scoped firewall rules (source subnet + protocol), directional subnet routing, DNS depth (CNAME chains + explicit NXDOMAIN), and `net traceroute` — plus 8-10 new `advanced-` levels teaching all of it.

**Architecture:** One handler function per verb in `simulator.ts` (existing convention, unchanged). Every data-model change is additive (new optional fields on `HostState`, new top-level `NetState` collections defaulting to empty), specifically to avoid the two regression classes already hit this session in sibling projects: a required-field validation change breaking every shipped level's registration, and silent field-stripping from `levelValidation.ts`'s field-by-field reconstruction. Read Global Constraints below before starting Task 1.

**Tech Stack:** TypeScript, Vitest, pnpm, Svelte.

## Global Constraints

- Check code style first: `grep -c ';$' src/lib/engine/simulator.ts` — match whatever this repo's actual convention is in every task.
- **`levelValidation.ts`'s validators RECONSTRUCT objects field-by-field.** `validateInitialState` returns a literal `{ hosts, firewall }`; `validateObjectiveCheck` returns a literal object per check-type branch. Any new field/collection added to `NetState`/`HostState`/`ObjectiveCheck` WITHOUT a matching read+re-emit in the corresponding `validate*` function is **silently stripped at level-registration time** — no crash, no error, just quietly wrong behavior. This must be checked explicitly, not assumed, in every task that touches these types.
- Every new field is optional **in authored level JSON** and defaults when absent (`host.subnet`/`host.cname` absent = today's behavior; `subnets`/`routes`/`scopedFirewall` absent = `{}`/`[]`/`[]`) — so none of the 8 shipped levels' JSON files need any edits. This does NOT mean the `NetState`/`HostState` TypeScript fields must be marked `?` — `subnets`/`routes`/`scopedFirewall` are correctly typed as *required* on `NetState` (matching the precedent set in `oh-my-monitoring`'s Wave 2a Task 1, where `tick`/`labeledMetrics`/`slos` are likewise required fields defaulted only at the `createXState()`/`validateInitialState()` boundary) — every other construction site (tests, stores) must supply them explicitly, which is the correct trade-off: it centralizes "absent means empty" in exactly two places instead of scattering `?? {}`/`?? []` fallbacks across every read site. (Task 1's implementer made this same call independently and it was confirmed correct on review — recorded here so it doesn't get re-litigated or reversed in a later task.)
- `VALID_NET_VERBS` and `VALID_CHECK_TYPES` (both in `levelValidation.ts`) must gain each new verb/check-type in the SAME task that adds it to `NetVerb`/`ObjectiveCheck`, or any level using it hard-fails at registration (loud, but still to avoid).
- `ranCommands` only ever contains commands that returned `error: false` (confirmed in `src/lib/stores/game.ts`: `result.error ? g.ranCommands : [...g.ranCommands, cmd]`) — a blocked/failed command is never recorded. Any new verb whose failure path should NOT silently count as "the player ran this" must return `error: true` on failure, matching the existing `ping`/`dig` convention.
- No timers, no `Math.random()`, no real elapsed time — nothing in this plan needs either; all logic is a pure function of the current synchronous state.
- No `category` field exists on `Level` in this repo (unlike sibling projects) — tier gating is done by `id` string-prefix in `src/lib/game/progression.ts`. The new `advanced-` tier follows this exact same prefix convention; do not introduce a `category` field.
- No level JSON changes needed for Tasks 1-6 (only Task 7 authors levels) — confirmed safe since no shipped level references any new field/verb yet. Verify this empirically per-task via the existing test suite.

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-networking/docs/superpowers/specs/2026-07-19-oh-my-networking-wave2a-domain-depth-design.md`

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-networking` first.

---

## Task 1: Data model + parser (`route add`, `traceroute`) + validation guard sync + new `ObjectiveCheck` types

**Files:**
- Modify: `src/lib/engine/network.ts`
- Modify: `src/lib/engine/parser.ts`
- Modify: `src/lib/game/objectives.ts`
- Modify: `src/lib/game/levelValidation.ts`
- Test: `src/lib/engine/parser.test.ts`, `src/lib/game/levelValidation.test.ts`

**Interfaces:** Produces every new type this plan depends on. Does NOT implement any new verb's runtime behavior (Tasks 2-5 do) — only types, parsing, and validation. `applyCommand`'s switch in `simulator.ts` needs stub cases for `routeAdd`/`traceroute` to stay exhaustive; add them here, replaced in Tasks 3/4.

- [ ] **Step 1: Confirm code style**

```bash
grep -c ';$' src/lib/engine/simulator.ts src/lib/engine/parser.ts
```

- [ ] **Step 2: Write the failing tests**

Add to `src/lib/engine/parser.test.ts`:

```ts
  it('parses route add', () => {
    expect(parseCommand('net route add operator dmz')).toEqual({ verb: 'routeAdd', from: 'operator', to: 'dmz' })
  })

  it('parses traceroute', () => {
    expect(parseCommand('net traceroute web')).toEqual({ verb: 'traceroute', host: 'web' })
  })

  it('route add without both subnets is null', () => {
    expect(parseCommand('net route add operator')).toBeNull()
  })
```

Add to `src/lib/game/levelValidation.test.ts` (following its existing pattern — read the file first to match style):

```ts
  it('accepts a host with subnet and cname', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: {
        hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP', subnet: 'dmz', cname: 'alias-for-web' } },
        firewall: {},
      },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'dig', host: 'web' } }],
      hints: [],
    })
    expect(level.initialState.hosts.web.subnet).toBe('dmz')
    expect(level.initialState.hosts.web.cname).toBe('alias-for-web')
  })

  it('defaults subnets/routes/scopedFirewall to empty when absent', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'dig' } }],
      hints: [],
    })
    expect(level.initialState.subnets).toEqual({})
    expect(level.initialState.routes).toEqual([])
    expect(level.initialState.scopedFirewall).toEqual([])
  })

  it('accepts explicit subnets/routes/scopedFirewall', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: {
        hosts: {},
        firewall: {},
        subnets: { dmz: { name: 'dmz' } },
        routes: [{ from: 'operator', to: 'dmz' }],
        scopedFirewall: [{ port: 80, fromSubnet: 'operator', protocol: 'HTTP', action: 'allow' }],
      },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'dig' } }],
      hints: [],
    })
    expect(level.initialState.subnets.dmz).toEqual({ name: 'dmz' })
    expect(level.initialState.routes).toEqual([{ from: 'operator', to: 'dmz' }])
    expect(level.initialState.scopedFirewall).toEqual([{ port: 80, fromSubnet: 'operator', protocol: 'HTTP', action: 'allow' }])
  })

  it('accepts commandRan with routeAdd verb and from/to fields', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'commandRan', verb: 'routeAdd', from: 'operator', to: 'dmz' } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'commandRan', verb: 'routeAdd', from: 'operator', to: 'dmz' })
  })

  it('accepts a scopedFirewallRule objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' })
  })

  it('accepts a hostReachable objective check', () => {
    const level = validateLevel({
      id: 'x', title: 't', description: 'd',
      initialState: { hosts: {}, firewall: {} },
      objectives: [{ description: 'd', check: { type: 'hostReachable', host: 'db', reachable: false } }],
      hints: [],
    })
    expect(level.objectives[0].check).toEqual({ type: 'hostReachable', host: 'db', reachable: false })
  })
```

- [ ] **Step 3: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts
```

- [ ] **Step 4: Extend `network.ts`**

Change `HostState`:

```ts
export interface HostState {
  name: string
  ip: string
  port: number
  protocol: string
  subnet?: string
  cname?: string
}
```

Add:

```ts
export interface SubnetState {
  name: string
}

export interface Route {
  from: string
  to: string
}

export interface ScopedFirewallRule {
  port: number
  fromSubnet?: string
  protocol?: string
  action: FirewallAction
}
```

Change `NetState`:

```ts
export interface NetState {
  hosts: Record<string, HostState>
  firewall: Record<string, FirewallAction>
  subnets: Record<string, SubnetState>
  routes: Route[]
  scopedFirewall: ScopedFirewallRule[]
}
```

Change `NetVerb`:

```ts
export type NetVerb = 'dig' | 'ping' | 'fwAllow' | 'fwDeny' | 'fwList' | 'routeAdd' | 'traceroute'
```

Change `ParsedCommand`:

```ts
export interface ParsedCommand {
  verb: NetVerb
  host?: string
  port?: number
  from?: string
  to?: string
}
```

- [ ] **Step 5: Extend `parser.ts`**

Add `'route'` and `'traceroute'` handling. Change:

```ts
export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'net') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]

  if (HOST_VERBS.has(verb)) {
    return { verb: verb as NetVerb, host: tokens[2] }
  }

  if (verb === 'fw') {
    const sub = tokens[2]
    if (!FW_SUBCOMMANDS.has(sub)) return null

    if (sub === 'list') return { verb: 'fwList' }

    const parsed = tokens[3] !== undefined ? Number(tokens[3]) : NaN
    const port = Number.isInteger(parsed) ? parsed : undefined
    return { verb: sub === 'allow' ? 'fwAllow' : 'fwDeny', port }
  }

  return null
}
```

to:

```ts
export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const tokens = tokenize(trimmed)
  if (tokens[0] !== 'net') return null
  if (tokens.length < 2) return null

  const verb = tokens[1]

  if (verb === 'traceroute') {
    return { verb: 'traceroute', host: tokens[2] }
  }

  if (HOST_VERBS.has(verb)) {
    return { verb: verb as NetVerb, host: tokens[2] }
  }

  if (verb === 'fw') {
    const sub = tokens[2]
    if (!FW_SUBCOMMANDS.has(sub)) return null

    if (sub === 'list') return { verb: 'fwList' }

    const parsed = tokens[3] !== undefined ? Number(tokens[3]) : NaN
    const port = Number.isInteger(parsed) ? parsed : undefined
    return { verb: sub === 'allow' ? 'fwAllow' : 'fwDeny', port }
  }

  if (verb === 'route') {
    const sub = tokens[2]
    if (sub !== 'add') return null
    const from = tokens[3]
    const to = tokens[4]
    if (from === undefined || to === undefined) return null
    return { verb: 'routeAdd', from, to }
  }

  return null
}
```

- [ ] **Step 6: Add the 2 new `ObjectiveCheck` types + extend `commandRan` to `objectives.ts`**

Change:

```ts
export type ObjectiveCheck =
  | { type: 'firewallRule'; port: number; action: FirewallAction }
  | { type: 'firewallExact'; rules: Record<string, FirewallAction> }
  | { type: 'commandRan'; verb: NetVerb; host?: string; port?: number }
```

to:

```ts
export type ObjectiveCheck =
  | { type: 'firewallRule'; port: number; action: FirewallAction }
  | { type: 'firewallExact'; rules: Record<string, FirewallAction> }
  | { type: 'commandRan'; verb: NetVerb; host?: string; port?: number; from?: string; to?: string }
  | { type: 'scopedFirewallRule'; port: number; fromSubnet?: string; protocol?: string; action: FirewallAction }
  | { type: 'hostReachable'; host: string; reachable: boolean }
```

- [ ] **Step 7: Update `levelValidation.ts` — the step most likely to silently drop a field if done carelessly**

Change `VALID_NET_VERBS`:

```ts
const VALID_NET_VERBS: ReadonlySet<string> = new Set(['dig', 'ping', 'fwAllow', 'fwDeny', 'fwList', 'routeAdd', 'traceroute'])
```

Change `VALID_CHECK_TYPES`:

```ts
const VALID_CHECK_TYPES: ReadonlySet<string> = new Set(['firewallRule', 'firewallExact', 'commandRan', 'scopedFirewallRule', 'hostReachable'])
```

Change `validateHostState`:

```ts
function validateHostState(levelId: string, name: string, value: unknown): HostState {
  if (!isRecord(value)) fail(levelId, `initialState.hosts.${name}`, 'must be an object')
  if (typeof value.name !== 'string') fail(levelId, `initialState.hosts.${name}.name`, 'must be a string')
  if (typeof value.ip !== 'string') fail(levelId, `initialState.hosts.${name}.ip`, 'must be a string')
  if (typeof value.port !== 'number') fail(levelId, `initialState.hosts.${name}.port`, 'must be a number')
  if (typeof value.protocol !== 'string') fail(levelId, `initialState.hosts.${name}.protocol`, 'must be a string')

  const host: HostState = { name: value.name, ip: value.ip, port: value.port, protocol: value.protocol }

  if (value.subnet !== undefined) {
    if (typeof value.subnet !== 'string') fail(levelId, `initialState.hosts.${name}.subnet`, 'must be a string when present')
    host.subnet = value.subnet
  }
  if (value.cname !== undefined) {
    if (typeof value.cname !== 'string') fail(levelId, `initialState.hosts.${name}.cname`, 'must be a string when present')
    host.cname = value.cname
  }

  return host
}
```

Add, near `validateFirewall`:

```ts
function validateSubnets(levelId: string, field: string, value: unknown): Record<string, SubnetState> {
  if (value === undefined) return {}
  if (!isRecord(value)) fail(levelId, field, 'must be an object when present')
  const subnets: Record<string, SubnetState> = {}
  for (const [name, entry] of Object.entries(value)) {
    if (!isRecord(entry) || typeof entry.name !== 'string') {
      fail(levelId, `${field}.${name}`, 'must be an object with a string "name"')
    }
    subnets[name] = { name: entry.name }
  }
  return subnets
}

function validateRoutes(levelId: string, field: string, value: unknown): Route[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array when present')
  return value.map((entry, i) => {
    if (!isRecord(entry) || typeof entry.from !== 'string' || typeof entry.to !== 'string') {
      fail(levelId, `${field}[${i}]`, 'must be an object with string "from" and "to"')
    }
    return { from: entry.from, to: entry.to }
  })
}

function validateScopedFirewall(levelId: string, field: string, value: unknown): ScopedFirewallRule[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(levelId, field, 'must be an array when present')
  return value.map((entry, i) => {
    const entryField = `${field}[${i}]`
    if (!isRecord(entry)) fail(levelId, entryField, 'must be an object')
    if (typeof entry.port !== 'number') fail(levelId, `${entryField}.port`, 'must be a number')
    if (!isFirewallAction(entry.action)) fail(levelId, `${entryField}.action`, 'must be "allow" or "deny"')
    const rule: ScopedFirewallRule = { port: entry.port, action: entry.action }
    if (entry.fromSubnet !== undefined) {
      if (typeof entry.fromSubnet !== 'string') fail(levelId, `${entryField}.fromSubnet`, 'must be a string when present')
      rule.fromSubnet = entry.fromSubnet
    }
    if (entry.protocol !== undefined) {
      if (typeof entry.protocol !== 'string') fail(levelId, `${entryField}.protocol`, 'must be a string when present')
      rule.protocol = entry.protocol
    }
    return rule
  })
}
```

Change `validateInitialState`:

```ts
function validateInitialState(levelId: string, value: unknown): NetState {
  if (!isRecord(value)) fail(levelId, 'initialState', 'must be an object')
  if (!isRecord(value.hosts)) fail(levelId, 'initialState.hosts', 'must be an object')

  const hosts: Record<string, HostState> = {}
  for (const [name, hostValue] of Object.entries(value.hosts)) {
    hosts[name] = validateHostState(levelId, name, hostValue)
  }

  const firewall = validateFirewall(levelId, 'initialState.firewall', value.firewall)
  const subnets = validateSubnets(levelId, 'initialState.subnets', value.subnets)
  const routes = validateRoutes(levelId, 'initialState.routes', value.routes)
  const scopedFirewall = validateScopedFirewall(levelId, 'initialState.scopedFirewall', value.scopedFirewall)

  return { hosts, firewall, subnets, routes, scopedFirewall }
}
```

Change the `commandRan` branch of `validateObjectiveCheck` (currently the trailing, comment-guarded branch) — add `from`/`to`:

```ts
  // type === 'commandRan'
  if (typeof value.verb !== 'string' || !VALID_NET_VERBS.has(value.verb)) {
    fail(levelId, `${field}.verb`, `must be one of ${[...VALID_NET_VERBS].join('/')}, got "${String(value.verb)}"`)
  }
  if (value.host !== undefined && typeof value.host !== 'string') {
    fail(levelId, `${field}.host`, 'must be a string when present')
  }
  if (value.port !== undefined && typeof value.port !== 'number') {
    fail(levelId, `${field}.port`, 'must be a number when present')
  }
  if (value.from !== undefined && typeof value.from !== 'string') {
    fail(levelId, `${field}.from`, 'must be a string when present')
  }
  if (value.to !== undefined && typeof value.to !== 'string') {
    fail(levelId, `${field}.to`, 'must be a string when present')
  }
  return {
    type: 'commandRan',
    verb: value.verb as NetVerb,
    host: value.host as string | undefined,
    port: value.port as number | undefined,
    from: value.from as string | undefined,
    to: value.to as string | undefined,
  }
```

Add 2 new branches before that trailing `commandRan` block (`type === 'firewallExact'` is the branch immediately before it — insert after that, before the `// type === 'commandRan'` comment):

```ts
  if (type === 'scopedFirewallRule') {
    if (typeof value.port !== 'number') fail(levelId, `${field}.port`, 'must be a number')
    if (!isFirewallAction(value.action)) fail(levelId, `${field}.action`, 'must be "allow" or "deny"')
    const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: value.port, action: value.action }
    if (value.fromSubnet !== undefined) {
      if (typeof value.fromSubnet !== 'string') fail(levelId, `${field}.fromSubnet`, 'must be a string when present')
      check.fromSubnet = value.fromSubnet
    }
    if (value.protocol !== undefined) {
      if (typeof value.protocol !== 'string') fail(levelId, `${field}.protocol`, 'must be a string when present')
      check.protocol = value.protocol
    }
    return check
  }

  if (type === 'hostReachable') {
    if (typeof value.host !== 'string' || value.host.length === 0) fail(levelId, `${field}.host`, 'must be a non-empty string')
    if (typeof value.reachable !== 'boolean') fail(levelId, `${field}.reachable`, 'must be a boolean')
    return { type: 'hostReachable', host: value.host, reachable: value.reachable }
  }
```

Add `SubnetState, Route, ScopedFirewallRule` to the top-of-file import from `'../engine/network'`.

- [ ] **Step 8: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts
```

- [ ] **Step 9: Keep `simulator.ts` and `levelManager.ts` exhaustive**

`createNetState()` needs the 3 new empty collections:

```ts
export function createNetState(): NetState {
  return { hosts: {}, firewall: {}, subnets: {}, routes: [], scopedFirewall: [] }
}
```

`applyCommand`'s switch needs 2 stub cases for exhaustiveness (replaced in Tasks 3/4):

```ts
    case 'routeAdd': return { state, output: 'not yet implemented', error: true }
    case 'traceroute': return { state, output: 'not yet implemented', error: true }
```

`checkObjective`'s switch in `levelManager.ts` needs 2 stub cases for exhaustiveness (replaced in Task 6):

```ts
    case 'scopedFirewallRule':
    case 'hostReachable':
      // Real evaluation lands in a later task; unreachable from any currently
      // shipped level, so fail closed rather than silently passing.
      return false
```

- [ ] **Step 10: Confirm the FULL suite and type-check still pass**

```bash
pnpm check && pnpm exec vitest run
```

Expected: 0 type errors, full suite green, all 8 shipped levels still register and pass unchanged.

- [ ] **Step 11: Commit**

```bash
git add src/lib/engine/network.ts src/lib/engine/parser.ts src/lib/engine/simulator.ts src/lib/game/objectives.ts src/lib/game/levelValidation.ts src/lib/game/levelManager.ts src/lib/engine/parser.test.ts src/lib/game/levelValidation.test.ts
git commit -m "feat: add subnet/route/scoped-firewall/CNAME data model, route add + traceroute parsing, validation guard sync, new objective checks"
```

---

## Task 2: Scoped firewall matching + routing gate in `net ping`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handlePing`, plus a shared `hasRoute`/`matchScopedFirewall` helper pair)
- Test: `src/lib/engine/simulator.test.ts`

**Interfaces:** `hasRoute(state, fromSubnet, toSubnet): boolean` and `matchScopedFirewall(state, rule criteria): FirewallAction | undefined` are used by both `handlePing` (this task) and `handleTraceroute`/`checkObjective`'s `hostReachable` (Tasks 4/6) — export both from `simulator.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
const OPERATOR_SUBNET = 'operator'

  it('ping succeeds for a host with no subnet, exactly as before (backward compat)', () => {
    const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } }, firewall: { '80': 'allow' as const } }
    const result = applyCommand(state, { verb: 'ping', host: 'web' })
    expect(result.error).toBeFalsy()
  })

  it('ping fails with "no route" when the host has a subnet and no route exists to it', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
      firewall: { '80': 'allow' as const },
    }
    const result = applyCommand(state, { verb: 'ping', host: 'web' })
    expect(result.error).toBe(true)
    expect(result.output).toContain('sin ruta')
  })

  it('ping succeeds when a route exists and the flat firewall allows it (no scoped rules)', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
      firewall: { '80': 'allow' as const },
      routes: [{ from: 'operator', to: 'dmz' }],
    }
    const result = applyCommand(state, { verb: 'ping', host: 'web' })
    expect(result.error).toBeFalsy()
  })

  it('a scoped rule matching fromSubnet+protocol beats a flat firewall allow', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
      firewall: { '80': 'allow' as const },
      routes: [{ from: 'operator', to: 'dmz' }],
      scopedFirewall: [{ port: 80, fromSubnet: 'operator', protocol: 'HTTP', action: 'deny' as const }],
    }
    const result = applyCommand(state, { verb: 'ping', host: 'web' })
    expect(result.error).toBe(true)
  })

  it('a wildcard scoped rule beats the flat firewall when no more specific rule matches', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
      firewall: { '80': 'deny' as const },
      routes: [{ from: 'operator', to: 'dmz' }],
      scopedFirewall: [{ port: 80, action: 'allow' as const }],
    }
    const result = applyCommand(state, { verb: 'ping', host: 'web' })
    expect(result.error).toBeFalsy()
  })

  it('falls through to the flat firewall when no scoped rule matches this port at all', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
      firewall: { '80': 'deny' as const },
      routes: [{ from: 'operator', to: 'dmz' }],
      scopedFirewall: [{ port: 443, action: 'allow' as const }],
    }
    const result = applyCommand(state, { verb: 'ping', host: 'web' })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add `OPERATOR_SUBNET`, `hasRoute`, `matchScopedFirewall`, and rework `handlePing`**

Add near the top of `simulator.ts`:

```ts
export const OPERATOR_SUBNET = 'operator'

export function hasRoute(state: NetState, from: string, to: string): boolean {
  if (from === to) return true
  return state.routes.some((r) => r.from === from && r.to === to)
}

function specificity(rule: ScopedFirewallRule): number {
  return (rule.fromSubnet !== undefined ? 2 : 0) + (rule.protocol !== undefined ? 1 : 0)
}

export function matchScopedFirewall(state: NetState, port: number, protocol: string): FirewallAction | undefined {
  const candidates = state.scopedFirewall.filter(
    (r) =>
      r.port === port &&
      (r.fromSubnet === undefined || r.fromSubnet === OPERATOR_SUBNET) &&
      (r.protocol === undefined || r.protocol.toLowerCase() === protocol.toLowerCase()),
  )
  if (candidates.length === 0) return undefined
  const best = candidates.reduce((a, b) => (specificity(b) > specificity(a) ? b : a))
  return best.action
}
```

Change `handlePing` from:

```ts
function handlePing(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net ping" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  const action = firewallAction(state, host.port)
  if (action !== 'allow') {
    return {
      state,
      output: `Error: ${host.name} (${host.ip}) puerto ${host.port} bloqueado por el firewall (blocked by firewall)`,
      error: true,
    }
  }

  return { state, output: `${host.name} (${host.ip}) - ${host.protocol} tcp/${host.port}: respuesta OK` }
}
```

to:

```ts
function handlePing(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net ping" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  if (host.subnet !== undefined && !hasRoute(state, OPERATOR_SUBNET, host.subnet)) {
    return { state, output: `Error: sin ruta a ${host.name} (no route)`, error: true }
  }

  const scoped = matchScopedFirewall(state, host.port, host.protocol)
  const action = scoped ?? firewallAction(state, host.port)
  if (action !== 'allow') {
    return {
      state,
      output: `Error: ${host.name} (${host.ip}) puerto ${host.port} bloqueado por el firewall (blocked by firewall)`,
      error: true,
    }
  }

  return { state, output: `${host.name} (${host.ip}) - ${host.protocol} tcp/${host.port}: respuesta OK` }
}
```

Add `NetState, ScopedFirewallRule` to the top-of-file type import if not already present.

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Confirm the 8 shipped levels are unaffected**

```bash
pnpm exec vitest run src/levels/index.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: net ping gains a subnet routing gate and scoped-firewall precedence over the flat firewall"
```

---

## Task 3: `net route add`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleRouteAdd`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  it('route add appends a directional route', () => {
    const result = applyCommand(createNetState(), { verb: 'routeAdd', from: 'operator', to: 'dmz' })
    expect(result.error).toBeFalsy()
    expect(result.state.routes).toEqual([{ from: 'operator', to: 'dmz' }])
  })

  it('route add does not grant the reverse direction', () => {
    const result = applyCommand(createNetState(), { verb: 'routeAdd', from: 'operator', to: 'dmz' })
    expect(hasRoute(result.state, 'dmz', 'operator')).toBe(false)
  })

  it('route add requires both subnets', () => {
    const result = applyCommand(createNetState(), { verb: 'routeAdd', from: 'operator', to: undefined })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add `handleRouteAdd`**

```ts
function handleRouteAdd(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.from || !cmd.to) {
    return { state, output: '"net route add" requiere una subred de origen y una de destino.', error: true }
  }
  return {
    state: { ...state, routes: [...state.routes, { from: cmd.from, to: cmd.to }] },
    output: `Ruta agregada: ${cmd.from} -> ${cmd.to}`,
  }
}
```

Replace the `case 'routeAdd':` stub with:

```ts
    case 'routeAdd': return handleRouteAdd(state, cmd)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: net route add appends a directional subnet route"
```

---

## Task 4: `net traceroute`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleTraceroute`, BFS path helper)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  it('traceroute to a host with no subnet is a direct single hop', () => {
    const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } } }
    const result = applyCommand(state, { verb: 'traceroute', host: 'web' })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('web')
  })

  it('traceroute finds a multi-hop path through routes', () => {
    const state = {
      ...createNetState(),
      hosts: { db: { name: 'db', ip: '10.0.2.20', port: 5432, protocol: 'TCP', subnet: 'data' } },
      routes: [{ from: 'operator', to: 'dmz' }, { from: 'dmz', to: 'data' }],
    }
    const result = applyCommand(state, { verb: 'traceroute', host: 'db' })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('operator')
    expect(result.output).toContain('dmz')
    expect(result.output).toContain('data')
  })

  it('traceroute errors with "no route" when no path exists', () => {
    const state = {
      ...createNetState(),
      hosts: { db: { name: 'db', ip: '10.0.2.20', port: 5432, protocol: 'TCP', subnet: 'data' } },
    }
    const result = applyCommand(state, { verb: 'traceroute', host: 'db' })
    expect(result.error).toBe(true)
    expect(result.output).toContain('sin ruta')
  })

  it('traceroute errors for an unknown host', () => {
    const result = applyCommand(createNetState(), { verb: 'traceroute', host: 'ghost' })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Add a BFS path helper and `handleTraceroute`**

```ts
function shortestSubnetPath(state: NetState, from: string, to: string): string[] | undefined {
  if (from === to) return [from]
  const queue: string[][] = [[from]]
  const visited = new Set([from])
  while (queue.length > 0) {
    const path = queue.shift()!
    const last = path[path.length - 1]
    for (const route of state.routes) {
      if (route.from !== last || visited.has(route.to)) continue
      const nextPath = [...path, route.to]
      if (route.to === to) return nextPath
      visited.add(route.to)
      queue.push(nextPath)
    }
  }
  return undefined
}

function handleTraceroute(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net traceroute" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  if (host.subnet === undefined) {
    return { state, output: `${OPERATOR_SUBNET} -> ${host.name} (1 hop, directo)` }
  }

  const path = shortestSubnetPath(state, OPERATOR_SUBNET, host.subnet)
  if (!path) {
    return { state, output: `Error: sin ruta a ${host.name} (no route)`, error: true }
  }

  return { state, output: path.join(' -> ') }
}
```

Replace the `case 'traceroute':` stub with:

```ts
    case 'traceroute': return handleTraceroute(state, cmd)
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: net traceroute computes a BFS hop path over subnet routes"
```

---

## Task 5: DNS depth — CNAME chains + explicit NXDOMAIN in `net dig`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleDig`)
- Test: `src/lib/engine/simulator.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
  it('dig on an unknown host reports NXDOMAIN explicitly', () => {
    const result = applyCommand(createNetState(), { verb: 'dig', host: 'ghost' })
    expect(result.error).toBe(true)
    expect(result.output).toContain('NXDOMAIN')
  })

  it('dig on a plain A record resolves directly, unchanged from before', () => {
    const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } } }
    const result = applyCommand(state, { verb: 'dig', host: 'web' })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('10.0.0.5')
  })

  it('dig follows a single CNAME hop to the final A record', () => {
    const state = {
      ...createNetState(),
      hosts: {
        alias: { name: 'alias', ip: '', port: 80, protocol: 'HTTP', cname: 'web' },
        web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' },
      },
    }
    const result = applyCommand(state, { verb: 'dig', host: 'alias' })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('web')
    expect(result.output).toContain('10.0.0.5')
  })

  it('dig follows a multi-hop CNAME chain', () => {
    const state = {
      ...createNetState(),
      hosts: {
        a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
        b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'c' },
        c: { name: 'c', ip: '10.0.0.9', port: 80, protocol: 'HTTP' },
      },
    }
    const result = applyCommand(state, { verb: 'dig', host: 'a' })
    expect(result.error).toBeFalsy()
    expect(result.output).toContain('10.0.0.9')
  })

  it('dig detects a CNAME cycle without hanging', () => {
    const state = {
      ...createNetState(),
      hosts: {
        a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
        b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'a' },
      },
    }
    const result = applyCommand(state, { verb: 'dig', host: 'a' })
    expect(result.error).toBe(true)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts
```

- [ ] **Step 3: Rework `handleDig`**

Change from:

```ts
function handleDig(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net dig" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  return { state, output: `${host.name} resuelve a ${host.ip}` }
}
```

to:

```ts
function handleDig(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net dig" requiere un host.', error: true }
  }

  const chain: string[] = []
  let current = cmd.host
  const visited = new Set<string>()

  while (true) {
    if (visited.has(current)) {
      return { state, output: `Error: ciclo de CNAME detectado en la cadena ${chain.join(' -> ')}`, error: true }
    }
    visited.add(current)

    const host = resolveHost(state, current)
    if (!host) {
      return { state, output: `Error: NXDOMAIN: no existe el host "${current}"`, error: true }
    }

    if (host.cname === undefined) {
      const lines = [...chain.map((name) => `${name} es un CNAME de`), `${host.name} resuelve a ${host.ip}`]
      return { state, output: lines.join(' ') }
    }

    chain.push(host.name)
    current = host.cname
  }
}
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/engine/simulator.test.ts && pnpm check && pnpm exec vitest run
```

Expected: full suite green, no `not yet implemented` stub cases remain (`grep -n "not yet implemented" src/lib/engine/simulator.ts` returns nothing).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts
git commit -m "feat: net dig follows CNAME chains and reports explicit NXDOMAIN"
```

---

## Task 6: Wire real `scopedFirewallRule`/`hostReachable` evaluation into `checkObjective`

**Files:**
- Modify: `src/lib/game/levelManager.ts`
- Test: `src/lib/game/levelManager.test.ts`

**Interfaces:** Consumes `hasRoute`/`matchScopedFirewall`/`OPERATOR_SUBNET` exported from `simulator.ts` in Task 2 — import them, do not duplicate the routing/firewall-precedence logic.

- [ ] **Step 1: Write the failing tests**

```ts
  it('scopedFirewallRule objective is satisfied when a matching rule with that action exists', () => {
    const state = { ...createNetState(), scopedFirewall: [{ port: 80, fromSubnet: 'operator', action: 'allow' as const }] }
    const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('scopedFirewallRule objective is not satisfied when the action differs', () => {
    const state = { ...createNetState(), scopedFirewall: [{ port: 80, fromSubnet: 'operator', action: 'deny' as const }] }
    const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: 80, fromSubnet: 'operator', action: 'allow' }
    expect(checkObjective(check, state, [])).toBe(false)
  })

  it('hostReachable objective is satisfied when the host is currently reachable', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { '80': 'allow' as const },
    }
    const check: ObjectiveCheck = { type: 'hostReachable', host: 'web', reachable: true }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('hostReachable objective can assert a negative (still unreachable)', () => {
    const state = {
      ...createNetState(),
      hosts: { db: { name: 'db', ip: '10.0.0.20', port: 5432, protocol: 'TCP', subnet: 'data' } },
    }
    const check: ObjectiveCheck = { type: 'hostReachable', host: 'db', reachable: false }
    expect(checkObjective(check, state, [])).toBe(true)
  })

  it('hostReachable is false for an unknown host regardless of the expected value', () => {
    const state = createNetState()
    expect(checkObjective({ type: 'hostReachable', host: 'ghost', reachable: true }, state, [])).toBe(false)
    expect(checkObjective({ type: 'hostReachable', host: 'ghost', reachable: false }, state, [])).toBe(false)
  })
```

- [ ] **Step 2: Run to verify it fails (RED)**

```bash
pnpm exec vitest run src/lib/game/levelManager.test.ts
```

- [ ] **Step 3: Replace the stubs**

Import `hasRoute, matchScopedFirewall, OPERATOR_SUBNET` from `'../engine/simulator'` at the top of `levelManager.ts`.

Replace:

```ts
    case 'scopedFirewallRule':
    case 'hostReachable':
      // Real evaluation lands in a later task; unreachable from any currently
      // shipped level, so fail closed rather than silently passing.
      return false
```

with:

```ts
    case 'scopedFirewallRule':
      return state.scopedFirewall.some(
        (r) =>
          r.port === check.port &&
          r.fromSubnet === check.fromSubnet &&
          r.protocol === check.protocol &&
          r.action === check.action,
      )
    case 'hostReachable': {
      const host = state.hosts[check.host]
      if (!host) return false
      const hasRouteToHost = host.subnet === undefined || hasRoute(state, OPERATOR_SUBNET, host.subnet)
      const scoped = matchScopedFirewall(state, host.port, host.protocol)
      const action = scoped ?? (state.firewall[String(host.port)] ?? 'deny')
      const reachable = hasRouteToHost && action === 'allow'
      return reachable === check.reachable
    }
```

- [ ] **Step 4: Run the tests again to verify they pass (GREEN)**

```bash
pnpm exec vitest run src/lib/game/levelManager.test.ts && pnpm check && pnpm exec vitest run
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/levelManager.ts src/lib/game/levelManager.test.ts
git commit -m "fix: wire real scopedFirewallRule/hostReachable evaluation into checkObjective"
```

---

## Task 7: The `advanced-` levels + registry wiring

**Files:**
- Create: `src/levels/advanced-01.json` through `advanced-10.json` (adjust count during authoring if natural groupings suggest 8-12)
- Modify: `src/levels/index.ts`
- Modify: `src/lib/game/progression.ts` (add an `ADVANCED_PREFIX` tier locked behind challenges completion)
- Test: `src/levels/index.test.ts` (check whether a solvability-replay harness already exists here — extend it if so)

**Level topics** (one concept-cluster per level; author real, complete JSON — Spanish hints matching the existing 8 levels' tone; no `category` field, follow the `id`-prefix convention):

1. **advanced-01**: basic scoped firewall rule — flat firewall would allow, but a scoped deny rule for the operator's subnet wins; verify with `scopedFirewallRule`.
2. **advanced-02**: subnet with no route — `net ping`/`net traceroute` both fail with "sin ruta" until `net route add operator <subnet>`; verify with `commandRan` (verb `routeAdd`) plus `commandRan` (verb `ping`, host).
3. **advanced-03**: asymmetric routing — a route `dmz -> data` exists but not `operator -> dmz`; player must add the missing leg; verify with `hostReachable: true` for a data-subnet host.
4. **advanced-04**: firewall + subnet combined — route exists but the specific scoped rule the player adds must match both `fromSubnet` and `protocol` to win over a conflicting flat/wildcard rule; verify with `hostReachable: true`.
5. **advanced-05**: simple 1-hop CNAME — verify with `commandRan` (verb `dig`, host = the alias name).
6. **advanced-06**: multi-hop CNAME chain plus a sibling typo'd host name producing NXDOMAIN — verify with 2 objectives: `commandRan` (dig on the real alias) and `commandRan` (dig verb only, no host, to prove *a* dig ran — NXDOMAIN itself can't be a positive objective since a failed dig never reaches `ranCommands`).
7. **advanced-07**: multi-hop traceroute (3+ subnets) — verify with `commandRan` (verb `traceroute`, host).
8. **advanced-08**: traceroute with no route — player must confirm the clean "sin ruta" error occurs, then add the route and re-run; verify with 2 objectives so the check can't be satisfied by skipping straight past the failure (mirror the anti-shortcut pattern from `oh-my-monitoring`'s advanced-02/08 fix: pair a `commandRan` guard for the fixing action with the final positive check) — e.g. `commandRan` (verb `routeAdd`) plus `commandRan` (verb `traceroute`, host).
9. **advanced-09**: `hostReachable: false` negative objective — confirm a host stays deliberately unreachable (no route added, or a scoped deny rule left in place) without the player needing to do anything that would appear in `ranCommands`.
10. **advanced-10 (capstone)**: combine several — a multi-subnet topology needing at least one route add, one scoped firewall rule, a CNAME dig, and a traceroute, culminating in one `hostReachable: true` objective plus 2-3 `commandRan` guards for the actions taken along the way.

- [ ] **Step 1: Read all 8 existing levels once more for exact JSON schema/style, and check `src/levels/index.test.ts` for an existing solvability-replay harness (a `SOLUTIONS` map replaying literal commands through `parseCommand`/`applyCommand`/`checkAllObjectives`) — extend it if one exists, don't invent a parallel mechanism if not.**

- [ ] **Step 2: Author the 8-10 level JSON files.** Only include `subnets`/`routes`/`scopedFirewall` in a level's `initialState` where that level actually needs them — omit entirely for levels that don't (matches the "no defensive churn" principle already used in this plan's Global Constraints).

- [ ] **Step 3: Add the `advanced-` prefix tier to `progression.ts`.** Change:

```ts
const CHALLENGES_PREFIX = 'challenges-'
const BASICS_PREFIX = 'basics-'

export function isChallengeLevel(level: Level): boolean {
  return level.id.startsWith(CHALLENGES_PREFIX)
}

export function areAllBasicsComplete(
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  return isChallengeLevel(level) && !areAllBasicsComplete(allLevels, progress)
}
```

to:

```ts
const CHALLENGES_PREFIX = 'challenges-'
const BASICS_PREFIX = 'basics-'
const ADVANCED_PREFIX = 'advanced-'

export function isChallengeLevel(level: Level): boolean {
  return level.id.startsWith(CHALLENGES_PREFIX)
}

export function isAdvancedLevel(level: Level): boolean {
  return level.id.startsWith(ADVANCED_PREFIX)
}

export function areAllBasicsComplete(
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const basics = allLevels.filter((l) => l.id.startsWith(BASICS_PREFIX))
  return basics.length > 0 && basics.every((l) => progress[l.id]?.completed === true)
}

export function areAllChallengesComplete(
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  const challenges = allLevels.filter((l) => l.id.startsWith(CHALLENGES_PREFIX))
  return challenges.length > 0 && challenges.every((l) => progress[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  allLevels: Level[],
  progress: Record<string, LevelProgress>,
): boolean {
  if (isAdvancedLevel(level)) return !areAllChallengesComplete(allLevels, progress)
  return isChallengeLevel(level) && !areAllBasicsComplete(allLevels, progress)
}
```

Add matching tests to `progression.test.ts` (read the file first to match its existing style) covering: an advanced level locked when challenges are incomplete, unlocked once all challenges are complete, and that `isChallengeLevel`/`areAllBasicsComplete` behavior for basics/challenges is unchanged.

- [ ] **Step 4: Wire into `src/levels/index.ts`**, following the exact existing import/registration pattern.

- [ ] **Step 5: Run the full suite and check every new level registers and (if a solvability harness exists) solves.**

```bash
pnpm exec vitest run && pnpm check
```

- [ ] **Step 6: Commit**

```bash
git add src/levels/advanced-*.json src/levels/index.ts src/lib/game/progression.ts src/lib/game/progression.test.ts
git commit -m "feat: add advanced tier — 8-10 new levels (scoped firewall, subnets/routing, CNAME/NXDOMAIN, traceroute)"
```

---

## Task 8: Full regression check + push

- [ ] **Step 1:** `pnpm check && pnpm exec vitest run`
- [ ] **Step 2:** `git log origin/master..HEAD --oneline && git push`

---

## Self-Review Notes (writing-plans skill requirement)

**Spec coverage:** all 7 spec sections covered across 6 feature tasks + 1 content task + 1 verification task.

**Placeholder scan:** every step has real, complete code reflecting the actual current state of each file (verified live before writing this plan).

**Type consistency check:** `ParsedCommand`'s new `from`/`to` fields are consumed with the same names across Task 1 (parser), Task 3 (`handleRouteAdd`), and Task 1's `commandRan` check extension. `hasRoute`/`matchScopedFirewall`/`OPERATOR_SUBNET` are defined once in Task 2 and reused (not reimplemented) by Task 4's traceroute and Task 6's `checkObjective` wiring — this DRY reuse is called out explicitly in both tasks' Interfaces blocks.

**Known risk carried forward from the spec:** the same field-by-field reconstruction risk in `levelValidation.ts` that caused real regressions in sibling projects this session — Task 1's Step 7 handles every new field explicitly; verify empirically after Task 1 (existing 8 levels still register) before treating the type extension as safe for later tasks to build on.
