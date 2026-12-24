# oh-my-networking: Wave 2b Fidelity Fixes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Six small, independent hardening fixes over the existing engine (protocol-case consistency, a hardcoded-transport ping bug, duplicated reachability logic, port validation gaps, and two output-fidelity inconsistencies in `net dig`/`net fw list`). Zero new verbs, mechanics, or levels.

**Architecture:** No structural changes — every fix is a targeted edit inside `simulator.ts` or `levelValidation.ts`, with one small consumer-side edit in `levelManager.ts`. No new files.

**Tech Stack:** TypeScript, Vitest, npm, Svelte.

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-networking/docs/superpowers/specs/2026-07-19-oh-my-networking-wave2b-fidelity-fixes-design.md`

## Global Constraints

- No `Date.now()`, no `setTimeout`, no real wall-clock — none of these fixes are time-adjacent, but this stays true for the whole pass regardless.
- **Zero level JSON changes.** No shipped level's `initialState`/`objectives` gets touched. Cosmetic `CommandResult.output` string changes are fine; nothing an `ObjectiveCheck` reads may change behavior.
- After **every** task below: run the full test suite (`npm run test`), typecheck (`npm run check`), AND explicitly confirm `src/levels/index.test.ts` still passes (it asserts all 18 levels register and each one's scripted solution satisfies every objective) — this is the empirical backstop the spec's risk check relies on. Do not just eyeball it; run it.
- Match this repo's existing code style: no semicolons, single quotes, 2-space indent (confirmed via `grep -c ';$' src/lib/engine/simulator.ts` → 0).
- Follow TDD: write/extend the failing test first, watch it fail for the right reason, then implement.

All commands below assume `cd /home/lautaro/Documentos/GitHub/oh-my-networking` first.

---

## Task 1: Shared `protocolsMatch` helper — fix the protocol-case inconsistency

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/game/levelManager.ts`
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`

**What:** Extract the case-insensitive protocol comparison already inlined in `matchScopedFirewall` into an exported `protocolsMatch(a: string | undefined, b: string | undefined): boolean` in `simulator.ts` (`undefined === undefined` → true; one-defined-one-not → false; both defined → case-insensitive equal). Use it in `matchScopedFirewall`. Use it in `levelManager.ts`'s `scopedFirewallRule` check in place of the current exact `r.protocol === check.protocol`.

- [ ] **Step 1: Write the failing tests**

Add to `simulator.test.ts` (new `describe('protocolsMatch')` block or alongside the existing scoped-firewall tests) a case proving `matchScopedFirewall` already works case-insensitively (should currently pass — this is a characterization test, not a new behavior):

```ts
it('matches a scoped rule protocol case-insensitively', () => {
  const state = {
    ...createNetState(),
    scopedFirewall: [{ port: 80, protocol: 'http', action: 'deny' as const }],
  }
  expect(matchScopedFirewall(state, 80, 'HTTP')).toBe('deny')
})
```

Add to `levelManager.test.ts`, alongside the existing `scopedFirewallRule` tests:

```ts
it('scopedFirewallRule objective matches protocol case-insensitively against the rule', () => {
  const state = { ...createNetState(), scopedFirewall: [{ port: 80, protocol: 'HTTPS', action: 'allow' as const }] }
  const check: ObjectiveCheck = { type: 'scopedFirewallRule', port: 80, protocol: 'https', action: 'allow' }
  expect(checkObjective(check, state, [])).toBe(true)
})
```

Run `npm run test -- --run` — the `levelManager.test.ts` case should currently FAIL (exact `===` comparison), the `simulator.test.ts` case should currently PASS (characterizing existing correct behavior).

- [ ] **Step 2: Implement**

In `simulator.ts`, add near `specificity`:

```ts
export function protocolsMatch(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.toLowerCase() === b.toLowerCase()
}
```

Update `matchScopedFirewall`'s filter to use it: `(r.protocol === undefined || protocolsMatch(r.protocol, protocol))`.

In `levelManager.ts`, import `protocolsMatch` alongside the existing `hasRoute, matchScopedFirewall, OPERATOR_SUBNET` import, and change the `scopedFirewallRule` case to:

```ts
case 'scopedFirewallRule':
  return state.scopedFirewall.some(
    (r) =>
      r.port === check.port &&
      r.fromSubnet === check.fromSubnet &&
      protocolsMatch(r.protocol, check.protocol) &&
      r.action === check.action,
  )
