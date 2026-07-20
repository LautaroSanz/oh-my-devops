# SEO + visual/a11y polish across the 10 deployed games — Implementation Plan

**Goal:** Bring every deployed game's `<head>` up to a real SEO/social-share baseline (title, description, OG/Twitter cards, robots.txt, correct favicon) and pass a light accessibility audit, without touching layout or the existing Catppuccin theme. Then redeploy each to its existing Vercel URL.

**Architecture:** Static-asset + `app.html` changes only, repeated identically across 10 independent SvelteKit + `adapter-static` repos. No new dependencies. One shared `og.png` (already generated, see below) copied into each repo's `static/`.

**Tech stack:** SvelteKit, TypeScript, Vitest, Vercel CLI (already authenticated as `lautarosanz`, non-GitHub deploy).

## Global constraints

- Theme (Catppuccin Mocha) and layout are unchanged — this is polish, not redesign.
- No `sitemap.xml` — each game is a single-route SPA.
- Every repo redeploys to its **existing** `*.vercel.app` alias (no new project names).
- Direct commits to `master` in each game repo (established convention for solo game repos) — no worktrees/feature branches.
- Shared OG image already rendered at `/tmp/claude-1000/-home-lautaro-Documentos-GitHub-oh-my-devops/5201d8c8-f83d-4757-bceb-74a9f1f00833/scratchpad/og-card.png` (1200×630, ecosystem branding, Catppuccin colors) — copy this exact file into each repo as `static/og.png`. Do not regenerate per repo.
- Titles/descriptions per repo are fixed in the table in the design spec (`docs/Specs/2026-07-20-seo-visual-polish-10-games-design.md`) — use them verbatim, do not improvise different copy.

## Task 0: Pilot — `oh-my-kube`

**Files:** `src/app.html`, `static/og.png` (new), `static/robots.txt` (new), `static/favicon.*`, any component with icon-only buttons or low-contrast text found during the a11y pass.

- [ ] Read current `src/app.html`, `static/` contents, and skim the level-select/game screens for icon-only buttons, focus styles, and animation usage.
- [ ] Replace `<head>` in `src/app.html` with the template from the design spec, filled in with:
  - title: `oh-my-kube — Simulador de Kubernetes jugable`
  - description: `40 niveles con verbos kubectl reales, desde lo básico hasta Jobs, HPA, RBAC y NetworkPolicy.`
  - theme-color: `#89b4fa` (kube's existing blue accent, confirm against its actual CSS var)
- [ ] Fix the favicon: replace the Tauri default (`static/favicon.png`) with a real icon (reuse `static/favicon.svg` pattern from `oh-my-devops` if simplest, or a minimal generated one) — remove `static/svelte.svg`, `static/tauri.svg`, `static/vite.svg` from `static/` **only if** grepping the codebase confirms they're unreferenced.
- [ ] Copy the shared `og-card.png` to `static/og.png`.
- [ ] Add `static/robots.txt`:
  ```
  User-agent: *
  Allow: /
  ```
- [ ] a11y pass: check contrast of `--text-muted` on `--bg`/`--bg-surface`, add `:focus-visible` outline if missing on buttons/level cards, add `aria-label` to any icon-only button, confirm touch targets, wrap any CSS animation/transition in `@media (prefers-reduced-motion: reduce)` if none exists yet.
- [ ] Run `pnpm check && pnpm test` — expect 0 errors, all green (this is a static/HTML change, should not touch typecheck or test outcomes; investigate before dismissing any new failure).
- [ ] `pnpm build` then grep `build/index.html` for the new title/OG tags to confirm they made it into the static output.
- [ ] `vercel --prod` from the repo root — confirm the CLI reuses the existing `oh-my-kube` project/alias (it should, since `.vercel/` is already linked here) and prints the same `oh-my-kube.vercel.app` alias.
- [ ] `curl -s https://oh-my-kube.vercel.app | grep -i "og:title"` — confirm the live page now serves the new meta tags.
- [ ] `git add -A && git commit -m "feat: SEO meta tags, OG image, robots.txt, and a11y polish"` then `git push`.
- [ ] Note anything that deviated from the design spec's assumptions (different `app.html` structure, an already-good favicon, an a11y issue not on the checklist) — this becomes the adjusted pattern for Task 1.

## Task 1: Fan-out to the remaining 9 repos

Repos: `oh-my-docker`, `oh-my-monitoring`, `oh-my-networking`, `oh-my-cloud`, `oh-my-git`, `oh-my-helm`, `oh-my-iac`, `oh-my-linux`, `oh-my-pipeline`.

Dispatch one agent per repo, in parallel, each executing the same steps as Task 0 (adjusted for the pilot's findings), using that repo's title/description/theme-color from the design spec's table and its own repo name for the Vercel alias check. Each agent works and pushes independently — no cross-repo barrier, no pause for confirmation before pushing (established pattern for these solo game repos).

- [ ] For each repo: apply `app.html` head template, copy shared `og.png`, add `robots.txt`, fix favicon only if it's a template leftover (verify per-repo — don't assume every repo has Tauri's default like `oh-my-kube` did), run the a11y checklist, `pnpm check && pnpm test`, `pnpm build`, grep build output, `vercel --prod`, `curl` the live URL to confirm, commit, push.
- [ ] Collect a one-line result per repo (pushed + redeployed + verified, or blocked on X).

## Task 2: Final verification

- [ ] `curl -s -o /dev/null -w "%{http_code}\n"` against all 10 `*.vercel.app` URLs — expect 200 on all.
- [ ] `curl -s <url> | grep -i "og:image\|<title>"` on all 10 — expect the shared `/og.png` reference and the correct per-game title on each.
- [ ] Report a short summary table (repo → title set → redeployed → verified) back to the user.
