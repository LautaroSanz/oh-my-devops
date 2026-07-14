---
tags: [plan, hub, oh-my-devops, sveltekit]
fecha: 2026-07-10
estado: listo-para-ejecutar
proyecto: "[[oh-my-devops]]"
---

# oh-my-devops Hub — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `oh-my-devops` static SvelteKit site — landing page with an accessible, interactive DevOps roadmap timeline (10 nodes), and a prerendered detail page per node showing docs/game availability.

**Architecture:** SvelteKit 2 + Svelte 5 (runes) + TypeScript, `@sveltejs/adapter-static` in full-prerender mode (not SPA fallback — real static HTML per route, needed for SEO). A single data file (`roadmap.ts`) is the source of truth for all 10 nodes; the dynamic route `/roadmap/[tema]` uses `entries()` to prerender one page per node at build time. The roadmap visual renders real HTML `<a>` links (accessible, keyboard/screen-reader safe) positioned over a purely decorative `aria-hidden` SVG background (hand-drawn wobbly boxes + dashed connectors), matching the visual technique already proven in `oh-my-kube`'s `ClusterViewSketch.svelte`.

**Tech Stack:** SvelteKit 2.68, Svelte 5.56 (runes), TypeScript 5.6, Vite 6.4, Vitest 4.1, `@sveltejs/adapter-static` 3.0.10, pnpm. No backend, no auth, no markdown pipeline (docs content is plain text for this phase — see Fase 2 in [[Roadmap]] for rich docs content later).

**Reference spec:** [[2026-07-10-oh-my-devops-hub-design]]

---

## Task 1: Project scaffolding

**Files:**
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/package.json`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/svelte.config.js`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/vite.config.js`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/vitest.config.js`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/tsconfig.json`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/.gitignore`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/src/app.html`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/src/app.css`
- Create: `/home/lautaro/Documentos/GitHub/oh-my-devops/static/favicon.svg`

- [ ] **Step 1: Create the project directory and initialize git**

```bash
mkdir -p /home/lautaro/Documentos/GitHub/oh-my-devops/src/routes
mkdir -p /home/lautaro/Documentos/GitHub/oh-my-devops/src/lib/content
mkdir -p /home/lautaro/Documentos/GitHub/oh-my-devops/src/lib/components
mkdir -p /home/lautaro/Documentos/GitHub/oh-my-devops/static
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git init
```

- [ ] **Step 2: Write `package.json`**

Versions pinned to match the exact resolved versions already proven working in the sibling `oh-my-kube` project (checked directly against its `node_modules`), minus Tauri/testing-library packages this project doesn't need.

```json
{
  "name": "oh-my-devops",
  "version": "0.1.0",
  "description": "Hub del ecosistema oh-my-devops — roadmap interactivo de aprendizaje DevOps",
  "type": "module",
  "private": true,
  "scripts": {
    "dev": "vite dev",
    "build": "vite build",
    "preview": "vite preview",
    "check": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json",
    "check:watch": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json --watch",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "license": "UNLICENSED",
  "devDependencies": {
    "@sveltejs/adapter-static": "^3.0.10",
    "@sveltejs/kit": "^2.68.0",
    "@sveltejs/vite-plugin-svelte": "^5.0.0",
    "svelte": "^5.56.4",
    "svelte-check": "^4.0.0",
    "typescript": "~5.6.3",
    "vite": "^6.4.3",
    "vitest": "^4.1.9"
  }
}
```

- [ ] **Step 3: Write `svelte.config.js`**

Full static prerendering — NOT SPA fallback mode. `fallback: undefined` plus default `strict: true` means the build fails loudly if any route can't be prerendered, which is exactly what we want (catches mistakes instead of silently serving a blank shell).

```js
import adapter from '@sveltejs/adapter-static'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({
      pages: 'build',
      assets: 'build',
      fallback: undefined,
      strict: true,
    }),
  },
}

export default config
```

- [ ] **Step 4: Write `vite.config.js`**

```js
import { defineConfig } from 'vite'
import { sveltekit } from '@sveltejs/kit/vite'

export default defineConfig({
  plugins: [sveltekit()],
})
```

- [ ] **Step 5: Write `vitest.config.js`**

