---
tags: [roadmap, devops, oh-my-devops]
fecha: 2026-07-10
estado: activo
proyecto: "[[oh-my-devops]]"
---

# oh-my-devops — Roadmap

> [!info] Qué es esto
> Documento vivo que trackea todas las fases del ecosistema oh-my-devops. Se actualiza en cada sesión de trabajo. Cada fase que se "destraba" pasa por su propio ciclo brainstorming → spec → plan → implementación antes de tocar código. Este archivo es el backlog maestro; las specs puntuales viven en [[Specs]].

## Visión

"oh-my-devops" es un ecosistema de herramientas interactivas (inspirado en [Oh My Git!](https://ohmygit.org/)) para aprender el camino completo de DevOps jugando. Cada tema del roadmap tiene dos componentes independientes:

- 📖 **Docs** — resumen curado en base a documentación oficial
- 🎮 **Juego** — simulador interactivo (como `oh-my-kube` para Kubernetes)

El hub (`oh-my-devops`) es la landing que conecta todo: muestra el roadmap visual completo, linkea a cada juego disponible, y aloja los resúmenes de docs.

## Objetivo doble

1. **Portfolio profesional** — mostrar profundidad técnica y de producto
2. **Recurso educativo open source** — cuando esté listo para publicarse

> [!warning] Estado actual: TODO PRIVADO
> No se publica ni se hostea públicamente hasta nueva decisión explícita del usuario.

## Fases

### Fase 0 — Hub MVP ✅ completo (2026-07-10)
- Spec: [[2026-07-10-oh-my-devops-hub-design]] · Plan: [[2026-07-10-oh-my-devops-hub-plan]]
- Landing + roadmap visual interactivo (timeline vertical, sketch SVG decorativo) + páginas `/roadmap/[tema]` prerenderizadas (10 nodos)
- Sin backend, sin auth, sin progreso de usuario
- Stack: SvelteKit + adapter-static (full prerender), paleta Catppuccin compartida con oh-my-kube
- Repo: `/home/lautaro/Documentos/GitHub/oh-my-devops`, mergeado a `master`
- Construido con subagent-driven-development: 8 tareas, cada una con revisión de spec + calidad de código
- Nota técnica: si en el futuro se repite un build flaky (`ERR_MODULE_NOT_FOUND` en postbuild), primero revisar procesos `vite dev`/`preview` huérfanos en el directorio antes de sospechar del código — es la causa raíz conocida (issue sveltejs/kit#10809)

### Fase 1 — Deploy web de oh-my-kube 🟡 código verificado, deploy pospuesto
- Verificado 2026-07-14: el build de producción (`adapter-static` + fallback SPA) ya corre como app web standalone en un navegador real, sin runtime de Tauri. El único código Tauri-específico (`saveToFile`/`loadFromFile` en `player.ts`) ya cae a `localStorage` automáticamente fuera de Tauri — guardar/cargar progreso funciona sin cambios de código
- Spec: [[2026-07-14-oh-my-kube-web-build-verification-design]] (repo `oh-my-kube`)
- Deploy público pospuesto a Fase N — el ecosistema sigue privado; cuando se decida abrir el proyecto, falta solo elegir hosting y actualizar `gameUrl`/`gameStatus` de `kubernetes` en `roadmap.ts` del hub

### Fase 2 — Docs por nodo (contenido) ✅ 10/10 completo (2026-07-15)
- Kubernetes ✅ (2026-07-14): resumen curado adaptado del glosario de `concepts.ts` en `oh-my-kube` (8 conceptos), `docsStatus: 'available'`. Spec: [[2026-07-14-oh-my-devops-docs-kubernetes-design]]
- Docker ✅ (2026-07-15): resumen curado redactado desde cero (8 conceptos), `docsStatus: 'available'`. Spec: [[2026-07-15-oh-my-devops-docs-docker-design]]
- Linux, Git, Networking, Helm, CI/CD, Infra as Code, Monitoring, Cloud ✅ (2026-07-15): resúmenes curados redactados desde cero (6-7 conceptos cada uno), `docsStatus: 'available'`. Spec: [[2026-07-15-oh-my-devops-docs-remaining-nodes-design]]
- Fase 2 completa — los 10 nodos tienen docs disponibles

### Fase 3 — oh-my-docker 🟡 MVP jugable (2026-07-16)
- Segundo juego del ecosistema. MVP end-to-end: motor de comandos (`docker run/ps/stop/rm/logs/images`), terminal xterm.js, 4 niveles básicos con objetivos declarativos — reusando el patrón de motor puro/inmutable de oh-my-kube
- Sin Tauri (solo web), sin tutorial guiado, sin logros, sin sandbox, sin guardado de progreso — quedan para una iteración posterior si hace falta
- Repo: [github.com/LautaroSanz/oh-my-docker](https://github.com/LautaroSanz/oh-my-docker) (privado). Spec: [[2026-07-16-oh-my-docker-mvp-design]] (repo `oh-my-docker`)
- Construido con subagent-driven-development: 9 tareas + revisión final de todo el branch, 0 findings Critical/Important

### Fase 4 — oh-my-pipeline (CI/CD) 🟡 MVP jugable (2026-07-16)
- Tercer juego del ecosistema. CI/CD no tiene un CLI imperativo universal como kubectl/docker, así que el loop se rediseñó: terminal + dashboard visual de stages (sin editor de pipelines todavía). Motor de comandos (`pipeline trigger/status/logs/retry/approve/cancel`), ejecución 100% síncrona y determinística, 4 niveles básicos
- Sin Tauri, sin tutorial guiado, sin logros, sin sandbox, sin guardado de progreso, sin editor de YAML — quedan para iteraciones posteriores
- Repo: [github.com/LautaroSanz/oh-my-pipeline](https://github.com/LautaroSanz/oh-my-pipeline) (privado). Spec: [[2026-07-16-oh-my-pipeline-mvp-design]] (repo `oh-my-pipeline`)
- Construido con subagent-driven-development: 10 tareas + revisión final de todo el branch, 0 findings Critical/High (1 Medium corregido en el momento: cobertura de tests de la capa de stores)

### Fase 5 — oh-my-iac (Infra as Code) 🟡 MVP jugable (2026-07-16)
- Cuarto juego del ecosistema. IaC sí tiene un CLI real y estable (patrón plan/apply/destroy de Terraform), así que vuelve al enfoque de terminal simple (sin dashboard nuevo). Motor de comandos (`iac plan/apply/destroy/state/show/import`), ejecución síncrona y determinística, 4 niveles (primer apply, drift, destroy, import)
- Sin Tauri, sin tutorial/logros/sandbox/guardado, sin editor de configuración — quedan para iteraciones posteriores
- Repo: [github.com/LautaroSanz/oh-my-iac](https://github.com/LautaroSanz/oh-my-iac) (privado). Spec: [[2026-07-16-oh-my-iac-mvp-design]] (repo `oh-my-iac`)
- Construido con subagent-driven-development: 9 tareas + revisión final, 0 findings Critical/High/Medium (3 Low anotados como seguimiento). Esta vez la capa de stores incluyó tests desde el arranque (cerrando el gap que se detectó en oh-my-pipeline)

### Fase 6 — Nodos restantes 🟡 MVP jugable (2026-07-16)
- Los 6 nodos que quedaban se resolvieron todos como juego propio (repo nuevo, patrón polyrepo) — ninguno terminó como expansión de un juego existente
- **oh-my-helm**: motor `install/upgrade/rollback/uninstall/list/history` sobre releases con historial de revisiones. Spec: [[2026-07-16-oh-my-helm-mvp-design]] (repo `oh-my-helm`)
- **oh-my-networking**: motor `net dig/ping/fw allow/fw deny/fw list` sobre hosts + firewall de puertos (default-deny)
- **oh-my-git**: motor con la grammar real de git (`add/commit/branch/checkout/merge/log`) sobre un grafo de commits determinístico (ids secuenciales, no hashes)
- **oh-my-linux**: único de los 6 sin prefijo de comando compartido — shell real simulado (`ls/cd/cat/chmod/ps/kill/export`)
- **oh-my-cloud**: motor `cloud instance/storage/iam/autoscale` inventado para el MVP (no existe un CLI real unificado de cloud, mismo criterio que ya se usó para inventar `iac`/`helm`)
- **oh-my-monitoring**: motor `mon metrics/alert/ack/logs` inventado (tampoco hay CLI real unificado de observability)
- Los 6 se construyeron en paralelo con un workflow multi-agente (spec+plan → build TDD → code review → fix), incluyendo el subagent-driven-development colapsado a "un agente ejecuta el plan completo" por proyecto para maximizar paralelismo entre repos ante una fecha límite del mismo día
- Code review encontró y corrigió 2 bugs High: lógica de merge incompleta en `oh-my-git` (faltaba el caso simétrico de "ya está al día") y un lookup vulnerable a prototype pollution en `oh-my-monitoring` (`state.metrics[name]` resolvía a miembros heredados de `Object.prototype` para nombres como `constructor`/`toString`). Resto de hallazgos quedó en Medium/Low, documentado por repo
- Hallazgo recurrente no bloqueante en los 6 repos: el contenido de niveles JSON se castea a `Level` vía `as unknown as Level` sin validación de esquema en runtime — heredado del template original de `oh-my-helm`, pendiente si se quiere endurecer
- Pendiente: crear los 6 repos en GitHub y pushear (la sesión de `gh auth` local quedó invalidada, ver nota abajo) y actualizar `gameUrl`/`gameStatus` de los 6 nodos en `roadmap.ts` del hub

### Fase N — Lanzamiento open source 🔲 pendiente
- README, CONTRIBUTING, LICENSE, screenshots, social preview image
- Decisión de dominio y hosting público
- Bloqueada hasta que el usuario decida abrir el proyecto

## Roadmap de contenidos (los 10 nodos)

| # | Tema | Docs | Juego | Niveles | Deploy |
|---|------|------|-------|:-------:|--------|
| 1 | Linux & Terminal | ✅ | ✅ `oh-my-linux` | 17 | [live](https://oh-my-linux.vercel.app) |
| 2 | Git & control de versiones | ✅ | ✅ `oh-my-git` | 18 | [live](https://oh-my-git.vercel.app) |
| 3 | Networking básico | ✅ | ✅ `oh-my-networking` | 18 | [live](https://oh-my-networking.vercel.app) |
| 4 | Docker | ✅ | ✅ `oh-my-docker` | 18 | [live](https://oh-my-docker.vercel.app) |
| 5 | Kubernetes | ✅ | ✅ `oh-my-kube` ⭐ | 40 | [live](https://oh-my-kube.vercel.app) |
| 6 | Helm / empaquetado | ✅ | ✅ `oh-my-helm` | 18 | [live](https://oh-my-helm.vercel.app) |
| 7 | CI/CD | ✅ | ✅ `oh-my-pipeline` | 17 | [live](https://oh-my-pipeline.vercel.app) |
| 8 | Infra as Code | ✅ | ✅ `oh-my-iac` | 17 | [live](https://oh-my-iac.vercel.app) |
| 9 | Monitoring/Observability | ✅ | ✅ `oh-my-monitoring` | 18 | [live](https://oh-my-monitoring.vercel.app) |
| 10 | Cloud básico | ✅ | ✅ `oh-my-cloud` | 17 | [live](https://oh-my-cloud.vercel.app) |

**198 niveles en total.** ⭐ = implementación de referencia que los demás siguen.

> [!note] Tabla corregida el 2026-08-21
> Esta tabla decía "🔲 Futuro" en 9 de los 10 juegos mucho después de que estuvieran
> construidos y deployados. Las fases de abajo sí estaban al día — el resumen no.

### Fase 7 — Portfolio y especialización 🟡 en curso (2026-08-21)

Cambio de foco: el ecosistema pasa de "construir los 10 juegos" a "profundizarlos y encuadrarlos en un plan de carrera". Arranca con `oh-my-kube` como flagship, para usarlo de plantilla probada antes de replicar a los otros 9.

- **Rol objetivo definido:** DevOps Engineer generalista, con Terraform Associate (2026-10-24) y CKA (2027-02-27) como anclas con fecha. Ver [[Especializacion]]
- **SP-0 ✅ Mapa de competencias** — `docs/Especializacion.md`. Escala L0-L4 con criterios observables, los 10 temas mapeados, y el cruce contra los dominios oficiales de CKA y Terraform Associate. Hallazgo central: **el simulador tiene techo en L2**; agregar niveles da rendimientos decrecientes y lo que sube a L3 es operar los propios repos como infraestructura real
- **SP-1 ✅ Topología del cluster** (`oh-my-kube`) — nueva vista por defecto: grafo SVG derivado del estado. Corrige un **bug pedagógico**: `ClusterViewSketch` enlazaba Deployment→Pod por prefijo de nombre, que dibuja la flecha incluso con el selector mal. Ahora toda arista sale del mecanismo real (label selectors) y un selector desalineado se ve como una arista punteada roja. Módulo puro `lib/view/topology.ts` con 22 tests; suma los 8 tipos de recurso que la vista anterior no dibujaba
- **SP-2 ✅ Profundidad pedagógica** (`oh-my-kube`) — glosario de 8 → 24 conceptos. Los 25 niveles de `debugging`/`challenges`/`advanced` no tenían ningún respaldo conceptual; ahora cada tier introduce conceptos, con un test que guarda la cobertura
- **SP-3 ✅ Meta-DevOps** (`oh-my-kube`) — CI con GitHub Actions (typecheck, tests, build, verificación de build no vacío, build de imagen + smoke test HTTP), Dockerfile multi-stage y manifiestos de k8s del propio juego. **Verificado con Docker corriendo (2026-08-21):** imagen de **20,7 MB**, corre como usuario `nginx` sin root con rootfs read-only, `/healthz` responde, el fallback SPA devuelve 200 en ruta desconocida, y un asset faltante bajo `_app/immutable` devuelve 404 en vez de caer al index — sin ese bloque de nginx, un JS faltante devolvería HTML con 200 y la app rompería de forma incomprensible
- **SP-4 ✅ Documentación** (`oh-my-kube`) — el README era el template default de Tauri, 7 líneas de boilerplate. Reemplazado por uno real + `docs/arquitectura.md` con el diseño del motor, cómo agregar un recurso, y las limitaciones conocidas declaradas
- **SP-5 🟡 Replicar a los 9 restantes** — en curso (2026-08-21), un agente autónomo por repo en paralelo. Hallazgo previo: **ninguno de los 9 heredó el bug de enlace-por-nombre**, porque ninguno tiene vista de grafo — 8 de 9 son solo terminal (la excepción es `oh-my-pipeline` con `StagePanel`). Así que para ellos no es corregir un bug sino construir la primera visualización de dominio.

  Cada repo recibe la estructura de grafo propia de su dominio, no el layout en capas de kube — forzar los diez al mismo molde sería el pensamiento-plantilla que hay que evitar:

  | Repo | Estructura | Mecanismo que genera las aristas |
  |---|---|---|
  | `git` | DAG de commits | `parent`; las refs (ramas, tags, HEAD) son punteros, no nodos |
  | `iac` | DAG de dependencias | `dependsOn`, agrupado por módulo, coloreado por drift |
  | `pipeline` | DAG de stages | `dependsOn` + aristas de artefacto (`producesArtifact`→`requiresArtifacts`) |
  | `networking` | Diagrama de red | subredes como contenedores, rutas direccionales, cadenas de CNAME |
  | `docker` | Grafo de objetos | `image`, `networks[]`, `mounts[].volume`, puertos publicados |
  | `linux` | Árbol de filesystem | jerarquía derivada del path + symlinks como arista que la atraviesa |
  | `monitoring` | Cadena de observabilidad | `alert.metric` / `slo.metric` (una alerta que apunta a una métrica inexistente nunca dispara) |
  | `helm` | Procedencia + timeline | repo→chart→release, más la escalera de revisiones (un rollback crea revisión, no borra) |
  | `cloud` | Inventario con costo | agrupado por zona, costo derivado del motor, IAM con precedencia de deny |

> [!warning] Decisión pendiente del usuario
> El mapa de competencias **no se publicó** como página del hub. El hub es público y el documento incluye una autoevaluación de gaps propios — publicarlo es una decisión que corresponde al usuario, no un default.

## Decisiones registradas

- [[Especializacion]] — rol objetivo (DevOps Engineer generalista), escala de competencia L0-L4, anclas de certificación con fecha, y el criterio de corte del contenido: ningún nivel nuevo sin un gap nombrado
- [[2026-07-10-naming-y-estructura]] — naming "oh-my-devops", estructura polyrepo + hub, vault dedicada, cada nodo con docs y juego independientes

## Cómo seguimos

Cada vez que retomamos este proyecto:
1. Revisar este `Roadmap.md` y el estado de cada fase
2. Elegir la próxima fase a destrabar
3. Correr el flujo brainstorming → spec → writing-plans → implementación para ESA fase puntual
4. Actualizar el estado acá antes de cerrar la sesión
