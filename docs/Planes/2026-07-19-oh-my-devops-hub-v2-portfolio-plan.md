# oh-my-devops Hub v2 — Portfolio Pivot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update the oh-my-devops Hub so it reflects the 10 games' real built state, links to their real (already-deployed) Vercel URLs, explains what each demonstrates, and reads as a portfolio landing page rather than a personal learning tracker — then deploy the Hub itself.

**Architecture:** Pure data + copy changes to an existing SvelteKit + `adapter-static` app (no new dependencies, no new routes, no structural changes) — extend `RoadmapNode`, populate it with verified real data, extend the detail page template with two new conditional sections, and rewrite two copy blocks (`Hero.svelte`, the landing page's roadmap heading).

**Tech Stack:** SvelteKit (Svelte 5 runes), TypeScript, Vitest, `@sveltejs/adapter-static`, Vercel CLI (already authenticated, non-GitHub, in this environment).

## Global Constraints

- All 10 repos + `oh-my-devops` stay **private** on GitHub — no visibility change in this plan.
- Vercel deploys use direct CLI upload (`vercel deploy <dir> --prod --yes`), never the GitHub↔Vercel integration — no project in this plan gets Git-linked.
- `repoUrl` stays **optional and unset** on every node — no real value yet, only the type/branch exists.
- No content changes to any node's `docsContent` — verbatim as-is.
- Catppuccin Mocha palette and the hand-drawn font stack (`var(--font-hand)`) are unchanged — only copy text changes, not styling.
- The 10 games' real Vercel URLs (already live, verified `HTTP 200`, confirmed with no Git linkage, as of this session):
  ```
  kubernetes → https://oh-my-kube.vercel.app
  docker     → https://oh-my-docker.vercel.app
  monitoring → https://oh-my-monitoring.vercel.app
  networking → https://oh-my-networking.vercel.app
  cloud      → https://oh-my-cloud.vercel.app
  git        → https://oh-my-git.vercel.app
  helm       → https://oh-my-helm.vercel.app
  iac        → https://oh-my-iac.vercel.app
  linux      → https://oh-my-linux.vercel.app
  cicd       → https://oh-my-pipeline.vercel.app   (repo is named oh-my-pipeline, node id stays "cicd")
  ```

---

## Task 1: Update the data model — real game URLs and `demonstrates`

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Test: `src/lib/content/roadmap.test.ts`

**Interfaces:**
- Produces: `RoadmapNode` gains `repoUrl?: string` and `demonstrates: string[]`. `getNodeById(id: string): RoadmapNode | undefined` and `getSortedNodes(): RoadmapNode[]` signatures are unchanged — Task 2 consumes both as before.

- [ ] **Step 1: Write the failing tests**

Edit `src/lib/content/roadmap.test.ts`. Replace the stale test (lines 41-44):

```ts
  it('kubernetes has no available game yet (no web deploy exists)', () => {
    const node = getNodeById('kubernetes')
    expect(node?.gameStatus).toBe('coming-soon')
  })
```

with:

```ts
  it('every node has an available game with a real gameUrl', () => {
    for (const node of ROADMAP_NODES) {
      expect(node.gameStatus).toBe('available')
      expect(node.gameUrl).toMatch(/^https:\/\/oh-my-.+\.vercel\.app$/)
    }
  })

  it('every node has at least 2 non-empty demonstrates bullets', () => {
    for (const node of ROADMAP_NODES) {
      expect(node.demonstrates.length).toBeGreaterThanOrEqual(2)
      for (const bullet of node.demonstrates) {
        expect(bullet.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('no node has a repoUrl yet (repos are private in this phase)', () => {
    for (const node of ROADMAP_NODES) {
      expect(node.repoUrl).toBeUndefined()
    }
  })
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `pnpm test`
Expected: FAIL — `demonstrates` does not exist on the node objects yet (TypeScript compile error surfaces as a Vitest failure), and the old kubernetes-specific test is gone so its replacement fails on `gameStatus`/`gameUrl` not matching.

- [ ] **Step 3: Implement — extend the interface and populate all 10 nodes**

Edit `src/lib/content/roadmap.ts`. Replace the interface (lines 3-11):

```ts
export interface RoadmapNode {
  id: string
  title: string
  order: number
  docsStatus: NodeStatus
  docsContent?: string
  gameStatus: NodeStatus
  gameUrl?: string
}
```

with:

```ts
export interface RoadmapNode {
  id: string
  title: string
  order: number
  docsStatus: NodeStatus
  docsContent?: string
  gameStatus: NodeStatus
  gameUrl?: string
  repoUrl?: string
  demonstrates: string[]
}
```

Then, for each of the 10 nodes, change its `gameStatus: 'coming-soon',` line to `gameStatus: 'available',` and add `gameUrl` + `demonstrates` right after it. Leave `docsContent` untouched in every node — only the lines shown below change.

`linux` node (currently line 34: `    gameStatus: 'coming-soon',`):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-linux.vercel.app',
    demonstrates: [
      'Shell simulada con verbos reales (ls, chmod, grep, find, ln) y sintaxis real de pipes y redirección',
      'Symlinks con desreferencia real en cd/cat/grep/chmod, y un reloj simulado con timestamps honestos en ls',
      '17 niveles con desbloqueo progresivo (básicos → desafíos → avanzado)',
    ],
```

`git` node (currently line 56):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-git.vercel.app',
    demonstrates: [
      'Motor de comandos con los verbos reales de git: add, commit, branch, merge, rebase, reset, cherry-pick, tag',
      'IDs de commit determinísticos y mensajes de salida calcados a los de git real (reset, push, rebase)',
      '18 niveles, con un test end-to-end sobre el DOM real verificando la cadena de desbloqueo',
    ],
```

`networking` node (currently line 78):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-networking.vercel.app',
    demonstrates: [
      'CLI de red simulada (net dig, net ping, net fw) con resolución de cadenas CNAME y reglas de firewall default-deny',
      '18 niveles con dependencias de alcance (reachability) verificadas por BFS',
      'Motor 100% determinístico, sin timers ni Math.random',
    ],
```

`docker` node (currently line 102):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-docker.vercel.app',
    demonstrates: [
      'Motor de comandos Docker real: run, exec, compose up/down con orden de dependencias topológico',
      'STATUS de docker ps con tiempo de actividad real, calculado desde un reloj simulado',
      '18 niveles cubriendo redes, volúmenes, variables de entorno y ciclo de vida de imágenes',
    ],
```

`kubernetes` node (currently line 126):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-kube.vercel.app',
    demonstrates: [
      'Verbos kubectl reales con salida fiel (get/describe/-o yaml)',
      '40 niveles, incluyendo Jobs, CronJobs, DaemonSets, HPA, RBAC y NetworkPolicy',
      'Historial de commits con disciplina spec → plan → TDD → code review en cada feature',
    ],
```

`helm` node (currently line 146):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-helm.vercel.app',
    demonstrates: [
      'Ciclo de vida real de Helm: install, upgrade, rollback, uninstall, con historial de revisiones',
      'Columnas reales de helm list y helm history, incluyendo descripción por revisión',
      '18 niveles con dependencias entre charts y namespaces',
    ],
```

`cicd` node (currently line 166):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-pipeline.vercel.app',
    demonstrates: [
      'Motor de pipeline con dependencias fan-out/fan-in entre stages, artefactos y gates de aprobación N-de-M',
      'Validación de grafo de dependencias (ciclos, referencias colgantes) con un detector de punto fijo',
      '17 niveles y un reloj simulado con timing real por stage',
    ],
```

`iac` node (currently line 186):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-iac.vercel.app',
    demonstrates: [
      'CLI estilo Terraform: plan/apply/destroy, state, workspaces, variables con validación',
      'Dependencias entre recursos con orden inverso obligatorio en destroy',
      '17 niveles con módulos, interpolación de variables y bloqueo de estado',
    ],
```

`monitoring` node (currently line 206):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-monitoring.vercel.app',
    demonstrates: [
      'CLI de observabilidad propia: métricas, alertas con ciclo de vida (pending/firing/resolved/silenced) y SLOs con presupuesto de error',
      'Reglas de alerta multi-condición y reglas de grabación (recording rules)',
      '18 niveles, motor 100% determinístico y sincrónico',
    ],
```

`cloud` node (currently line 226):

```ts
    gameStatus: 'available',
    gameUrl: 'https://oh-my-cloud.vercel.app',
    demonstrates: [
      'CLI de cloud: instancias, storage por tiers, IAM, autoescalado',
      '17 niveles, incluyendo un tier experto desbloqueado al completar los desafíos',
      'Motor 100% determinístico y sincrónico',
    ],
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `pnpm test`
Expected: PASS — all tests in `roadmap.test.ts` green, including the 3 new ones.

- [ ] **Step 5: Typecheck**

Run: `pnpm check`
Expected: 0 errors, 0 warnings.

- [ ] **Step 6: Commit**

```bash
git add src/lib/content/roadmap.ts src/lib/content/roadmap.test.ts
git commit -m "feat: reflect real game build status, live Vercel URLs, and demonstrated skills per node"
```

---

## Task 2: Detail page — "Qué demuestra este juego" + conditional repo link

**Files:**
- Modify: `src/routes/roadmap/[tema]/+page.svelte`

**Interfaces:**
- Consumes: `PageData.node` — now has `demonstrates: string[]` (always non-empty per Task 1) and `repoUrl?: string` (always `undefined` in this phase).

- [ ] **Step 1: Implement**

Replace the `<main class="node-detail">` block (lines 13-34) with:

```svelte
<main class="node-detail">
  <a href="/" class="back">← Volver al roadmap</a>
  <h1>{node.title}</h1>

  <section aria-labelledby="docs-heading">
    <h2 id="docs-heading">📖 Resumen</h2>
    {#if node.docsStatus === 'available' && node.docsContent}
      <p class="docs-content">{node.docsContent}</p>
    {:else}
      <p class="coming-soon">Todavía no escribimos el resumen de este tema. ¡Pronto!</p>
    {/if}
  </section>

  <section aria-labelledby="demonstrates-heading">
    <h2 id="demonstrates-heading">🛠️ Qué demuestra este juego</h2>
    <ul class="demonstrates-list">
      {#each node.demonstrates as bullet (bullet)}
        <li>{bullet}</li>
      {/each}
    </ul>
  </section>

  <section aria-labelledby="game-heading">
    <h2 id="game-heading">🎮 Juego</h2>
    {#if node.gameStatus === 'available' && node.gameUrl}
      <div class="actions">
        <a href={node.gameUrl} class="play-btn">Jugar ahora →</a>
        {#if node.repoUrl}
          <a href={node.repoUrl} class="code-btn">Ver el código</a>
        {/if}
      </div>
    {:else}
      <p class="coming-soon">Todavía no armamos el juego de este tema. ¡Pronto!</p>
    {/if}
  </section>
</main>
```

Add to the `<style>` block (after the existing `.play-btn` rule):

```css
  .demonstrates-list {
    margin: 0;
    padding-left: 20px;
  }

  .demonstrates-list li {
    margin-bottom: 8px;
    line-height: 1.5;
  }

  .actions {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .code-btn {
    display: inline-block;
    padding: 10px 24px;
    border-radius: 8px;
    border: 1px solid var(--text-muted);
    color: var(--text);
    text-decoration: none;
    font-weight: 700;
  }

  .code-btn:hover {
    border-color: var(--blue);
  }
```

- [ ] **Step 2: Typecheck**

Run: `pnpm check`
Expected: 0 errors, 0 warnings.

- [ ] **Step 3: Run the full test suite**

Run: `pnpm test`
Expected: PASS — unaffected (no test file targets this component; matches this repo's existing convention of not unit-testing presentational templates).

- [ ] **Step 4: Manual smoke check**

Run: `pnpm build && pnpm preview`, open the printed local URL, navigate to `/roadmap/kubernetes`. Confirm: the "Qué demuestra este juego" section renders 3 bullets, the "Jugar ahora →" button links to `https://oh-my-kube.vercel.app`, and no "Ver el código" button appears (since `repoUrl` is `undefined`). Stop the preview server (Ctrl-C).

- [ ] **Step 5: Commit**

```bash
git add src/routes/roadmap/[tema]/+page.svelte
git commit -m "feat: add demonstrated-skills section and conditional repo link to node detail page"
```

---

## Task 3: Copy pivot — Hero and landing page framing

**Files:**
- Modify: `src/lib/components/Hero.svelte`
- Modify: `src/routes/+page.svelte`

- [ ] **Step 1: Implement — Hero.svelte**

Replace lines 2-10 of `src/lib/components/Hero.svelte`:

```svelte
<header class="hero">
  <p class="eyebrow">oh-my-devops</p>
  <h1>De cero a DevOps, jugando</h1>
  <p class="tagline">
    Un ecosistema de simuladores interactivos para aprender el camino completo de DevOps:
    Linux, Git, Docker, Kubernetes, CI/CD y más — sin instalar nada, sin arriesgar nada.
  </p>
  <a href="#roadmap" class="cta">Ver el roadmap ↓</a>
</header>
```

with:

```svelte
<header class="hero">
  <p class="eyebrow">oh-my-devops</p>
  <h1>Diez simuladores, un ecosistema DevOps</h1>
  <p class="tagline">
    Construí este ecosistema para aprender DevOps a fondo: Linux, Git, Docker, Kubernetes,
    Helm, IaC, CI/CD, Cloud, Networking y Monitoring — cada uno un simulador real, jugable
    en vivo, no solo para leer. Elegí un tema abajo para ver qué demuestra y probarlo vos mismo.
  </p>
  <a href="#roadmap" class="cta">Ver el ecosistema ↓</a>
</header>
```

(No CSS changes — the `.hero`, `.eyebrow`, `h1`, `.tagline`, `.cta` rules already fit the new copy's length.)

- [ ] **Step 2: Implement — landing page heading**

Replace line 11 of `src/routes/+page.svelte`:

```svelte
    <h2 id="roadmap-heading">Tu camino DevOps</h2>
```

with:

```svelte
    <h2 id="roadmap-heading">Los diez simuladores</h2>
```

- [ ] **Step 3: Typecheck**

Run: `pnpm check`
Expected: 0 errors, 0 warnings.

- [ ] **Step 4: Run the full test suite**

Run: `pnpm test`
Expected: PASS — unaffected.

- [ ] **Step 5: Manual smoke check**

Run: `pnpm build && pnpm preview`, open the printed local URL. Confirm the new Hero copy renders and reads as a project introduction (not a personal to-do list), and the roadmap section heading reads "Los diez simuladores". Stop the preview server (Ctrl-C).

- [ ] **Step 6: Commit**

```bash
git add src/lib/components/Hero.svelte "src/routes/+page.svelte"
git commit -m "docs: rotate Hero and landing copy from learner framing to portfolio framing"
```

---

## Task 4: Final verification

- [ ] **Step 1: Full suite clean**

Run: `pnpm test && pnpm check`
Expected: all tests passing, 0 type errors.

- [ ] **Step 2: Self-review against the spec**

Re-read `docs/Specs/2026-07-19-oh-my-devops-hub-v2-portfolio-design.md` end to end. Confirm: no `docsContent` value changed, no node's `repoUrl` has a value, `RoadmapSketch.svelte` was not touched (its `gameStatus === 'available'` branching already handles all-available data without code changes), and the Catppuccin CSS variables (`--bg`, `--green`, `--blue`, etc.) were not touched anywhere in this plan's diff.

Run: `git diff e383960 --stat` (the spec commit) to see every file this plan touched, and confirm it matches exactly: `roadmap.ts`, `roadmap.test.ts`, the detail `+page.svelte`, `Hero.svelte`, the landing `+page.svelte`.

- [ ] **Step 3: Stop — do not push yet**

`oh-my-devops` is not a solo-game repo under the established direct-to-master convention — confirm with the user before pushing this branch's commits to `origin/master`, same as any shared/team-adjacent repo.

---

## Task 5: Deploy the Hub itself to Vercel

**Files:** none (infrastructure step only)

- [ ] **Step 1: Build**

Run: `cd ~/Documentos/GitHub/oh-my-devops && pnpm build`
Expected: exits 0, produces `build/` with the updated content (confirm `build/index.html` and `build/roadmap/kubernetes.html` reflect the new copy by grepping for "Diez simuladores").

- [ ] **Step 2: Deploy using the validated recipe**

```bash
cd ~/Documentos/GitHub/oh-my-devops
vercel deploy build --prod --yes
```

Capture the printed `Aliased` URL (will be `https://build-<random>.vercel.app` or similar — same pattern as the 10 games).

- [ ] **Step 3: Rename, alias, and unlock**

```bash
vercel project rename build oh-my-devops
vercel alias set <captured-url-from-step-2> oh-my-devops.vercel.app
vercel project protection disable oh-my-devops --sso
```

- [ ] **Step 4: Verify**

```bash
curl -s -o /dev/null -w "HTTP %{http_code}\n" https://oh-my-devops.vercel.app
vercel project inspect oh-my-devops 2>&1 | grep -iE "github|gitlab|bitbucket|repository"
```

Expected: `HTTP 200` (allow ~10-20 seconds after Step 3 for the SSO-disable to propagate at the edge — re-check if it still shows a redirect immediately), and no Git-provider connection line in the inspect output.

- [ ] **Step 5: Click through manually**

Open `https://oh-my-devops.vercel.app` in a browser. Click through to at least 2 nodes (e.g. `kubernetes`, `linux`) and confirm the "Jugar ahora →" button on each lands on the correct live game URL.
