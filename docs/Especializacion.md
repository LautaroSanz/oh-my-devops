---
tags: [especializacion, devops, carrera, oh-my-devops]
fecha: 2026-08-21
estado: activo
rol-objetivo: DevOps Engineer (generalista)
proyecto: "[[oh-my-devops]]"
---

# Plan de especialización en DevOps

> [!info] Qué es esto
> Mapa de competencias con dos lectores: es la **guía de estudio** que define qué aprender y en qué orden, y es la **spec del contenido** del ecosistema `oh-my-devops` — define qué profundidad tiene que cubrir cada juego y qué queda fuera de alcance. Documento vivo: se revisa al cerrar cada trimestre.

## Rol objetivo

**DevOps Engineer generalista.** Énfasis parejo entre CI/CD, contenedores, orquestación, IaC y cloud, con observabilidad y redes como soporte. Es el rol que calza con los 10 temas que el ecosistema ya cubre, y el que no exige elegir un proveedor cloud único todavía.

Anclas de certificación (con fecha objetivo, ver [Calendario](#calendario)):

| Certificación | Emisor | Fecha objetivo | Por qué esta |
|---|---|---|---|
| **HashiCorp Certified: Terraform Associate (003)** | HashiCorp | **2026-10-24** | Es la más cercana a lo que ya sé. Examen de 1h, mayormente conceptual — es la victoria temprana que valida el método. |
| **CKA — Certified Kubernetes Administrator** | CNCF / Linux Foundation | **2027-02-27** | Es la certificación que de verdad pesa en el mercado y la única 100% práctica. Ancla el semestre entero. |

---

## Escala de competencia

La escala no mide temario leído, mide **qué podés hacer sin ayuda**. Cada nivel es una afirmación verificable, no una sensación.

| Nivel | Nombre | Criterio observable |
|:---:|---|---|
| **L0** | Ajeno | No lo toqué nunca. |
| **L1** | Reconocimiento | Entiendo el vocabulario y puedo seguir un tutorial paso a paso. Si el tutorial se desvía, me trabo. |
| **L2** | Operación asistida | Ejecuto las tareas comunes con la documentación al lado. Sé qué comando buscar. **Ante una falla que no vi antes, no sé por dónde empezar.** |
| **L3** | Operación autónoma | Opero en producción sin docs para lo rutinario, y **diagnostico fallas que no vi antes** razonando sobre el modelo, no sobre memoria. |
| **L4** | Diseño | Decido arquitectura, automatizo el trabajo repetitivo de otros, y puedo enseñarlo y defender los trade-offs. |

### El techo del simulador

> [!warning] Esto es lo más importante del documento
> **Los 198 niveles del ecosistema te llevan a L2. No más.**
>
> Un simulador determinístico enseña el modelo mental y la gramática de los comandos — que es exactamente lo que hace falta para pasar de L0/L1 a L2, y lo hace mejor y más rápido que leer docs. Pero **L3 es diagnóstico bajo incertidumbre**, y eso requiere tres cosas que ningún simulador tiene: infraestructura real que falle de formas que nadie escribió a mano, consecuencias por equivocarse, y latencia.
>
> Consecuencia directa: **agregar más niveles a los juegos no sube de nivel.** Da rendimientos decrecientes después de L2. Lo que sube de L2 a L3 es operar los propios repos como infraestructura real — CI que rompe de verdad, contenedores que hay que buildear de verdad, deploys que fallan de verdad. Por eso el trabajo de meta-DevOps (SP-3) no es decoración del portfolio: es el único componente del ecosistema con techo en L3.

---

## Mapa por tema

Estado al 2026-08-21. `Juego` es el nivel al que te lleva el juego si lo completás entero; `Actual` es tu autoevaluación (la columna a mantener honesta); `Objetivo` es la meta a la fecha de la certificación ancla.

| # | Tema | Niveles | Qué enseña el juego hoy | Juego | Actual | Objetivo |
|:---:|---|:---:|---|:---:|:---:|:---:|
| 1 | **Linux & Terminal** | 17 | Shell real simulada: `ls/cd/cat/chmod/ps/kill/export/grep/find/ln`, pipes y redirección con sintaxis real, symlinks con desreferencia, permisos, procesos | L2 | _—_ | L3 |
| 2 | **Git** | 18 | Gramática real de git: `add/commit/branch/checkout/merge/rebase/reset/cherry-pick/tag/push/pull` sobre un grafo de commits determinístico | L2 | _—_ | L3 |
| 3 | **Networking** | 18 | DNS y resolución, firewall default-deny, subredes, tablas de ruta, CNAME en cadena, diagnóstico multi-salto | L2 | _—_ | L2 |
| 4 | **Docker** | 18 | `run/ps/stop/rm/logs/images/exec/inspect/build`, redes de contenedores, volúmenes, variables de entorno, publicación de puertos, stacks multi-servicio | L2 | _—_ | L3 |
| 5 | **Kubernetes** | 40 | Namespaces, pods, deployments, scaling, services, ConfigMaps/Secrets, Ingress, tier de debugging completo, Jobs, CronJobs, DaemonSets, StatefulSets, limits, probes, HPA, RBAC, NetworkPolicy | L2 | _—_ | **L3** |
| 6 | **Helm** | 18 | `install/upgrade/rollback/uninstall/list/history` con historial de revisiones, repos, values propios, dependencias de charts, hooks pre/post | L2 | _—_ | L2 |
| 7 | **CI/CD** | 17 | `trigger/status/logs/retry/approve/cancel`, stages en paralelo, artefactos entre etapas, cache, aprobaciones de dos personas, pipelines de release | L2 | _—_ | **L3** |
| 8 | **Infra as Code** | 17 | Ciclo `plan/apply/destroy`, drift y corrección, `state`, `import`, orden de dependencias, módulos, validación de variables, workspaces, bloqueo de estado | L2 | _—_ | **L3** |
| 9 | **Monitoring** | 18 | Métricas con labels, alertas con período de gracia y condiciones múltiples, ack, métricas derivadas, definición de SLO, silences con vencimiento, incidentes punta a punta | L2 | _—_ | L2 |
| 10 | **Cloud** | 17 | Instancias, storage con clases, IAM, autoescalado, optimización de costos, políticas de ciclo de vida, tags por cost center, auditoría de gastos | L2 | _—_ | L2 |

**Total: 198 niveles.** Los cuatro temas con objetivo L3 (Kubernetes, CI/CD, IaC, Docker) son los que las certificaciones ancla y el rol exigen de verdad; los otros seis a L2 son soporte suficiente.

> [!tip] Cómo llenar la columna `Actual`
> No la estimes de memoria. Para cada tema, tomá el nivel más difícil de su juego (tier `challenges` o `advanced`) e intentá resolverlo sin abrir docs ni pistas. Si lo pasás limpio, es L2. Si además podés explicar *por qué* falló lo que falló antes de arreglarlo, empezás a rozar L3.

---

## Gaps contra las certificaciones

Acá es donde el mapa deja de ser descriptivo y se vuelve un backlog. Cruce entre los dominios oficiales del examen y lo que el ecosistema cubre hoy.

### CKA — Certified Kubernetes Administrator

| Dominio | Peso | Cobertura en `oh-my-kube` | Gap concreto |
|---|:---:|:---:|---|
| Cluster Architecture, Installation & Configuration | **25%** | 🔴 casi nula | `kubeadm`, backup y restore de etcd, upgrades de cluster, gestión de nodos, CRDs y operators. RBAC (`advanced-08`) es lo único que roza el dominio. |
| Workloads & Scheduling | 15% | 🟢 alta | Falta scheduling real: taints y tolerations, node affinity/anti-affinity, topology spread. |
| Services & Networking | 20% | 🟡 media-alta | Falta CoreDNS, el modelo de CNI, Gateway API, LoadBalancer con proveedor real. |
| **Storage** | **10%** | 🔴 **nula** | **El modelo de recursos del motor no tiene `PersistentVolume`, `PersistentVolumeClaim` ni `StorageClass`.** Ausencia total, verificada en `resources.ts`. |
| Troubleshooting | **30%** | 🟢 alta | El tier `debugging` (6 niveles) + `challenges` (6) cubren bien el troubleshooting de workloads. Falta el de nodo y control plane: logs de kubelet, `crictl`, nodos `NotReady`. |

**Lectura:** el juego cubre bien el 45% del examen que es workloads + troubleshooting, y **prácticamente nada del 35% que es arquitectura de cluster + storage**. Los dos gaps son de naturaleza distinta:
- **Storage (10%)** es un gap que el juego *puede* cerrar — es un tipo de recurso más en el motor, con su ciclo de binding PVC→PV. Entra como candidato a Wave 3 de `oh-my-kube`.
- **Cluster Architecture (25%)** es un gap que el juego **no debería intentar cerrar**. `kubeadm init`, restore de etcd y upgrades no se aprenden en un simulador: se aprenden rompiendo un cluster real. Va a `kind`/`k3s` local, fuera del ecosistema.

### Terraform Associate (003)

| Objetivo oficial | Cobertura en `oh-my-iac` | Gap concreto |
|---|:---:|---|
| 1. Conceptos de IaC | 🟢 | — |
| 2. Propósito de Terraform vs otras IaC | 🟡 | Falta el contraste explícito con configuración imperativa. |
| 3. Fundamentos (providers, `init`, plugins) | 🔴 | No hay providers ni versionado de providers en el motor. |
| 4. Fuera del workflow core (`import`, `state`, `taint`) | 🟢 | `import` y `state` cubiertos; falta `taint`/`replace`. |
| 5. Módulos | 🟡 | Solo `advanced-03`. Falta module registry, inputs/outputs de módulo, versionado. |
| 6. Workflow core (`init/validate/plan/apply/destroy`) | 🟡 | `plan/apply/destroy` sólidos; faltan `init`, `validate`, `fmt`. |
| 7. Estado (backends, locking, workspaces) | 🟢 | Locking y workspaces cubiertos; falta backend remoto. |
| 8. Leer/generar/modificar configuración | 🟡 | Variables y validación cubiertos; faltan outputs, funciones, expresiones, data sources, valores `sensitive`. |
| 9. Capacidades de HCP Terraform | 🔴 | Nula. |

**Lectura:** el juego cubre el ciclo de vida y el estado, que es el corazón conceptual, pero le falta toda la superficie de *configuración* (HCL: outputs, funciones, data sources) y los dos objetivos de producto (providers, HCP). Los objetivos 3 y 9 son los más baratos de cerrar leyendo docs y los más caros de simular — van a estudio directo, no a niveles nuevos.

---

## Calendario

Fechas objetivo, no aspiracionales. Cada trimestre cierra con un entregable verificable.

### Q3 2026 — ago 21 → sep 30 · *Cimientos reales*

El trimestre de subir de L2, que es donde el simulador ya no ayuda.

- [ ] **Meta-DevOps en `oh-my-kube`** — CI con GitHub Actions (test + typecheck + build), Dockerfile multi-stage, manifiestos de k8s del propio juego. Es el primer código de infraestructura real del ecosistema. *(SP-3)*
- [ ] **Topología real del cluster** en `oh-my-kube` — corrige el bug pedagógico del enlace por nombre y hace visible el mecanismo de label selectors. *(SP-1)*
- [ ] **Cluster local con `kind`** — el gap de Cluster Architecture del CKA no se cierra jugando. Levantar, romper y restaurar un cluster real.
- [ ] Cerrar objetivos 3 y 9 de Terraform (providers, HCP) por lectura directa de docs.

### Q4 2026 — oct 1 → dic 31 · *Terraform Associate + profundidad*

- [ ] **🎯 Rendir Terraform Associate — 2026-10-24**
- [ ] Cerrar gaps de HCL en `oh-my-iac`: outputs, funciones, data sources, `sensitive` *(alimenta niveles nuevos)*
- [ ] **Storage en `oh-my-kube`** — PV/PVC/StorageClass en el motor, con ciclo de binding. Cierra el 10% del CKA que hoy es cero. *(Wave 3)*
- [ ] Profundidad pedagógica: glosario de 8 → cobertura de los 40 niveles *(SP-2)*
- [ ] Replicar meta-DevOps y topología a los 9 juegos restantes *(SP-5)*

### Q1 2027 — ene 1 → feb 27 · *CKA*

- [ ] Scheduling real: taints, tolerations, affinity — en `kind`, no en el simulador
- [ ] Troubleshooting de nodo y control plane: kubelet, `crictl`, nodos `NotReady`
- [ ] Simulacros cronometrados de CKA (es un examen práctico contra reloj; la velocidad se entrena aparte del conocimiento)
- [ ] **🎯 Rendir CKA — 2027-02-27**

---

## Qué queda explícitamente fuera

Decisiones tomadas, no olvidos:

- **Especializar en un proveedor cloud** (AWS/GCP/Azure) — el rol elegido es generalista. `oh-my-cloud` usa un CLI inventado a propósito para enseñar los conceptos sin atarlos a un proveedor. Si el mercado empuja, se revisa al cerrar Q1 2027.
- **Abrir los repos al público** — el ecosistema sigue privado por decisión explícita (ver `Roadmap.md`). Los juegos están deployados y son accesibles; el código no. Mientras siga así, el trabajo de README/LICENSE/badges es inversión para cuando se abra, no retorno inmediato.
- **Certificaciones de SRE u observabilidad** (Prometheus Certified Associate) — pertenecen al rol SRE, que no es el elegido. Monitoring se queda en L2.
- **Más niveles por el solo hecho de sumar niveles** — 198 ya pasan el punto de rendimientos decrecientes para L2. Nivel nuevo solo si cierra un gap nombrado en este documento.

---

## Mantenimiento

- **Trimestral:** revisar la columna `Actual` del mapa por tema con el método del callout, y cerrar el trimestre con lo que quedó pendiente movido o descartado explícitamente.
- **Al cerrar una certificación:** actualizar objetivos y elegir (o descartar) la siguiente ancla.
- **Regla de oro:** ningún nivel nuevo en ningún juego sin un gap nombrado acá que lo justifique. Este documento es el criterio de corte del contenido, y su trabajo principal es decir *no*.
