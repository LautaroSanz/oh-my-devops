---
tags: [spec, oh-my-git, mvp, fase-6]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-git — MVP (Fase 6 de oh-my-devops)

> [!info] Contexto
> Sexto juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 6 — nodo `git`). Diseño ya decidido por el dueño del proyecto (no se rediseña acá, solo se especifica para implementación). Igual que `oh-my-iac` (Terraform) y `oh-my-helm`, Git tiene un CLI real y estable — de hecho el más universal de todo el ecosistema: el propio verbo `git` — así que el enfoque es terminal con CLI simulado, mismo patrón que `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`. A diferencia de esos cinco juegos, acá el namespace del comando no es un nombre inventado para el dominio (`docker`, `iac`, `helm`) sino el verbo real `git`, porque coincide 1:1 con el nombre del propio CLI que se está enseñando.

## Resumen

MVP walking-skeleton: motor de comandos Git (`add`, `commit`, `branch`, `checkout`, `merge`, `log`) sobre un estado inmutable de archivos trackeados, grafo de commits y ramas. 4 niveles cubren los conceptos ya curados en el nodo `git` del hub (`docs/Roadmap.md`/`roadmap.ts` de `oh-my-devops`): Staging area, Commit, Branch y Merge. El concepto de `Repositorio` es el propio estado del juego (no un comando aparte). `Remote` y `Pull Request` quedan como color temático en las descripciones de nivel — no se mecanizan como verbos, mismo criterio que dejó `Provider`/`Módulo` fuera de `oh-my-iac` y `Repository`/`Template` fuera de `oh-my-helm`.

## Decisiones tomadas

1. **Repo nuevo** `oh-my-git`, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox.
2. **Interacción:** terminal con CLI simulado únicamente — sin dashboard visual nuevo, sin editor de archivos de verdad (los archivos del "working directory" son fijos por nivel, no se crean/editan archivos arbitrarios).
3. **Grammar de comandos:** 6 verbos, todos bajo el namespace real `git` — `git add <archivo>`, `git commit -m <mensaje>`, `git branch <nombre>`, `git checkout <rama>`, `git merge <rama>`, `git log`.
4. **IDs de commit determinísticos y secuenciales** — `c1`, `c2`, `c3`, ... nunca hashes aleatorios. Se derivan de la cantidad de commits ya existentes en el estado (función pura), nunca de `Math.random` ni de timers.
5. **Merge solo fast-forward** — sin machinery de conflictos ni de 3-way merge en este MVP. Si las ramas divergieron de verdad, el comando devuelve error explicando que ese caso no está soportado todavía.
6. **4 niveles:** primer commit (stage + commit), crear y cambiar de rama, merge fast-forward, verificar historial con `log` tras un segundo commit.

## Arquitectura

### Stack
Idéntico a `oh-my-iac`/`oh-my-helm`/`oh-my-docker`/`oh-my-pipeline`: SvelteKit 2 + Svelte 5 + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (sin Tauri), paleta Catppuccin Mocha.

### Modelo de estado

```ts
// src/lib/engine/repo.ts
export type FileStatus = 'untracked' | 'staged' | 'committed' | 'modified'

export interface Commit {
  id: string                 // "c1", "c2", ... determinístico y secuencial
  message: string
  parent: string | null      // null solo en el primer commit de todo el repo
}

export interface GitState {
  files: Record<string, FileStatus>     // path -> estado de tracking; el set de paths es fijo por nivel
  commits: Record<string, Commit>       // id -> Commit; el grafo completo
  branches: Record<string, string>      // nombre de rama -> id de commit (su HEAD); vacío hasta el primer commit
  currentBranch: string                 // nombre de la rama actual (HEAD simbólico); puede no tener entrada todavía en `branches` (rama "unborn", igual que Git real antes del primer commit)
}
```

`files` es un mapa único y compartido entre ramas — este MVP no simula un working directory distinto por rama (`checkout` solo cambia `currentBranch`, no reescribe el estado de `files`). Es una simplificación deliberada, documentada en Fuera de alcance. El estado `modified` queda en el tipo por completitud del dominio (no hay verbo de edición de archivos en este MVP, así que ningún nivel lo ejercita a través de un comando — puede aparecer directamente en el `initialState` de un nivel como color narrativo, y el simulador lo trata igual que `untracked` al hacer `add`).

### Parser y dispatcher

```ts
export type GitVerb = 'add' | 'commit' | 'branch' | 'checkout' | 'merge' | 'log'

export interface ParsedCommand {
  verb: GitVerb
  path?: string       // requerido en 'add'
  message?: string    // requerido en 'commit' (viene después de -m)
  name?: string        // nombre de rama; requerido en 'branch'/'checkout'/'merge'
}
```

Todo comando empieza con el literal `git` (mismo namespace único que el resto de los juegos, pero acá coincide con el nombre real del CLI). `git commit` solo reconoce la forma `-m "mensaje"` (con o sin comillas) — no hay editor interactivo de mensaje.

