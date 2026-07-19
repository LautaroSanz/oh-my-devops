# oh-my-networking: Wave 2a — Domain Depth (Scoped Firewall, Subnets/Routing, DNS Depth, Traceroute)

## Context

`oh-my-networking` just finished Wave 1 (progression/engagement: achievements, save/load, star scoring, incremental hints, category lock-gating) with 8 levels total (4 "basics" + 4 "challenges"), teaching: DNS resolution via `net dig <host>` (exact-name lookup against pre-seeded hosts), reachability via `net ping <host>` (checks a single flat, global, port-only firewall dict, default-deny), and firewall management via `net fw allow/deny/list`.

This is the smallest engine among the sibling `oh-my-*` games (383 lines across `network.ts`/`parser.ts`/`simulator.ts`), and no `category` field exists on `Level` — the "basics"/"challenges" tier split is done purely by `id` prefix (`progression.ts`'s `isChallengeLevel`/`areAllBasicsComplete`, string-prefix based), not a discriminated field like the sibling projects. This Wave 2a follows that same prefix convention for its new `advanced-` tier rather than introducing a `category` field for the first time.

## Scope

### 1. Data model — additive only

Every existing field keeps its exact shape; every new field is optional so the 8 shipped levels' `initialState` fixtures need zero edits.

```ts
export interface HostState {
  name: string
  ip: string
  port: number
  protocol: string
  subnet?: string   // new — absent = no subnet restriction (today's behavior, unchanged)
  cname?: string    // new — absent = a direct A record (today's behavior, unchanged)
}

export interface SubnetState {
  name: string
}

export interface Route {
  from: string   // subnet name
  to: string     // subnet name — directional: a route A->B does NOT imply B->A
}

export interface ScopedFirewallRule {
  port: number
  fromSubnet?: string   // absent = applies regardless of source subnet
  protocol?: string     // absent = applies regardless of protocol; matched against host.protocol case-insensitively
  action: FirewallAction
}

export interface NetState {
  hosts: Record<string, HostState>
  firewall: Record<string, FirewallAction>        // unchanged — today's flat port->action rules
  subnets: Record<string, SubnetState>             // new, defaults to {} when absent
  routes: Route[]                                  // new, defaults to [] when absent
  scopedFirewall: ScopedFirewallRule[]              // new, defaults to [] when absent
}
```

A fixed constant `OPERATOR_SUBNET = 'operator'` represents the player's own vantage point for routing/traceroute — every level that wants to teach subnet gating defines a route `{ from: 'operator', to: <targetSubnet> }` (or deliberately omits it, to teach "no route").

### 2. Firewall with scope (CIDR-flavored source + protocol matching)

`net ping <host>` gains a 2-stage check, evaluated in this order:

1. **Routing:** if the target host has a `subnet`, is there a route from `OPERATOR_SUBNET` to that subnet? If not: `"Error: sin ruta a <host> (no route)"`. If the host has no `subnet` at all (the 8 shipped levels' hosts never do), this check is skipped entirely — identical to today.
2. **Firewall:** find the most specific matching `ScopedFirewallRule` for the host's port (matched by `fromSubnet`/`protocol` against `OPERATOR_SUBNET`/`host.protocol`). Specificity order, highest first: (a) both `fromSubnet` and `protocol` set, (b) only `fromSubnet` set, (c) only `protocol` set, (d) neither set (wildcard). Within the same specificity tier, at most one rule can match a given port in well-formed level data (fromSubnet/protocol are exact-match against a single fixed operator/host pair), so no further tie-break is needed. If none of `scopedFirewall` matches at all, fall through to today's flat `firewall[port]` lookup exactly as it works now (default-deny). This means a level that never populates `scopedFirewall` behaves byte-for-byte like today.

No real CIDR bitmask math — `fromSubnet` matches a named subnet exactly (YAGNI: this engine's "subnets" are named zones, not real IP ranges with masks).

### 3. Subnets & routing

Hosts optionally belong to a `subnet`. `routes: Route[]` is a flat, directional edge list — `net route add <fromSubnet> <toSubnet>` (new verb) appends one edge. Directionality is deliberate and level-teachable: a route `operator -> dmz` does not grant `dmz -> operator`, so a level can teach "asymmetric routing" (you can reach the DMZ, but a compromised DMZ host still can't route back to you).

### 4. DNS depth: CNAME chains + explicit NXDOMAIN

`net dig <host>` changes:
- If `host` doesn't exist in `state.hosts` at all: `"NXDOMAIN: no existe el host '<host>'"` (today's generic "no se pudo resolver" message becomes this explicit label).
- If `host` exists and has no `cname`: resolves directly to its `ip`, exactly as today.
- If `host` has a `cname`, `dig` follows the chain (printing each hop: `<name> es un CNAME de <target>`) until it reaches a host with no `cname`, then prints that host's final `ip`.
- Cycle guard: a `cname` chain that loops (A→B→A) is detected and reported as a deterministic error, never an infinite loop.

`dig` deliberately does **not** check routes or firewall (neither does it today) — DNS resolution is scoped as a separate concern from reachability, matching the existing engine's behavior and avoiding an unrequested coupling between two independently-toggled Wave 2a themes.

### 5. `net traceroute <host>`

New verb. Computes the shortest path (BFS, unweighted) from `OPERATOR_SUBNET` to the target host's `subnet` over `routes`. If a path exists: prints each hop subnet in order. If the host has no `subnet` (unrestricted, matching the 8 shipped levels): treated as directly reachable, single-hop output — traceroute never breaks backward compatibility for hostless-subnet levels. If no path exists: `"Error: sin ruta a <host> (no route)"`, matching `ping`'s no-route wording, and — like a blocked `ping` — this failure does not get pushed into `ranCommands` (same "only successes count" convention this codebase already uses for scoring/objective tracking).

### 6. New `ObjectiveCheck` variants

```ts
export type ObjectiveCheck =
  | { type: 'firewallRule'; port: number; action: FirewallAction }                                    // unchanged
  | { type: 'firewallExact'; rules: Record<string, FirewallAction> }                                    // unchanged
  | { type: 'commandRan'; verb: NetVerb; host?: string; port?: number; from?: string; to?: string }     // from/to are new, only meaningful for verb: 'routeAdd'
  | { type: 'scopedFirewallRule'; port: number; fromSubnet?: string; protocol?: string; action: FirewallAction }  // new
  | { type: 'hostReachable'; host: string; reachable: boolean }                                          // new
```

`hostReachable` recomputes the exact same route+firewall logic `ping` uses, directly against `state`, without requiring the player to have run any command. This exists specifically to make a *negative* objective checkable — "confirm `db` is still unreachable" can't be expressed via `commandRan`, since `ranCommands` only ever records commands that returned `error: false` (a blocked ping never gets recorded, so there's no positive trace of "the player tried and got denied" to check against).

### 7. Risk check — the load-bearing constraint for this whole effort

`src/lib/game/levelValidation.ts` reconstructs `NetState`/`ObjectiveCheck` field-by-field (`validateInitialState` returns a literal `{ hosts, firewall }`; `validateObjectiveCheck` returns a literal object per check-type branch) — it does **not** spread through or return the original parsed object. This is the exact same failure class already hit twice this session in sibling projects (`oh-my-docker`'s Task 1 crash, `oh-my-monitoring`'s silent-field-stripping risk). Concretely:

- `validateInitialState` must be extended to read and re-emit `subnets`/`routes`/`scopedFirewall` (defaulting each to `{}`/`[]`/`[]` when absent) and `validateHostState` must read and re-emit `subnet`/`cname` (both optional, omitted when absent).
- `VALID_NET_VERBS` must gain `'routeAdd'` and `'traceroute'` in the *same* task that adds them to `NetVerb`, or any level using `commandRan` with either verb hard-fails at registration.
- `VALID_CHECK_TYPES` must gain `'scopedFirewallRule'` and `'hostReachable'` in the same task those `ObjectiveCheck` variants are added, with matching validator branches, or any level using them hard-fails at registration (a loud, safe failure — better than the alternative, but still to be avoided by getting this right in one pass).

Every new field is optional-with-default specifically so none of the 8 shipped levels' JSON files need edits — this must be verified empirically (existing levels still register and pass their tests unchanged) after every task that touches `levelValidation.ts`, not just assumed from the type signatures.

## Level content (implementation-plan detail, sequenced here for scope-sizing only)

8-10 new `advanced-` prefixed levels (following the existing `id`-prefix convention, no new `category` field), one concept-cluster each: basic scoped-firewall rule; a subnet with no route (ping/traceroute both fail until `route add`); asymmetric routing (A→B route exists, B→A doesn't); firewall + subnet combined (route exists but the specific scoped rule is still wrong); a simple 1-hop CNAME; a multi-hop CNAME chain plus a sibling NXDOMAIN case; multi-hop traceroute (3+ subnets); traceroute with no route (confirming a clean error, not a hang); a `hostReachable: false` negative-objective level; and a capstone combining subnets, routing, scoped firewall, CNAME, and traceroute in one scenario.

## Explicitly out of scope

- **Real NAT / port forwarding** — no bind/translation model exists or is planned.
- **Real CIDR bitmask math** — `fromSubnet` is a named-zone match, not an IP/mask calculation; there is no real subnetting arithmetic in this engine.
- **Ephemeral ports / real socket/connection modeling** — `port` stays a single fixed number per host, as today.
- **Rate limiting or any state that evolves over time** — this engine has no tick/timer mechanism (unlike `oh-my-monitoring`, which added one for its own domain) and this spec does not introduce one; every check here is a pure function of the current, synchronously-mutated state.
- **Rewriting the existing scoring/achievements engine** — Wave 1's `scoring.ts`/progression logic is untouched; only new levels and new verbs are added under it.

## Backward compatibility

No shipped level's `initialState`/`ObjectiveCheck` references any new field/verb/check-type (none exist yet), so every addition here is additive and safe to the 8 shipped levels. `ping`'s new routing stage is a no-op for any host without a `subnet` (all 8 shipped levels' hosts), and its firewall stage falls through to the existing flat lookup whenever `scopedFirewall` has no matching rule (true for all 8 shipped levels, which never populate it) — verify this empirically per task, not just by this argument, exactly as the risk-check section above requires.