```

- [ ] **Step 3: Verify**

```bash
npm run test -- --run
npm run check
```

Confirm both new tests pass, all 167+ prior tests still pass, 0 typecheck errors, and `src/levels/index.test.ts`'s 18-level suite is green (it runs as part of `npm run test`).

- [ ] **Step 4: Commit**

`fix: make scopedFirewallRule protocol comparison case-insensitive, matching matchScopedFirewall`

---

## Task 2: Fix `net ping`'s hardcoded `tcp/` transport label

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**What:** `handlePing`'s success message always renders `${host.protocol} tcp/${host.port}` even when `host.protocol` is `'UDP'`, producing self-contradictory output (`"UDP tcp/161"`). Derive the port descriptor from the host's own protocol: if it's already a transport-layer protocol (`tcp`/`udp`, case-insensitive), show it directly as the descriptor (`udp/161`, no redundant prefix); otherwise (application-layer protocols like `HTTP`/`HTTPS`, which ride over TCP) keep today's `PROTOCOL tcp/port` shape unchanged.

- [ ] **Step 1: Write the failing test**

Add to `simulator.test.ts`'s `describe('ping')` block:

```ts
it('ping success message reflects UDP transport instead of hardcoding tcp', () => {
  const state = stateWith({ sensor: host({ name: 'sensor', protocol: 'UDP', port: 161 }) }, { '161': 'allow' })
  const result = applyCommand(state, parseCommand('net ping sensor')!)
  expect(result.error).toBeUndefined()
  expect(result.output).toContain('udp/161')
  expect(result.output).not.toContain('UDP tcp/')
})

it('ping success message keeps the existing HTTP-over-tcp shape unchanged', () => {
  const state = stateWith({ web: host() }, { '80': 'allow' })
  const result = applyCommand(state, parseCommand('net ping web')!)
  expect(result.output).toContain('HTTP tcp/80')
})
```

Run `npm run test -- --run` — the UDP case should FAIL (`UDP tcp/161` is what today's code produces), the HTTP case should PASS (characterizing current behavior that must not regress).

- [ ] **Step 2: Implement**

In `simulator.ts`, add a small helper near `firewallAction`:

```ts
const TRANSPORT_PROTOCOLS: ReadonlySet<string> = new Set(['tcp', 'udp'])

function portDescriptor(host: HostState): string {
  const lower = host.protocol.toLowerCase()
  if (TRANSPORT_PROTOCOLS.has(lower)) return `${lower}/${host.port}`
  return `tcp/${host.port}`
}
```

Update `handlePing`'s success line:

```ts
return { state, output: `${host.name} (${host.ip}) - ${host.protocol} ${portDescriptor(host)}: respuesta OK` }
```

Wait — re-check: for a `TCP`-declared host this now renders `TCP tcp/22` unchanged from today (no regression, since today's hardcoded value already produced this for TCP hosts) — verify this explicitly for `advanced-03`'s `backup` host (`protocol: 'TCP'`) and `advanced-07`'s `core-db` (`protocol: 'TCP'`) via `index.test.ts`, not just by inspection.

- [ ] **Step 3: Verify**

```bash
npm run test -- --run
npm run check
```

- [ ] **Step 4: Commit**

`fix: net ping no longer hardcodes tcp/ for UDP-declared hosts`

---

## Task 3: Extract shared reachability helpers (`isRouteReachable`/`isFirewallAllowed`/`isHostReachable`)

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Modify: `src/lib/game/levelManager.ts`
- Test: `src/lib/engine/simulator.test.ts`, `src/lib/game/levelManager.test.ts`

**What:** `handlePing` and the `hostReachable` objective check independently recompute the same route+firewall reachability logic. Extract it once in `simulator.ts`, exported, and use it from both call sites. Pure refactor — no observable behavior change (guarded by the full existing test suite, which already covers both call sites' behavior).

- [ ] **Step 1: Write the failing test (characterization, proves the new export exists and matches old behavior)**

Add to `simulator.test.ts`:

```ts
describe('isHostReachable', () => {
  it('is true when there is a route and the firewall allows the port', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
      firewall: { '80': 'allow' as const },
      routes: [{ from: 'operator', to: 'dmz' }],
    }
    expect(isHostReachable(state, state.hosts.web)).toBe(true)
  })

  it('is false when there is no route to the host subnet', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP', subnet: 'dmz' } },
      firewall: { '80': 'allow' as const },
    }
    expect(isHostReachable(state, state.hosts.web)).toBe(false)
  })

  it('is false when the firewall blocks the port even with a route', () => {
    const state = {
      ...createNetState(),
      hosts: { web: { name: 'web', ip: '10.0.1.5', port: 80, protocol: 'HTTP' } },
      firewall: {},
    }
    expect(isHostReachable(state, state.hosts.web)).toBe(false)
  })
})
```

This will fail with a compile/import error (`isHostReachable` doesn't exist yet) — expected RED state.

- [ ] **Step 2: Implement**

In `simulator.ts`, replace the ad-hoc logic inside `handlePing` with exported helpers:

```ts
export function isRouteReachable(state: NetState, host: HostState): boolean {
  return host.subnet === undefined || hasRoute(state, OPERATOR_SUBNET, host.subnet)
}

