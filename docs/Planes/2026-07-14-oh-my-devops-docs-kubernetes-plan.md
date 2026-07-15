# oh-my-devops Docs Kubernetes (Fase 2) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mark the `kubernetes` node's docs as available with curated content adapted from `oh-my-kube`'s concept glossary, and make the existing render respect paragraph breaks.

**Architecture:** Pure data + one CSS class change in the already-implemented Fase 0 hub. No new components, no markdown pipeline.

**Tech Stack:** SvelteKit 2, Svelte 5, TypeScript, Vitest.

**Reference spec:** `docs/Specs/2026-07-14-oh-my-devops-docs-kubernetes-design.md`

---

## Task 1: Add Kubernetes docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts:18`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Update the failing-first test**

Update the existing kubernetes-related test in `roadmap.test.ts` (the one currently asserting `gameStatus`) by adding a new `it` block right after it:

```ts
  it('kubernetes has docs available with non-empty content', () => {
    const node = getNodeById('kubernetes')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion (`docsStatus` is currently `'coming-soon'`).

- [ ] **Step 3: Update the `kubernetes` node data**

In `src/lib/content/roadmap.ts`, replace line 18:

```ts
  { id: 'kubernetes', title: 'Kubernetes', order: 5, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

with:

```ts
  {
    id: 'kubernetes',
    title: 'Kubernetes',
    order: 5,
    docsStatus: 'available',
    docsContent: `Kubernetes es la herramienta más usada para correr aplicaciones en contenedores a gran escala. Se encarga de mantenerlas corriendo, reiniciarlas si fallan, escalarlas según la demanda y exponerlas a la red, todo a partir de archivos de configuración declarativos en vez de pasos manuales. Estos son los conceptos clave para entenderlo:

Container: Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.

Namespace: Un Namespace es una forma de dividir un cluster de Kubernetes en "carpetas" separadas. Sirve para organizar recursos de distintos equipos o proyectos sin que se pisen entre sí, aunque estén corriendo en el mismo cluster.

Pod: Un Pod es la unidad más chica que corre en Kubernetes: es un contenedor (o un grupo chico de contenedores) que comparten red y almacenamiento. Cuando le pedís a Kubernetes que corra tu app, en el fondo siempre está creando uno o más Pods.

Deployment: Un Deployment le dice a Kubernetes "quiero N copias de este Pod corriendo todo el tiempo". Si una copia se cae, el Deployment crea otra automáticamente. Es la forma normal de correr una app que necesita estar siempre disponible.

Service: Los Pods van y vienen (se reinician, cambian de dirección interna), así que necesitan una puerta de entrada estable. Un Service es esa puerta: un nombre y dirección fijos que siempre apuntan a las copias de tu app que estén corriendo en ese momento.

ConfigMap: Un ConfigMap guarda configuración (valores, textos, archivos) por fuera del código de tu app, para poder cambiarla sin tener que reconstruir la aplicación. Por ejemplo, guardar en qué modo (producción o pruebas) tiene que arrancar.

Secret: Un Secret es como un ConfigMap, pero pensado para datos sensibles: contraseñas, tokens, claves de acceso. Kubernetes los maneja con más cuidado (por ejemplo, nunca los muestra en texto plano al listarlos).

Ingress: Un Ingress define cómo entra el tráfico de internet a tus Services — qué dominio y qué ruta (por ejemplo "miapp.com/api") va a cuál Service adentro del cluster. Es la puerta de entrada desde afuera hacia todo lo demás.`,
    gameStatus: 'coming-soon',
  },
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: PASS — all tests green, including the new one.

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git add src/lib/content/roadmap.ts src/lib/content/roadmap.test.ts
git commit -m "feat: add curated Kubernetes docs content to roadmap data"
```

---

## Task 2: Respect paragraph breaks in the docs render

**Files:**
- Modify: `src/routes/roadmap/[tema]/+page.svelte`

- [ ] **Step 1: Add a class to the docs paragraph and its CSS rule**

In `src/routes/roadmap/[tema]/+page.svelte`, change:

```svelte
    {#if node.docsStatus === 'available' && node.docsContent}
      <p>{node.docsContent}</p>
    {:else}
```

to:

```svelte
    {#if node.docsStatus === 'available' && node.docsContent}
      <p class="docs-content">{node.docsContent}</p>
    {:else}
```

And add this rule to the `<style>` block (next to `.coming-soon`):

```css
  .docs-content {
    white-space: pre-line;
  }
```

- [ ] **Step 2: Verify visually**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm dev
```

Open `/roadmap/kubernetes` in a browser. Expected: the intro paragraph and each of the 8 concept paragraphs render as visually separate paragraphs (not one giant text blob). Stop the dev server with Ctrl+C once confirmed.

- [ ] **Step 3: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git add src/routes/roadmap/\[tema\]/+page.svelte
git commit -m "feat: respect paragraph breaks when rendering node docs content"
```

---

## Task 3: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Type-check**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm check
```

Expected: `0 ERRORS 0 WARNINGS`.

- [ ] **Step 2: Full test suite**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: all tests pass, including the two kubernetes-related assertions (docs available, game still coming-soon).

- [ ] **Step 3: Full static build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm build
```

Expected: build succeeds, `build/roadmap/kubernetes/index.html` contains the new docs content (prerendered at build time).

```bash
grep -q "Container: Un contenedor" /home/lautaro/Documentos/GitHub/oh-my-devops/build/roadmap/kubernetes/index.html && echo "OK: content prerendered"
```

Expected output: `OK: content prerendered`

---

## Out of scope (confirmed in spec, not implemented here)

- Docker, Git, Linux, and the remaining nodes stay `docsStatus: 'coming-soon'`.
- No changes to the `oh-my-kube` repo.
- No markdown pipeline or structured (per-section) data model.
- No changes to `gameUrl`/`gameStatus` for `kubernetes`.