Only testing plain TypeScript data logic in this phase (no component rendering tests yet), so no jsdom/svelte plugin needed — keeps the test setup minimal.

```js
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
})
```

- [ ] **Step 6: Write `tsconfig.json`**

```json
{
  "extends": "./.svelte-kit/tsconfig.json",
  "compilerOptions": {
    "allowJs": true,
    "checkJs": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "sourceMap": true,
    "strict": true,
    "moduleResolution": "bundler"
  }
}
```

- [ ] **Step 7: Write `.gitignore`**

```
node_modules
.svelte-kit
build
.env
.env.*
!.env.example
```

- [ ] **Step 8: Write `src/app.html`**

`lang="es"` since the site is Spanish-first, matching `oh-my-kube`'s convention.

```html
<!doctype html>
<html lang="es">
	<head>
		<meta charset="utf-8" />
		<link rel="icon" href="%sveltekit.assets%/favicon.svg" type="image/svg+xml" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		%sveltekit.head%
	</head>
	<body data-sveltekit-preload-data="hover">
		<div style="display: contents">%sveltekit.body%</div>
	</body>
</html>
```

- [ ] **Step 9: Write `static/favicon.svg`**

Small on-brand mark: a completed node (green) connected to the next node (blue) by a dashed path — literally the roadmap concept.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="8" fill="#1e1e2e"/>
  <circle cx="10" cy="22" r="4" fill="#a6e3a1"/>
  <circle cx="22" cy="10" r="4" fill="#89b4fa"/>
  <path d="M 10 18 L 22 14" stroke="#585b70" stroke-width="2" stroke-dasharray="3 3"/>
</svg>
```

- [ ] **Step 10: Write `src/app.css`**

Same Catppuccin Mocha palette as `oh-my-kube` for brand cohesion. Deliberately does **not** copy `oh-my-kube`'s `body { overflow: hidden }` — that's specific to a fixed-viewport desktop app; this is a real scrolling content site. Adds a global `:focus-visible` style per the accessibility review (visible focus outline required, WCAG 2.4.11). Also defines `--font-hand`, the hand-drawn font stack used for titles/roadmap node text per the approved spec's visual system (same fallback stack as `oh-my-kube`'s `ClusterViewSketch.svelte`) — body/docs text stays on the default system sans-serif for readability, only headings and the roadmap timeline use `--font-hand`.

```css
:root {
  --bg: #1e1e2e;
  --bg-surface: #181825;
  --bg-overlay: #313244;
  --text: #cdd6f4;
  --text-muted: #a6adc8;
  --border: #45475a;
  --green: #a6e3a1;
  --red: #f38ba8;
  --yellow: #f9e2af;
  --blue: #89b4fa;
  --orange: #fab387;
  --purple: #cba6f7;

  --font-hand: 'Comic Neue', 'Segoe Print', 'Patrick Hand', system-ui, sans-serif;

  color-scheme: dark;
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.5;
}

a { color: inherit; }

:focus-visible {
  outline: 3px solid var(--blue);
  outline-offset: 3px;
}
```

- [ ] **Step 11: Install dependencies**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm install
```

Expected: installs without errors, creates `pnpm-lock.yaml`.

- [ ] **Step 12: Verify the dev server boots**

There's no `src/routes/+page.svelte` yet, so this step only confirms Vite/SvelteKit start up without config errors — the browser will show a 404, which is expected until Task 6.

```bash
pnpm dev
```

Expected output: `Local: http://localhost:5173/` (or similar) with no errors in the terminal. Stop the server with Ctrl+C once confirmed.

- [ ] **Step 13: Commit**

```bash
git add -A
git commit -m "chore: scaffold oh-my-devops SvelteKit project"
```

---

## Task 2: Roadmap data model (TDD)

**Files:**
- Create: `src/lib/content/roadmap.ts`
- Test: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/content/roadmap.test.ts
import { describe, it, expect } from 'vitest'
import { ROADMAP_NODES, getNodeById, getSortedNodes } from './roadmap'