export function isFirewallAllowed(state: NetState, host: HostState): boolean {
  const scoped = matchScopedFirewall(state, host.port, host.protocol)
  return (scoped ?? firewallAction(state, host.port)) === 'allow'
}

export function isHostReachable(state: NetState, host: HostState): boolean {
  return isRouteReachable(state, host) && isFirewallAllowed(state, host)
}
```

Rewrite `handlePing` to call these while preserving its distinct error messages per failure reason (route vs. firewall) — do NOT collapse to a single `isHostReachable` call in `handlePing`, since it needs to know *which* check failed to pick the right error string:

```ts
function handlePing(state: NetState, cmd: ParsedCommand): CommandResult {
  if (!cmd.host) {
    return { state, output: '"net ping" requiere un host.', error: true }
  }

  const host = resolveHost(state, cmd.host)
  if (!host) {
    return { state, output: `Error: no se pudo resolver "${cmd.host}" (unknown host)`, error: true }
  }

  if (!isRouteReachable(state, host)) {
    return { state, output: `Error: sin ruta a ${host.name} (no route)`, error: true }
  }

  if (!isFirewallAllowed(state, host)) {
    return {
      state,
      output: `Error: ${host.name} (${host.ip}) puerto ${host.port} bloqueado por el firewall (blocked by firewall)`,
      error: true,
    }
  }

  return { state, output: `${host.name} (${host.ip}) - ${host.protocol} ${portDescriptor(host)}: respuesta OK` }
}
```

In `levelManager.ts`, import `isHostReachable` from `../engine/simulator` (drop the now-unused `hasRoute`/`matchScopedFirewall` imports if nothing else in the file uses them — check first) and simplify the `hostReachable` case:

```ts
case 'hostReachable': {
  const host = state.hosts[check.host]
  if (!host) return false
  return isHostReachable(state, host) === check.reachable
}
```

- [ ] **Step 3: Verify**

```bash
npm run test -- --run
npm run check
```

Confirm every prior `ping`/`hostReachable` test in both `simulator.test.ts` and `levelManager.test.ts` still passes unchanged, plus the 3 new `isHostReachable` cases, plus all 18 levels in `index.test.ts`.

- [ ] **Step 4: Commit**

`refactor: extract shared isRouteReachable/isFirewallAllowed/isHostReachable, dedupe ping and hostReachable-check logic`

---

## Task 4: Port validation guards in `levelValidation.ts`

**Files:**
- Modify: `src/lib/game/levelValidation.ts`
- Test: `src/lib/game/levelValidation.test.ts`

**What:** Add a shared `isValidPort(value: unknown): value is number` guard (integer, `1 <= n <= 65535`) and use it everywhere a `port` number is currently checked with only `typeof value.port !== 'number'`: `validateHostState` (host port), `validateScopedFirewall` (rule port), `validateObjectiveCheck`'s `firewallRule` and `scopedFirewallRule` branches (check port). Add a companion `isValidPortKey(key: string): boolean` for `validateFirewall`'s object keys (used by both `initialState.firewall` and `firewallExact.rules`).

- [ ] **Step 1: Write the failing tests**

Add to `levelValidation.test.ts`:

```ts
it('throws when a host port is not a positive integer', () => {
  const raw = validRawLevel({
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 0, protocol: 'HTTP' } },
      firewall: {},
    },
  })
  expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
})

it('throws when a host port is out of range', () => {
  const raw = validRawLevel({
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 70000, protocol: 'HTTP' } },
      firewall: {},
    },
  })
  expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
})

