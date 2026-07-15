# oh-my-devops Docs Docker (Fase 2) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mark the `docker` node's docs as available with curated content covering 8 core Docker concepts (Image, Container, Dockerfile, Layer, Volume, Network, Compose, Registry).

**Architecture:** Pure data change in the already-implemented Fase 0 hub. No new components, no markdown pipeline, no render changes — the `docs-content` class with `white-space: pre-line` already exists from the Kubernetes iteration.

**Tech Stack:** SvelteKit 2, Svelte 5, TypeScript, Vitest.

**Reference spec:** `docs/Specs/2026-07-15-oh-my-devops-docs-docker-design.md`

---

## Task 1: Add Docker docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts:17`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the existing `'kubernetes has docs available with non-empty content'` block (after line 50, before the closing `})` of the `describe` block):

```ts
  it('docker has docs available with non-empty content', () => {
    const node = getNodeById('docker')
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

- [ ] **Step 3: Update the `docker` node data**

In `src/lib/content/roadmap.ts`, replace line 17:

```ts
  { id: 'docker', title: 'Docker', order: 4, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

with:

```ts
  {
    id: 'docker',
    title: 'Docker',
    order: 4,
    docsStatus: 'available',
    docsContent: `Docker es la herramienta que popularizó los contenedores: empaqueta una aplicación junto con todo lo que necesita para correr, así se comporta igual en la laptop del desarrollador, en un servidor de pruebas o en producción. Es la base sobre la que después Kubernetes orquesta muchos contenedores a la vez. Estos son los conceptos clave para entenderlo:

Image: Una imagen es una plantilla de solo lectura con todo lo que necesita una aplicación para correr: código, dependencias, configuración por defecto. Es la "receta" a partir de la cual se crean contenedores — la misma imagen siempre produce contenedores idénticos.

Container: Un contenedor es una instancia en ejecución de una imagen: un proceso aislado del resto del sistema, con su propio sistema de archivos y red, pero corriendo directamente sobre el kernel de la máquina anfitriona (no es una máquina virtual). Podés crear, parar y borrar contenedores en segundos porque no arrancan un sistema operativo completo.

Dockerfile: Un Dockerfile es un archivo de texto con los pasos para construir una imagen: desde qué base partir, qué archivos copiar, qué dependencias instalar, qué comando correr al iniciar. Reemplaza el "instalá esto, después esto otro" manual por un proceso repetible y versionable.

Layer: Cada instrucción de un Dockerfile genera una capa, y Docker las cachea: si no cambiaste una instrucción ni lo que depende de ella, reusa la capa ya construida en vez de rehacerla. Por eso el orden de las instrucciones importa — poner lo que cambia menos (dependencias) antes que lo que cambia más (código propio) acelera los builds.

Volume: Los contenedores son descartables: si se borran, se pierde todo lo que escribieron en su sistema de archivos. Un volumen es almacenamiento que vive fuera del contenedor y sobrevive aunque el contenedor se borre y se recree — se usa para bases de datos, uploads, o cualquier dato que tenga que persistir.

Network: Docker crea redes virtuales para que los contenedores se hablen entre sí por nombre en vez de por IP, y para controlar qué queda expuesto hacia afuera. Por defecto, un contenedor no ve nada del exterior a menos que vos le mapees un puerto explícitamente.

Compose: Docker Compose describe en un solo archivo YAML un grupo de contenedores que trabajan juntos (la app, la base de datos, un cache) — con qué imagen corre cada uno, cómo se conectan, qué volúmenes usan. Con un solo comando levantás todo el grupo en vez de arrancar cada contenedor a mano.

Registry: Un registry es donde se guardan y se comparten las imágenes ya construidas, para no tener que reconstruirlas en cada máquina. Docker Hub es el registry público por defecto, pero también hay registries privados para imágenes internas de una empresa.`,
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
git commit -m "feat: add curated Docker docs content to roadmap data"
```

---

## Task 2: Full verification pass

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

Expected: all tests pass, including the two docker-related assertions (docs available, game still coming-soon — no new game test needed since `gameStatus` didn't change).

- [ ] **Step 3: Full static build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm build
```

Expected: build succeeds, `build/roadmap/docker/index.html` contains the new docs content (prerendered at build time).

```bash
grep -q "Container: Un contenedor es una instancia" /home/lautaro/Documentos/GitHub/oh-my-devops/build/roadmap/docker/index.html && echo "OK: content prerendered"
```

Expected output: `OK: content prerendered`

- [ ] **Step 4: Update the roadmap tracker**

In `docs/Roadmap.md`, update the Fase 2 section (currently reading `🟡 1/10 (Kubernetes listo)`) to reflect 2/10 done, and add a line for Docker following the same format as the Kubernetes line:

```markdown
### Fase 2 — Docs por nodo (contenido) 🟡 2/10 (Kubernetes, Docker listos)
- Kubernetes ✅ (2026-07-14): resumen curado adaptado del glosario de `concepts.ts` en `oh-my-kube` (8 conceptos), `docsStatus: 'available'`. Spec: [[2026-07-14-oh-my-devops-docs-kubernetes-design]]
- Docker ✅ (2026-07-15): resumen curado redactado desde cero (8 conceptos: Image, Container, Dockerfile, Layer, Volume, Network, Compose, Registry), `docsStatus: 'available'`. Spec: [[2026-07-15-oh-my-devops-docs-docker-design]]
- Git/Linux y el resto: 🔲 pendiente — sin contenido fuente curado todavía, requieren research desde cero
- Es contenido, no código — puede avanzar en paralelo a cualquier otra fase
```

Also update the content table row for Docker further down in the same file, from:

```markdown
| 4 | Docker | 🔲 Por escribir | 🔲 Futuro (`oh-my-docker`) |
```

to:

```markdown
| 4 | Docker | ✅ Listo | 🔲 Futuro (`oh-my-docker`) |
```

- [ ] **Step 5: Commit the tracker update**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git add docs/Roadmap.md
git commit -m "docs: mark Docker docs as done in Fase 2 roadmap tracker"
```

---

## Out of scope (confirmed in spec, not implemented here)

- Git, Linux, and the remaining nodes stay `docsStatus: 'coming-soon'`.
- No Fase 3 work (`oh-my-docker`, the game) — no changes to `gameUrl`/`gameStatus` for `docker`.
- No markdown pipeline or structured (per-section) data model.
- No render/CSS changes — already done in the Kubernetes iteration.