describe('roadmap content', () => {
  it('has exactly 10 nodes', () => {
    expect(ROADMAP_NODES.length).toBe(10)
  })

  it('has unique ids for every node', () => {
    const ids = ROADMAP_NODES.map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('returns nodes sorted by order', () => {
    const sorted = getSortedNodes()
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].order).toBeGreaterThan(sorted[i - 1].order)
    }
  })

  it('finds a node by id', () => {
    const node = getNodeById('kubernetes')
    expect(node?.title).toBe('Kubernetes')
  })

  it('returns undefined for an unknown id', () => {
    expect(getNodeById('nonexistent')).toBeUndefined()
  })

  it('kubernetes has no available game yet (no web deploy exists)', () => {
    const node = getNodeById('kubernetes')
    expect(node?.gameStatus).toBe('coming-soon')
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm test
```

Expected: FAIL — `Cannot find module './roadmap'` (the file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

All 10 nodes start `coming-soon` on both tracks. Kubernetes is the one exception on docs/game content existing conceptually (the game exists as a desktop app), but since there's no public URL to send someone to yet, `gameStatus` stays `'coming-soon'` too — flipping it to `'available'` with a real `gameUrl` is a one-line data change once Fase 1 (web deploy of `oh-my-kube`) ships.

```ts
// src/lib/content/roadmap.ts
export type NodeStatus = 'available' | 'coming-soon'

export interface RoadmapNode {
  id: string
  title: string
  order: number
  docsStatus: NodeStatus
  docsContent?: string
  gameStatus: NodeStatus
  gameUrl?: string
}

export const ROADMAP_NODES: RoadmapNode[] = [
  { id: 'linux', title: 'Linux & Terminal', order: 1, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'git', title: 'Git & control de versiones', order: 2, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'networking', title: 'Networking básico', order: 3, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'docker', title: 'Docker', order: 4, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'kubernetes', title: 'Kubernetes', order: 5, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'helm', title: 'Helm / empaquetado', order: 6, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'cicd', title: 'CI/CD', order: 7, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'iac', title: 'Infra as Code', order: 8, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'monitoring', title: 'Monitoring / Observability', order: 9, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'cloud', title: 'Cloud básico', order: 10, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
]

export function getNodeById(id: string): RoadmapNode | undefined {
  return ROADMAP_NODES.find((n) => n.id === id)
}

export function getSortedNodes(): RoadmapNode[] {
  return [...ROADMAP_NODES].sort((a, b) => a.order - b.order)
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
pnpm test
```

Expected: PASS — 6 tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/lib/content/roadmap.ts src/lib/content/roadmap.test.ts
git commit -m "feat: add roadmap data model with 10 DevOps learning nodes"
```

---

## Task 3: Root layout — prerendering + SEO head

**Files:**
- Create: `src/routes/+layout.ts`
- Create: `src/routes/+layout.svelte`

- [ ] **Step 1: Write `src/routes/+layout.ts`**

Sets `prerender = true` at the root so every route inherits it (confirmed against official SvelteKit docs: a root-level `prerender = true` cascades to all child routes unless a route explicitly overrides it).

```ts
export const prerender = true
```

- [ ] **Step 2: Write `src/routes/+layout.svelte`**

Uses `$app/state` (not the legacy `$app/stores`) since this is the current idiomatic way to read page data in Svelte 5 runes mode — confirmed against official docs, introduced in SvelteKit 2.12 (we're on 2.68). Falls back to site-wide defaults when a route doesn't provide its own `title`/`description` via `load()`.

```svelte
<script lang="ts">
  import '../app.css'
  import { page } from '$app/state'
  import type { Snippet } from 'svelte'

  interface Props {
    children: Snippet
  }

  let { children }: Props = $props()

  const title = $derived(
    (page.data as { title?: string }).title ?? 'oh-my-devops — De cero a DevOps, jugando',
  )
  const description = $derived(
    (page.data as { description?: string }).description ??
      'Un ecosistema de simuladores interactivos para aprender el camino completo de DevOps.',
  )
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
</svelte:head>

{@render children()}
```

- [ ] **Step 3: Commit**

```bash
git add src/routes/+layout.ts src/routes/+layout.svelte
git commit -m "feat: add root layout with prerendering and per-page SEO metadata"
```

---

## Task 4: Hero component

**Files:**
- Create: `src/lib/components/Hero.svelte`

- [ ] **Step 1: Write the component**

```svelte
<!-- src/lib/components/Hero.svelte -->
<header class="hero">
  <p class="eyebrow">oh-my-devops</p>
  <h1>De cero a DevOps, jugando</h1>
  <p class="tagline">
    Un ecosistema de simuladores interactivos para aprender el camino completo de DevOps:
    Linux, Git, Docker, Kubernetes, CI/CD y más — sin instalar nada, sin arriesgar nada.
  </p>
  <a href="#roadmap" class="cta">Ver el roadmap ↓</a>
</header>

<style>
  .hero {
    max-width: 720px;
    margin: 0 auto;
    padding: 96px 24px 64px;
    text-align: center;
  }

  .eyebrow {
    color: var(--blue);
    font-family: 'JetBrains Mono', 'Fira Code', monospace;
    font-size: 14px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-bottom: 16px;
  }

  h1 {
    font-family: var(--font-hand);
    font-size: clamp(2rem, 5vw, 3.5rem);
    font-weight: 700;
    line-height: 1.1;
    margin-bottom: 20px;
  }

  .tagline {
    color: var(--text-muted);
    font-size: 18px;
    line-height: 1.6;
    margin-bottom: 32px;
  }

  .cta {
    display: inline-block;
    padding: 12px 28px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-surface);
    color: var(--text);
    text-decoration: none;
    font-size: 15px;
    transition: background 0.15s, border-color 0.15s;
  }

  .cta:hover {
    background: var(--bg-overlay);
    border-color: var(--blue);
  }
</style>
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/components/Hero.svelte
git commit -m "feat: add landing page Hero component"
```

---

## Task 5: RoadmapSketch component (accessible interactive timeline)

**Files:**
- Create: `src/lib/components/RoadmapSketch.svelte`

This is the core visual piece. Per accessibility review: real HTML `<a>` elements handle all interaction (native keyboard support, native focus, native accessible name) while the SVG is a purely decorative `aria-hidden` background layer positioned behind them. A single vertical column layout (not a multi-column grid) keeps the positioning math simple and reliable for this first version.

- [ ] **Step 1: Write the component**

```svelte
<!-- src/lib/components/RoadmapSketch.svelte -->
<script lang="ts">
  import { getSortedNodes } from '$lib/content/roadmap'

  const nodes = getSortedNodes()

  const CARD_W = 320
  const CARD_H = 88
  const GAP_Y = 40
  const STEP = CARD_H + GAP_Y

  const viewW = CARD_W
  const viewH = nodes.length * STEP - GAP_Y

  function hashStr(s: string): number {
    let h = 0
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
    return Math.abs(h)
  }

  function wobblyRect(y: number, seed: number): string {
    const jitter = (s: number) => Math.sin(s * 9.1 + seed) * 1.5
    const r = 10
    const w = CARD_W
    const h = CARD_H
    return `M ${r + jitter(0)},${y + jitter(1)}
      L ${w - r + jitter(2)},${y + jitter(3)}
      Q ${w + jitter(4)},${y + jitter(5)} ${w + jitter(6)},${y + r + jitter(7)}
      L ${w + jitter(8)},${y + h - r + jitter(9)}
      Q ${w + jitter(10)},${y + h + jitter(11)} ${w - r + jitter(12)},${y + h + jitter(13)}
      L ${r + jitter(14)},${y + h + jitter(15)}
      Q ${jitter(16)},${y + h + jitter(17)} ${jitter(18)},${y + h - r + jitter(19)}
      L ${jitter(20)},${y + r + jitter(21)}
      Q ${jitter(22)},${y + jitter(23)} ${r + jitter(24)},${y + jitter(25)} Z`
  }
</script>

<div class="roadmap" style="--view-w: {viewW}px; --view-h: {viewH}px;">
  <svg
    class="roadmap-bg"
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 {viewW} {viewH}"
    preserveAspectRatio="none"
  >
    {#each nodes as node, i (node.id)}
      {#if i > 0}
        <line
          x1={viewW / 2}
          y1={(i - 1) * STEP + CARD_H}
          x2={viewW / 2}
          y2={i * STEP}
          stroke="#585b70"
          stroke-width="2"
          stroke-dasharray="6 4"
        />
      {/if}
      <path
        d={wobblyRect(i * STEP, hashStr(node.id))}
        fill={node.gameStatus === 'available' ? 'rgba(166,227,161,0.08)' : 'rgba(69,71,90,0.25)'}
        stroke={node.gameStatus === 'available' ? '#a6e3a1' : '#45475a'}
        stroke-width="2"
      />
    {/each}
  </svg>

  <nav aria-label="Roadmap de aprendizaje DevOps" class="roadmap-nodes">
    <ol>
      {#each nodes as node, i (node.id)}
        <li style="--y: {i * STEP}px;">
          <a href="/roadmap/{node.id}" class="node-link">
            <span class="node-order">{String(node.order).padStart(2, '0')}</span>
            <span class="node-title">{node.title}</span>
            <span class="node-status">
              {node.gameStatus === 'available' ? '🎮 Jugar' : '🔒 Próximamente'}
            </span>
          </a>
        </li>
      {/each}
    </ol>
  </nav>
</div>

<style>
  .roadmap {
    position: relative;
    width: min(var(--view-w), 100%);
    height: var(--view-h);
    margin: 0 auto;
  }

  .roadmap-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .roadmap-nodes {
    position: relative;
  }

  .roadmap-nodes ol {
    list-style: none;
  }

  .roadmap-nodes li {
    position: absolute;
    top: var(--y);
    left: 0;
    width: 100%;
    height: 88px;
  }

  .node-link {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    width: 100%;
    height: 100%;
    padding: 0 24px;
    text-decoration: none;
    color: var(--text);
    box-sizing: border-box;
  }

  .node-order {
    font-family: 'JetBrains Mono', 'Fira Code', monospace;
    font-size: 11px;
    color: var(--text-muted);
    letter-spacing: 0.1em;
  }

  .node-title {
    font-family: var(--font-hand);
    font-size: 18px;
    font-weight: 700;
  }

  .node-status {
    font-size: 13px;
    color: var(--text-muted);
  }

  .node-link:hover .node-title {
    color: var(--blue);
  }
</style>
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/components/RoadmapSketch.svelte
git commit -m "feat: add accessible RoadmapSketch timeline component"
```

---

## Task 6: Landing page

**Files:**
- Create: `src/routes/+page.svelte`

- [ ] **Step 1: Write the page**

```svelte
<!-- src/routes/+page.svelte -->
<script lang="ts">
  import Hero from '$lib/components/Hero.svelte'
  import RoadmapSketch from '$lib/components/RoadmapSketch.svelte'
</script>

<Hero />

<section id="roadmap" aria-labelledby="roadmap-heading" class="roadmap-section">
  <h2 id="roadmap-heading">Tu camino DevOps</h2>
  <RoadmapSketch />
</section>

<style>
  .roadmap-section {
    max-width: 640px;
    margin: 0 auto;
    padding: 32px 24px 96px;
  }

  .roadmap-section h2 {
    font-family: var(--font-hand);
    text-align: center;
    font-size: 28px;
    margin-bottom: 40px;
  }
</style>
```

- [ ] **Step 2: Run the dev server and manually verify**

```bash
pnpm dev
```

Open the printed local URL in a browser. Expected: Hero renders, 10 roadmap nodes render as a vertical timeline connected by dashed lines, each node is a clickable link (hovering shows a title color change), clicking any node navigates to `/roadmap/<id>` (will 404 until Task 7 — that's expected at this point).

- [ ] **Step 3: Commit**

```bash
git add src/routes/+page.svelte
git commit -m "feat: add landing page with hero and roadmap timeline"
```

---

## Task 7: Node detail page (prerendered dynamic route)

**Files:**
- Create: `src/routes/roadmap/[tema]/+page.ts`
- Create: `src/routes/roadmap/[tema]/+page.svelte`

`entries()` tells the static adapter which `tema` values to generate at build time — without it, the build would fail under `strict: true` because a dynamic route can't be prerendered without knowing its possible param values (confirmed against official SvelteKit docs).

- [ ] **Step 1: Write `src/routes/roadmap/[tema]/+page.ts`**

```ts
import { error } from '@sveltejs/kit'
import { getNodeById, getSortedNodes } from '$lib/content/roadmap'
import type { PageLoad } from './$types'

export function entries() {
  return getSortedNodes().map((node) => ({ tema: node.id }))
}

export const load: PageLoad = ({ params }) => {
  const node = getNodeById(params.tema)
  if (!node) error(404, 'Tema no encontrado')

  return {
    node,
    title: `${node.title} — oh-my-devops`,
    description: `Aprendé ${node.title} paso a paso: resumen curado y simulador interactivo.`,
  }
}
```

- [ ] **Step 2: Write `src/routes/roadmap/[tema]/+page.svelte`**

```svelte
<!-- src/routes/roadmap/[tema]/+page.svelte -->
<script lang="ts">
  import type { PageData } from './$types'

  interface Props {
    data: PageData
  }

  let { data }: Props = $props()
  const node = $derived(data.node)
</script>

<article class="node-detail">
  <a href="/" class="back">← Volver al roadmap</a>
  <h1>{node.title}</h1>

  <section aria-labelledby="docs-heading">
    <h2 id="docs-heading">📖 Resumen</h2>
    {#if node.docsStatus === 'available' && node.docsContent}
      <p>{node.docsContent}</p>
    {:else}
      <p class="coming-soon">Todavía no escribimos el resumen de este tema. ¡Pronto!</p>
    {/if}
  </section>

  <section aria-labelledby="game-heading">
    <h2 id="game-heading">🎮 Juego</h2>
    {#if node.gameStatus === 'available' && node.gameUrl}
      <a href={node.gameUrl} class="play-btn">Jugar ahora →</a>
    {:else}
      <p class="coming-soon">Todavía no armamos el juego de este tema. ¡Pronto!</p>
    {/if}
  </section>
</article>

<style>
  .node-detail {
    max-width: 640px;
    margin: 0 auto;
    padding: 48px 24px 96px;
  }

  .back {
    display: inline-block;
    color: var(--text-muted);
    text-decoration: none;
    font-size: 14px;
    margin-bottom: 24px;
  }

  .back:hover {
    color: var(--text);
  }

  h1 {
    font-family: var(--font-hand);
    font-size: 32px;
    font-weight: 700;
    margin-bottom: 32px;
  }

  section {
    margin-bottom: 32px;
  }

  h2 {
    font-size: 18px;
    color: var(--text-muted);
    margin-bottom: 12px;
  }

  .coming-soon {
    color: var(--text-muted);
    font-style: italic;
  }

  .play-btn {
    display: inline-block;
    padding: 10px 24px;
    border-radius: 8px;
    background: var(--green);
    color: var(--bg);
    text-decoration: none;
    font-weight: 700;
  }
</style>
```

- [ ] **Step 3: Verify the dev server shows a working detail page**

```bash
pnpm dev
```

Navigate to `/roadmap/kubernetes`. Expected: page renders with title "Kubernetes", both sections show "coming soon" messaging (correct, since MVP data has both tracks as `coming-soon`), "← Volver al roadmap" link goes back to `/`.

- [ ] **Step 4: Commit**

```bash
git add src/routes/roadmap
git commit -m "feat: add prerendered node detail page for each roadmap topic"
```

---

## Task 8: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Type-check**

```bash
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 2: Run the full test suite**

```bash
pnpm test
```

Expected: all 6 tests from Task 2 pass.

- [ ] **Step 3: Full static build**

This is the step that validates the `entries()`/prerendering setup end-to-end — if any route can't be prerendered, `strict: true` makes this fail loudly here rather than silently shipping a broken page.

```bash
pnpm build
```

Expected: build succeeds, `build/` directory contains `index.html` plus `roadmap/linux/index.html`, `roadmap/git/index.html`, ... one folder per node (10 total), each with its own `index.html`.

- [ ] **Step 4: Verify the built output manually**

```bash
pnpm preview
```

Open the printed URL. Click through: landing → a node → back to landing. Confirm the browser tab title changes per page (SEO check — landing shows the default title, `/roadmap/docker` shows "Docker — oh-my-devops").

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "chore: verify build, tests, and type-check pass end to end"
```

---

## Out of scope (confirmed in spec, not implemented here)

- No user accounts, no progress tracking
- No markdown rendering pipeline for docs content (plain text only — revisit when Fase 2 in [[Roadmap]] adds real content)
- No OG image / JSON-LD structured data (no branding assets exist yet; add when preparing for public launch — see Fase N in [[Roadmap]])
- No public deploy / hosting configuration
- No NodeCard grid on the landing (the timeline itself is the quick-access mechanism — avoided duplicating the same 10 links in two different widgets)