it('throws when a host port is not an integer', () => {
  const raw = validRawLevel({
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80.5, protocol: 'HTTP' } },
      firewall: {},
    },
  })
  expect(() => validateLevel(raw)).toThrow(/hosts\.web\.port/)
})

it('throws when a firewall rule key is not a valid port', () => {
  const raw = validRawLevel({
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: { 'abc': 'allow' },
    },
  })
  expect(() => validateLevel(raw)).toThrow(/firewall/)
})

it('throws when a scopedFirewallRule port is invalid', () => {
  const raw = validRawLevel({
    initialState: {
      hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } },
      firewall: {},
      scopedFirewall: [{ port: -1, action: 'allow' }],
    },
  })
  expect(() => validateLevel(raw)).toThrow(/scopedFirewall/)
})

it('throws when a firewallRule objective check port is invalid', () => {
  const raw = validRawLevel({
    objectives: [{ description: 'x', check: { type: 'firewallRule', port: 999999, action: 'allow' } }],
  })
  expect(() => validateLevel(raw)).toThrow(/check\.port/)
})
```

Run `npm run test -- --run` — all six should FAIL (current validation accepts all of these).

- [ ] **Step 2: Implement**

Near the top of `levelValidation.ts`, alongside `isFirewallAction`:

```ts
const MIN_PORT = 1
const MAX_PORT = 65535

function isValidPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_PORT && value <= MAX_PORT
}

function isValidPortKey(key: string): boolean {
  return /^\d+$/.test(key) && isValidPort(Number(key))
}
```

Replace every `typeof value.port !== 'number'` / `typeof entry.port !== 'number'` / `typeof value.port !== 'number'` port check (in `validateHostState`, `validateScopedFirewall`, and the `firewallRule`/`scopedFirewallRule` branches of `validateObjectiveCheck`) with `!isValidPort(...)`, keeping each call site's existing field-path string in the `fail(...)` message unchanged.

In `validateFirewall`, add a key check alongside the existing action check:

```ts
for (const [port, action] of Object.entries(value)) {
  if (!isValidPortKey(port)) {
    fail(levelId, `${field}.${port}`, `key must be a valid port number (1-65535), got "${port}"`)
  }
  if (!isFirewallAction(action)) {
    fail(levelId, `${field}.${port}`, `must be "allow" or "deny", got "${String(action)}"`)
  }
  result[port] = action
}
```

- [ ] **Step 3: Verify**

```bash
npm run test -- --run
npm run check
```

Confirm all 6 new tests pass, and — critically — every one of the 18 shipped levels still registers without throwing (run `index.test.ts`'s "registers exactly 18 levels" test explicitly). Spot-check: every shipped level's ports are already integers in `[21, 8443]`, well inside `[1, 65535]`, so this should be a pure addition with zero shipped-level impact.

- [ ] **Step 4: Commit**

`fix: validate port numbers and firewall-rule keys are integers in the real 1-65535 range`

---

## Task 5: `net dig` CNAME-chain output — arrow-separated, consistent with its own cycle error and with traceroute

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**What:** Replace the prose-concatenated success message (`"X es un CNAME de Y es un CNAME de Z resuelve a IP"`) with the arrow-separated format already used by this same function's cycle-detection error path and by `net traceroute` (`"X -> Y -> Z resuelve a IP"`). Also make the cycle error show the closing loop explicitly (`"a -> b -> a"` instead of `"a -> b"`).

- [ ] **Step 1: Write the failing tests**

Add to `simulator.test.ts`'s `describe('dig')` block:

```ts
it('dig renders a single CNAME hop with an arrow, not prose', () => {
  const state = {
    ...createNetState(),
    hosts: {
      alias: { name: 'alias', ip: '', port: 80, protocol: 'HTTP', cname: 'web' },
      web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' },
    },
  }
  const result = applyCommand(state, { verb: 'dig', host: 'alias' })
  expect(result.output).toBe('alias -> web resuelve a 10.0.0.5')
})

it('dig renders a multi-hop CNAME chain with arrows, matching traceroute style', () => {
  const state = {
    ...createNetState(),
    hosts: {
      a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
      b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'c' },
      c: { name: 'c', ip: '10.0.0.9', port: 80, protocol: 'HTTP' },
    },
  }
  const result = applyCommand(state, { verb: 'dig', host: 'a' })
  expect(result.output).toBe('a -> b -> c resuelve a 10.0.0.9')
})

