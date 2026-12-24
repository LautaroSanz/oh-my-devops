# oh-my-kube Web Build Verification — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Confirm `oh-my-kube` runs correctly as a plain browser SPA (no Tauri runtime) with no code changes, and record the result in `oh-my-devops`'s roadmap so Fase 1 reflects reality: code is web-ready, public deploy is deferred to Fase N.

**Architecture:** No new code. `pnpm build` already produces a fully static SPA via `adapter-static` + `fallback: "index.html"`. The only Tauri-coupled code (`saveToFile`/`loadFromFile` in `src/lib/stores/player.ts`) already falls back to `localStorage` when the Tauri IPC bridge isn't present. This plan is a manual verification pass plus a documentation update — no test framework is introduced.

**Tech Stack:** pnpm, Vite preview server, a real desktop browser (Chrome or Firefox), browser DevTools (Console + Application/Storage tabs).

## Global Constraints

- No public or private hosting deploy in this phase (per approved spec).
- No automated tests (Playwright) — manual verification only, per user decision.
- No code changes unless verification uncovers a real bug; if so, stop and report before fixing (out of this plan's scope to fix silently).
- Do not touch `gameUrl`/`gameStatus` for the `kubernetes` node in `oh-my-devops`'s `src/lib/content/roadmap.ts` — there is no real URL yet.

**Reference spec:** `/home/lautaro/Documentos/GitHub/oh-my-kube/docs/superpowers/specs/2026-07-14-oh-my-kube-web-build-verification-design.md`

---

## Task 1: Build and serve the static SPA outside Tauri

**Files:** none created or modified (verification only)

- [ ] **Step 1: Build the production SPA**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-kube
pnpm build
```

Expected: build succeeds with no errors, and `build/index.html` exists.

```bash
test -f /home/lautaro/Documentos/GitHub/oh-my-kube/build/index.html && echo "OK: build/index.html exists"
```

Expected output: `OK: build/index.html exists`

- [ ] **Step 2: Serve the build with Vite's preview server**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-kube
pnpm preview
```

Expected output includes a local URL, e.g. `Local: http://localhost:4173/`. Leave this running — it's the plain static server for Task 2 (not `tauri dev`, not the Tauri window).

- [ ] **Step 3: Open the URL in a real desktop browser**

Open the printed URL (e.g. `http://localhost:4173/`) in Chrome or Firefox — a normal browser tab, not the Tauri app window. Open DevTools (F12) and switch to the **Console** tab before continuing to Task 2, so any error is caught from the first load.

Expected: the landing/level-select screen renders. No red errors in the console on initial load (Tauri's `plugin-fs` import failing internally and being caught is expected and silent — it does not log to console).

---

## Task 2: Manual golden-path verification (play → save → reload → persist)

**Files:** none created or modified (verification only)

- [ ] **Step 1: Open DevTools Application/Storage tab**

In the same DevTools panel, switch to the **Application** tab (Chrome) or **Storage** tab (Firefox). Navigate to Local Storage → the preview origin (e.g. `http://localhost:4173`). Confirm the key `oh-my-kube-save` is either absent or holds the default empty save — this is the "before" baseline.

- [ ] **Step 2: Play and complete the first level**

In the browser tab, start level `basics-01` ("Hello Namespace" — objective: create a namespace called `dev`). In the in-game terminal, run:

```
kubectl create namespace dev
```

Expected: the objective completes and the game shows level `basics-01` as completed (checkmark/stars in the level-select UI).

- [ ] **Step 3: Confirm the save landed in `localStorage`**

Back in DevTools → Application/Storage → Local Storage, inspect the `oh-my-kube-save` key.

Expected: its JSON value now contains `"levels":{"basics-01":{"completed":true, ...}}` (exact stars/hintsUsed values don't matter — `completed: true` under `basics-01` is the pass condition).

- [ ] **Step 4: Reload and confirm persistence**

Reload the page (F5 / Cmd+R). Navigate back to the level select screen.

Expected: `basics-01` still shows as completed — confirming the `localStorage` fallback round-trips a real save across a full page reload, with no Tauri runtime involved at any point.

- [ ] **Step 5: Confirm no unhandled console errors**

Check the DevTools Console tab across the whole flow (initial load, playing the level, completing it, reloading).

Expected: no red/unhandled errors. If any appear, stop here — do not attempt a fix as part of this plan. Instead, write down: the exact error message, which step triggered it, and the browser/version used. This becomes a finding to report back before deciding next steps.

---

## Task 3: Record the result in oh-my-devops's Roadmap

**Files:**
- Modify: `/home/lautaro/Documentos/GitHub/oh-my-devops/docs/Roadmap.md`

- [ ] **Step 1: Update the Fase 1 entry**

Replace this block (currently around line 41-43):

```markdown
### Fase 1 — Deploy web de oh-my-kube 🔲 pendiente
- Hoy `oh-my-kube` corre como app Tauri de escritorio; necesita build web para que el hub pueda linkear a un demo jugable sin instalación
- Candidato fuerte a ser el próximo sub-proyecto a brainstormear
```

with:

```markdown
### Fase 1 — Deploy web de oh-my-kube 🟡 código verificado, deploy pospuesto
- Verificado 2026-07-14: el build de producción (`adapter-static` + fallback SPA) ya corre como app web standalone en un navegador real, sin runtime de Tauri. El único código Tauri-específico (`saveToFile`/`loadFromFile` en `player.ts`) ya cae a `localStorage` automáticamente fuera de Tauri — guardar/cargar progreso funciona sin cambios de código
- Spec: [[2026-07-14-oh-my-kube-web-build-verification-design]] (repo `oh-my-kube`)
- Deploy público pospuesto a Fase N — el ecosistema sigue privado; cuando se decida abrir el proyecto, falta solo elegir hosting y actualizar `gameUrl`/`gameStatus` de `kubernetes` en `roadmap.ts` del hub
```

If Task 2 surfaced a real bug instead of a clean pass, do not use this text — stop and report the finding instead of editing the roadmap as if verification succeeded.

- [ ] **Step 2: Verify the diff**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git diff docs/Roadmap.md
```

Expected: a clean diff replacing only the Fase 1 block as shown above — no other lines touched.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git add docs/Roadmap.md
git commit -m "docs: mark Fase 1 as web-ready, deploy deferred to Fase N"
```

---

## Out of scope (confirmed in spec, not implemented here)

- No public or private hosting deploy of any kind.
- No Playwright/automated smoke test.
- No changes to `roadmap.ts`'s `gameUrl`/`gameStatus` for `kubernetes`.
- No fix for any bug found during verification — a real bug found in Task 2 is a stop-and-report condition, not something this plan resolves.
