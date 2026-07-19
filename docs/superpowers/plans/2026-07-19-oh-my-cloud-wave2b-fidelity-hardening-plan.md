# oh-my-cloud Wave 2b (Fidelity Hardening) Implementation Plan

**Goal:** Fix the two real bugs and the one output-fidelity gap the Wave 2b audit found — no new verbs,
resource kinds, or levels.

**Reference spec:** `docs/superpowers/specs/2026-07-19-oh-my-cloud-wave2b-fidelity-hardening-design.md`
— read it first, especially "Risk check: zero level JSON impact."

**Tech stack:** Same as Wave 2a (SvelteKit 2, Svelte 5, TypeScript strict, Vitest + jsdom, pnpm). No new
dependencies.

## Global Constraints

- **Zero level JSON changes.** No file under `src/levels/*.json` is touched by this plan.
- **No new `CloudVerb`, no new `ObjectiveCheck` variant, no new resource field.** Every fix in this plan
  is a behavior/formatting change inside an existing handler — the type surface in `cloud.ts` and
  `objectives.ts` is unchanged.
- After every task: `pnpm test && pnpm check` must be 0 failures / 0 type errors, AND
  `src/levels/index.test.ts` must still show all 17 levels registering and every scripted solution
  passing unchanged (this file already does exactly that — just confirm its run stays green).
- Commit messages: `fix:`/`test:` conventional style matching this repo's log. One commit per task,
  created fresh (no `--amend`).

---

## Task 1: Fix `iam grant`'s duplicate-check scoping + add role validation to `iam grant`/`iam deny`

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleIamGrant`'s `alreadyGranted` check; add a `VALID_ROLES`
  set near `VALID_STORAGE_CLASSES`/`VALID_SIZES`; add the same "must be one of" guard to both
  `handleIamGrant` and `handleIamDeny`)
- Modify: `src/lib/engine/simulator.test.ts` (new cases in the existing `'iam grant'`/`'iam deny'`
  blocks)

**Behavior change:**
1. `alreadyGranted` (`simulator.ts:87`) currently matches any existing entry for
   `principal`+`role` regardless of `effect`. Change it to only match entries that are (implicitly or
   explicitly) `allow`, mirroring `alreadyDenied`'s existing `g.effect === 'deny'` scoping. After this
   fix, `cloud iam grant X Y` following an earlier `cloud iam deny X Y` succeeds (adds a fresh allow
   entry) instead of incorrectly erroring "already has role."
2. Add `const VALID_ROLES: ReadonlySet<string> = new Set(Object.keys(ROLE_PERMISSIONS))` (import
   `ROLE_PERMISSIONS` from `./iamPolicy`, already imported for `evaluateIamAccess`). In both
   `handleIamGrant` and `handleIamDeny`, after the existing missing-args check, reject an unknown role
   with `Error: role must be one of ${[...VALID_ROLES].join(', ')}.` — same message shape as
   `handleInstanceResize`'s `VALID_SIZES` error and `handleStorageSetClass`'s `VALID_STORAGE_CLASSES`
   error.

- [ ] **Step 1 — baseline:** `cd /home/lautaro/Documentos/GitHub/oh-my-cloud && pnpm test && pnpm check`
      — confirm current green state (279 tests, 0 type errors).
- [ ] **Step 2 — RED:** Add to `simulator.test.ts`'s `'iam grant'` block: a case that grants a role after
      denying that exact same principal+role and expects success (no error, both entries present); a
      case that rejects an unknown role with the new error message. Add to the `'iam deny'` block: a
      case that rejects an unknown role the same way. Run `pnpm test` — confirm these new cases fail
      (grant-after-deny still errors; unknown role still silently succeeds).
- [ ] **Step 3 — GREEN:** Implement the `alreadyGranted` scoping fix and the `VALID_ROLES` guard in both
      handlers. Run `pnpm test && pnpm check` until green. Run `pnpm vitest run src/levels/index.test.ts`
      to confirm all 17 levels still register and solve (no shipped level exercises either changed path,
      per the spec's risk check, but confirm empirically, not just by inspection).
- [ ] **Step 4 — commit:**
      `git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts && git commit -m "fix: allow re-granting a denied role and validate role names in iam grant/deny"`

---

## Task 2: `instance list` — header row + upper-cased STATUS column

**Files:**
- Modify: `src/lib/engine/simulator.ts` (`handleInstanceList`)
- Modify: `src/lib/engine/simulator.test.ts` (`'instance list'` block)

**Behavior change:** Prepend a header line to the non-empty output, using the same column widths already
used for data rows (`NAME`.padEnd(20) + `ZONE`.padEnd(14) + `SIZE`.padEnd(8) + `STATUS`), and render each
row's `STATUS` value upper-cased (`i.status.toUpperCase()`) — matching real `gcloud compute instances
list`'s always-uppercase `STATUS` column. `InstanceState.status` itself (`'running'`/`'stopped'`,
read by `ObjectiveCheck`'s `instanceStatus` variant) is untouched — this is a rendering-only change in
`handleInstanceList`'s output string. The empty-state message (`'No instances created.'`) is unchanged.

- [ ] **Step 1 — baseline:** confirm Task 1's green state carries over (`pnpm test && pnpm check`).
- [ ] **Step 2 — RED:** In `simulator.test.ts`'s `'instance list'` block, add a case asserting the output
      starts with (or contains, as a first line) a header containing `NAME`, `ZONE`, `SIZE`, `STATUS`,
      and a case asserting a `running` instance's row shows `RUNNING` (upper-case) while
      `result.state.instances['web'].status` remains `'running'` (lower-case, unchanged). Run `pnpm test`
      — confirm these fail against the current no-header, lower-case-status output.
- [ ] **Step 3 — GREEN:** Implement the header line and `toUpperCase()` rendering in `handleInstanceList`.
      Run `pnpm test && pnpm check` until green. Re-run `pnpm vitest run src/levels/index.test.ts` — no
      level checks output text, but confirm empirically per the spec's risk check.
- [ ] **Step 4 — commit:**
      `git add src/lib/engine/simulator.ts src/lib/engine/simulator.test.ts && git commit -m "fix: add header row and real gcloud-style STATUS casing to instance list output"`

---

## Task 3: Final verification and push

- [ ] Run the full suite once more: `pnpm test` (expect all prior tests + new Task 1/2 cases green, no
      regressions) and `pnpm check` (0 errors, 0 warnings).
- [ ] Run `pnpm vitest run src/levels/index.test.ts` one final time in isolation and confirm: 17 levels
      registered, 4 basics / 4 challenges / 9 expert, every scripted solution still satisfies all its
      objectives, unlock-rule tests still pass.
- [ ] `git log --oneline -5` to confirm the two fix commits landed as expected, then `git push` to
      `origin/master` (already authorized — no confirmation needed).