it('dig on a plain A record keeps the unprefixed "resuelve a" format', () => {
  const state = { ...createNetState(), hosts: { web: { name: 'web', ip: '10.0.0.5', port: 80, protocol: 'HTTP' } } }
  const result = applyCommand(state, { verb: 'dig', host: 'web' })
  expect(result.output).toBe('web resuelve a 10.0.0.5')
})

it('dig cycle error shows the full closing loop', () => {
  const state = {
    ...createNetState(),
    hosts: {
      a: { name: 'a', ip: '', port: 80, protocol: 'HTTP', cname: 'b' },
      b: { name: 'b', ip: '', port: 80, protocol: 'HTTP', cname: 'a' },
    },
  }
  const result = applyCommand(state, { verb: 'dig', host: 'a' })
  expect(result.output).toContain('a -> b -> a')
})
```

Run `npm run test -- --run` — the first two and the cycle-loop case should FAIL against current output; the plain-A-record case should PASS already (characterizes unchanged behavior).

- [ ] **Step 2: Implement**

In `handleDig` (`simulator.ts`), change the cycle-detection branch:

```ts
if (visited.has(current)) {
  return { state, output: `Error: ciclo de CNAME detectado en la cadena ${[...chain, current].join(' -> ')}`, error: true }
}
```

And the success branch:

```ts
if (host.cname === undefined) {
  const prefix = chain.length > 0 ? `${chain.join(' -> ')} -> ` : ''
  return { state, output: `${prefix}${host.name} resuelve a ${host.ip}` }
}
```

- [ ] **Step 3: Verify**

```bash
npm run test -- --run
npm run check
```

Confirm all new tests pass, prior dig tests (`toContain` based, not exact-match) still pass, and `index.test.ts` still passes for `advanced-05`, `advanced-06`, `advanced-10` (the three levels exercising `net dig` with CNAME chains).

- [ ] **Step 4: Commit**

`fix: net dig CNAME chain output uses the same arrow format as its own cycle error and traceroute`

---

## Task 6: `net fw list` always states the default-deny policy

**Files:**
- Modify: `src/lib/engine/simulator.ts`
- Test: `src/lib/engine/simulator.test.ts`

**What:** Today, the default-deny reminder only appears when there are zero explicit rules. Once any rule exists, the output drops the reminder even though the default still silently governs every unlisted port. Append a one-line footer unconditionally.

- [ ] **Step 1: Write the failing test**

Add to `simulator.test.ts`'s `describe('fw list')` block:

```ts
it('states the default-deny policy even when explicit rules exist', () => {
  const state = stateWith({}, { '80': 'allow' })
  const result = applyCommand(state, parseCommand('net fw list')!)
  expect(result.output).toContain('80')
  expect(result.output).toContain('allow')
  expect(result.output).toMatch(/default.*deny/i)
})
```

Run `npm run test -- --run` — should FAIL (today's non-empty branch has no "default"/"deny" text at all).

- [ ] **Step 2: Implement**

In `handleFwList` (`simulator.ts`):

```ts
function handleFwList(state: NetState): CommandResult {
  const entries = Object.entries(state.firewall)
  if (entries.length === 0) {
    return { state, output: 'No hay reglas explícitas. Default: deny.' }
  }

  const lines = entries.map(([port, action]) => `${port.padEnd(6)}${action}`)
  lines.push('', 'Default (resto de los puertos): deny.')
  return { state, output: lines.join('\n') }
}
```

- [ ] **Step 3: Verify**

```bash
npm run test -- --run
npm run check
```

Confirm the new test passes, the pre-existing "lists every explicit rule with its action" test (which uses `toContain`, unaffected by an appended line) still passes, and `index.test.ts` is green.

- [ ] **Step 4: Commit**

`fix: net fw list always states the default-deny policy, not only when the rule set is empty`

---

## Final Task: Whole-suite self-review

- [ ] Run `npm run test -- --run` and `npm run check` one more time from a clean state.
- [ ] Explicitly re-run/re-read `src/levels/index.test.ts`'s output to confirm: "registers exactly 18 levels" passes, and all 18 "solving X satisfies all its objectives" cases pass.
- [ ] `git log --oneline` to confirm 6 commits (one per task), each with a clear conventional-commit message.
- [ ] `git status` clean.
- [ ] Push to `origin/master`.