Reglas de negocio por verbo:
- `git add <path>`: error si `path` no existe en `state.files` (`pathspec '<path>' did not match any files`, igual que Git real). Si el archivo está `untracked` o `modified` → pasa a `staged`. Si ya está `staged` → no-op exitoso (idempotente). Si está `committed` sin cambios → no-op exitoso (nada que agregar).
- `git commit -m <message>`: error si no hay ningún archivo `staged` (`nothing to commit`). Si es válido: toma el HEAD actual de `currentBranch` (`state.branches[currentBranch]`, `undefined` si la rama todavía no tiene commits) como `parent` (`null` si no hay HEAD todavía). Crea un commit nuevo con `id = 'c' + (cantidad de commits existentes + 1)`. Mueve todos los archivos `staged` a `committed`. Actualiza `branches[currentBranch]` al nuevo id.
- `git branch <name>`: error si `currentBranch` todavía no tiene ningún commit (no se puede apuntar una rama a la nada). Error si `name` ya existe en `branches`. Crea `branches[name] = branches[currentBranch]` (apunta al mismo commit que la rama actual) — **no cambia** `currentBranch` (igual que Git real: `branch` crea, no cambia de rama).
- `git checkout <branch>`: error si `branch` no existe en `branches`. Si existe, actualiza `currentBranch = branch`.
- `git merge <branch>`: error si `branch` no existe en `branches`. Si el HEAD de `currentBranch` ya es igual al HEAD de `branch` → no-op exitoso (`Already up to date.`). Si el HEAD de `branch` es ancestro del HEAD de `currentBranch` (recorriendo la cadena de `parent`) → `branch` ya está completamente contenida en `currentBranch` → no-op exitoso (`Already up to date.`), sin tocar `branches`. Si el HEAD de `currentBranch` es ancestro del HEAD de `branch` → fast-forward: `branches[currentBranch] = branches[branch]`. Si ninguno es ancestro del otro (las ramas divergieron) → error explicando que este MVP no soporta merges no fast-forward.
- `git log`: no muta estado. Recorre la cadena de commits desde `branches[currentBranch]` siguiendo `parent` hasta `null`, imprimiendo `id` + `message` de cada uno (más reciente primero). Si `currentBranch` no tiene HEAD todavía, imprime que no hay commits.

### Terminal

Mismo wiring de `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`, sin cambios estructurales — solo cambia el banner y el import de `executeCommand`.

### Niveles y objetivos

Mismo shape que los juegos anteriores (`Level`, `ObjectiveCheck` discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
export type ObjectiveCheck =
  | { type: 'fileStatus'; path: string; status: FileStatus }
  | { type: 'branchExists'; name: string }
  | { type: 'currentBranch'; name: string }
  | { type: 'branchHead'; name: string; commitId: string }
  | { type: 'commandRan'; verb: GitVerb; name?: string }
```

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Primer commit: un archivo `untracked`, repo sin commits todavía (`branches: {}`) → `git add <archivo>` + `git commit -m "..."` → objetivo: `fileStatus{status:'committed'}` + `branchHead{name:'main', commitId:'c1'}`.
2. `basics-02` — Crear una rama: repo con un commit (`c1`) en `main` → `git branch feature` + `git checkout feature` → objetivo: `branchExists{name:'feature'}` + `currentBranch{name:'feature'}`.
3. `basics-03` — Merge fast-forward: `main` en `c1`, `feature` ya adelantada en `c2` (hijo de `c1`), parado en `main` → `git merge feature` → objetivo: `branchHead{name:'main', commitId:'c2'}`.
4. `basics-04` — Revisar el historial: `main` en `c1` con un archivo nuevo `untracked` → `git add` + `git commit -m "..."` (segundo commit, `c2`) + `git log` → objetivo: `branchHead{name:'main', commitId:'c2'}` + `commandRan{verb:'log'}`.

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "Tu primer commit",
  "description": "Tenés un archivo nuevo sin trackear. Agregalo al staging area y commiteálo.",
  "initialState": {
    "files": { "README.md": "untracked" },
    "commits": {},
    "branches": {},
    "currentBranch": "main"
  },
  "objectives": [
    { "description": "Agregá README.md al staging area y commiteálo", "check": { "type": "fileStatus", "path": "README.md", "status": "committed" } },
    { "description": "Debe quedar un commit en main", "check": { "type": "branchHead", "name": "main", "commitId": "c1" } }
  ],
  "hints": ["Probá git add README.md", "git commit -m \"Primer commit\""]
}
```

### UI

Selector de nivel simple + panel de objetivos + terminal. Sin dashboard visual nuevo — el estado se ve a través de `git log` en la terminal, mismo criterio minimalista que `oh-my-iac`/`oh-my-helm`.

### Testing

Vitest, mismo patrón: unit tests de `parser.ts`/`simulator.ts` (los 6 verbos + casos de error, incluyendo fast-forward vs. divergencia en `merge`) y de `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints resuelve el objetivo.

## Fuera de alcance

- `git status`/`git diff`/`git reset` como comandos jugables — el grammar es exactamente los 6 verbos definidos arriba.
- Merges no fast-forward, 3-way merge, y resolución de conflictos — el merge solo avanza el puntero si es posible, sin machinery de conflictos.
- Simulación de working directory por rama — `files` es un mapa único y compartido; `checkout` solo cambia `currentBranch`, no reescribe el estado de archivos por rama.
- Edición real de archivos (crear/modificar contenido) — el set de paths y su contenido narrativo son fijos por nivel, mismo criterio que el catálogo de charts fijo en `oh-my-helm` y los recursos fijos en `oh-my-iac`.
- `Remote`/`Pull Request` como mecánica de comando (`push`/`pull`/`fetch`/PRs) — quedan como color temático en las descripciones de nivel, no como verbos.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Dashboard visual — la terminal alcanza para este alcance.
- Ejecución con tiempo real — todo síncrono y determinístico, IDs de commit derivados de la cantidad de commits existentes, nunca de `Math.random` ni de timers.
- Actualizar `gameUrl`/`gameStatus` del nodo `git` en el hub `oh-my-devops`.

## Siguiente paso

Invocar `writing-plans`, mismo patrón de 9 tareas que `oh-my-helm` (sin tarea de dashboard, ya que este MVP no tiene uno).
