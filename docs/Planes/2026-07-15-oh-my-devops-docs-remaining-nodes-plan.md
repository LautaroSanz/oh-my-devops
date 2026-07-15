# oh-my-devops Docs Remaining Fase 2 Nodes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Tasks 1-8 all modify the same two files (`src/lib/content/roadmap.ts`, `src/lib/content/roadmap.test.ts`) and MUST run sequentially, never in parallel.**

**Goal:** Mark all 8 remaining nodes (`linux`, `git`, `networking`, `helm`, `cicd`, `iac`, `monitoring`, `cloud`) as `docsStatus: 'available'` with curated content, completing Fase 2 at 10/10.

**Architecture:** Pure data changes in the already-implemented Fase 0 hub. No new components, no markdown pipeline, no render changes — the `docs-content` class with `white-space: pre-line` already exists from the Kubernetes iteration.

**Tech Stack:** SvelteKit 2, Svelte 5, TypeScript, Vitest.

**Reference spec:** `docs/Specs/2026-07-15-oh-my-devops-docs-remaining-nodes-design.md`

## Global Constraints

- `docsContent` stays a plain `string` on every node — no markdown pipeline, no structured per-section data model.
- Content for each node must be the exact text from the spec, verbatim — no paraphrasing, no added/dropped concepts.
- `gameStatus` stays `'coming-soon'` on all 8 nodes — no Fase 3+ work in this plan.
- Each task adds exactly one test per node: `docsStatus === 'available'` and `docsContent` truthy — same style as the existing kubernetes/docker tests.
- No render/CSS changes anywhere in this plan (done in the Kubernetes iteration).

---

## Task 1: Add Linux docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the existing `'docker has docs available with non-empty content'` block, before the closing `})` of the `describe` block:

```ts
  it('linux has docs available with non-empty content', () => {
    const node = getNodeById('linux')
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

- [ ] **Step 3: Update the `linux` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'linux', title: 'Linux & Terminal', order: 1, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'linux',
    title: 'Linux & Terminal',
    order: 1,
    docsStatus: 'available',
    docsContent: `Linux es el sistema operativo que corre la gran mayoría de servidores, contenedores y pipelines de CI/CD del mundo. La terminal es la forma de controlarlo escribiendo comandos en vez de hacer clicks — más rápida, más precisa, y la única forma de operar máquinas remotas sin interfaz gráfica. Estos son los conceptos clave para entenderlo:

Shell: La shell es el programa que lee los comandos que escribís en la terminal y se los pasa al sistema operativo (por ejemplo bash o zsh). Es el intérprete entre vos y el sistema — sin ella, la terminal sería solo una ventana vacía.

Filesystem: En Linux todo vive en un único árbol de carpetas que arranca en "/" (la raíz), sin letras de unidad como en Windows. Una ruta puede ser absoluta (empieza en "/", siempre apunta al mismo lugar) o relativa (parte de donde estás parado).

Permisos: Cada archivo tiene tres niveles de permiso (leer, escribir, ejecutar) para tres grupos (dueño, grupo, resto). Comandos como chmod cambian qué se puede hacer con un archivo, y chown cambia quién es el dueño.

Proceso: Un proceso es un programa corriendo en memoria, con su propio identificador (PID). Podés listarlos, matarlos o mandarlos a segundo plano — todo lo que corre en la máquina es un proceso.

Pipes y redirección: Un pipe conecta la salida de un comando con la entrada del siguiente, para encadenar herramientas simples en vez de escribir un programa grande. La redirección manda esa salida a un archivo en vez de a la pantalla.

Variables de entorno: Son valores (rutas, configuración, credenciales) disponibles para cualquier programa que corra en esa sesión, sin tener que pasarlos como argumento cada vez.

Gestor de paquetes: Instala, actualiza y borra software junto con todas sus dependencias, resolviendo conflictos de versiones automáticamente. apt, yum y pacman son ejemplos según la distribución.`,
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
git commit -m "feat: add curated Linux & Terminal docs content to roadmap data"
```

---

## Task 2: Add Git docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the `'linux has docs available with non-empty content'` block added in Task 1, before the closing `})` of the `describe` block:

```ts
  it('git has docs available with non-empty content', () => {
    const node = getNodeById('git')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion.

- [ ] **Step 3: Update the `git` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'git', title: 'Git & control de versiones', order: 2, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'git',
    title: 'Git & control de versiones',
    order: 2,
    docsStatus: 'available',
    docsContent: `Git es el sistema de control de versiones que registra el historial completo de cambios de un proyecto, permite que varias personas trabajen en paralelo sin pisarse, y es la base de prácticamente todo flujo de trabajo de desarrollo moderno. Estos son los conceptos clave para entenderlo:

Repositorio: Un repositorio es la carpeta de tu proyecto más todo su historial de cambios guardado por Git. Podés tenerlo solo en tu máquina (local) o también en un servidor compartido (remoto).

Commit: Un commit es una "foto" de cómo estaba el proyecto en un momento dado, con un mensaje que explica qué cambió y por qué. Podés volver a cualquier commit anterior en cualquier momento.

Branch: Una rama es una línea de desarrollo independiente que parte de un punto del historial. Te deja probar cambios o trabajar en una funcionalidad sin afectar el código principal hasta que esté lista.

Merge: Un merge junta los cambios de dos ramas en una sola. Si ambas ramas tocaron las mismas líneas de forma distinta, Git pide que resuelvas ese conflicto a mano.

Staging area: Antes de hacer un commit, elegís qué cambios entran en él con git add — esa selección es el staging area. Te permite armar commits prolijos en vez de meter todos los cambios pendientes de una.

Remote: Un remoto es una copia del repositorio que vive en otro lugar, normalmente un servidor como GitHub. push sube tus commits locales al remoto; pull trae los commits que otros subieron.

Pull Request: Una Pull Request es una propuesta formal de traer los cambios de una rama a otra, pensada para que el equipo la revise y discuta antes de aceptarla.`,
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
git commit -m "feat: add curated Git docs content to roadmap data"
```

---

## Task 3: Add Networking docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the `'git has docs available with non-empty content'` block added in Task 2, before the closing `})` of the `describe` block:

```ts
  it('networking has docs available with non-empty content', () => {
    const node = getNodeById('networking')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion.

- [ ] **Step 3: Update the `networking` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'networking', title: 'Networking básico', order: 3, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'networking',
    title: 'Networking básico',
    order: 3,
    docsStatus: 'available',
    docsContent: `Entender cómo se comunican las computadoras en una red es la base de casi todo en DevOps: desde por qué un contenedor no puede hablar con otro, hasta por qué un sitio no carga. Estos son los conceptos clave para entenderlo:

Dirección IP: Es el número único que identifica a un dispositivo dentro de una red, algo así como una dirección postal.

DNS: Traduce nombres fáciles de recordar (como google.com) a la dirección IP real de ese servidor. Es la "agenda de contactos" de internet.

Puerto: Identifica, dentro de una misma máquina, a qué servicio en particular va dirigido el tráfico de red (por ejemplo, el 80 para HTTP). Una IP te lleva a la máquina correcta; el puerto te lleva al programa correcto.

Protocolo (TCP/UDP): Define cómo se empaqueta y entrega la información. TCP confirma que cada paquete llegó bien y en orden; UDP no confirma nada, pero es más rápido.

HTTP/HTTPS: HTTP es el protocolo con el que un navegador le pide contenido a un servidor web. HTTPS es lo mismo, pero encriptado, para que nadie en el medio pueda leer o modificar lo que viaja.

Firewall: Es un filtro que decide qué tráfico de red puede entrar o salir de una máquina o red, según reglas definidas de antemano.

Load Balancer: Reparte el tráfico entrante entre varios servidores que hacen lo mismo, para que ninguno se sature y la app siga funcionando si uno se cae.`,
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
git commit -m "feat: add curated Networking docs content to roadmap data"
```

---

## Task 4: Add Helm docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the `'networking has docs available with non-empty content'` block added in Task 3, before the closing `})` of the `describe` block:

```ts
  it('helm has docs available with non-empty content', () => {
    const node = getNodeById('helm')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion.

- [ ] **Step 3: Update the `helm` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'helm', title: 'Helm / empaquetado', order: 6, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'helm',
    title: 'Helm / empaquetado',
    order: 6,
    docsStatus: 'available',
    docsContent: `A medida que una aplicación en Kubernetes crece, sus archivos de configuración se multiplican y se vuelven tediosos de mantener a mano. Helm es el gestor de paquetes de Kubernetes: empaqueta todos esos archivos en una unidad reusable e instalable con un solo comando. Estos son los conceptos clave para entenderlo:

Chart: Es un paquete de Helm — una carpeta con todos los archivos de configuración necesarios para instalar una aplicación completa. El equivalente a un paquete de apt o npm, pero para Kubernetes.

Release: Es una instancia de un Chart ya instalada en un cluster, con un nombre propio. Podés instalar el mismo Chart varias veces y cada instalación es una Release independiente.

Values: Son los parámetros configurables de un Chart (por ejemplo, cuántas réplicas correr). Te dejan reusar el mismo Chart en distintos contextos sin tocar sus archivos internos.

Template: Los archivos de un Chart no son YAML fijo, sino plantillas con espacios donde se insertan los Values al momento de instalar.

Repository: Un lugar donde se publican y comparten Charts, para instalarlos por nombre en vez de escribirlos desde cero. El equivalente de Docker Hub, pero para Charts.

Rollback: Helm guarda el historial de cada Release, así que si una actualización sale mal podés volver a la versión anterior con un solo comando.`,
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
git commit -m "feat: add curated Helm docs content to roadmap data"
```

---

## Task 5: Add CI/CD docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the `'helm has docs available with non-empty content'` block added in Task 4, before the closing `})` of the `describe` block:

```ts
  it('cicd has docs available with non-empty content', () => {
    const node = getNodeById('cicd')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion.

- [ ] **Step 3: Update the `cicd` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'cicd', title: 'CI/CD', order: 7, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'cicd',
    title: 'CI/CD',
    order: 7,
    docsStatus: 'available',
    docsContent: `CI/CD es la práctica de automatizar todo el camino que recorre un cambio de código, desde que se sube hasta que llega a producción, para detectar errores rápido y desplegar con confianza. Estos son los conceptos clave para entenderlo:

Integración Continua (CI): Es la práctica de correr automáticamente tests y validaciones cada vez que alguien sube un cambio de código, para detectar errores apenas aparecen.

Entrega/Despliegue Continuo (CD): Automatiza el paso de un cambio ya validado hacia un entorno. "Entrega" suele dejar el último paso a producción en manos de una persona; "Despliegue" continuo lo automatiza también.

Pipeline: Es la secuencia de pasos automatizados que atraviesa un cambio de código: compilar, testear, empaquetar, desplegar. Se define en un archivo versionado junto con el código.

Stage: Cada pipeline se divide en etapas — build, test, deploy — que corren en orden, y donde cada una solo arranca si la anterior terminó bien.

Runner/Agente: Es la máquina, contenedor o proceso que realmente ejecuta los pasos del pipeline.

Artifact: Es el resultado empaquetado de un pipeline — un binario, una imagen, un build listo — que se guarda para no reconstruirlo en cada etapa siguiente.`,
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
git commit -m "feat: add curated CI/CD docs content to roadmap data"
```

---

## Task 6: Add Infra as Code docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the `'cicd has docs available with non-empty content'` block added in Task 5, before the closing `})` of the `describe` block:

```ts
  it('iac has docs available with non-empty content', () => {
    const node = getNodeById('iac')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion.

- [ ] **Step 3: Update the `iac` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'iac', title: 'Infra as Code', order: 8, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'iac',
    title: 'Infra as Code',
    order: 8,
    docsStatus: 'available',
    docsContent: `Infraestructura como Código es describir servidores, redes y demás recursos en archivos de configuración versionables, en vez de crearlos a mano haciendo clicks en una consola. Estos son los conceptos clave para entenderlo:

Declarativo vs. imperativo: Un enfoque imperativo describe los pasos para llegar a un resultado; uno declarativo describe el resultado final deseado y la herramienta decide cómo llegar ahí. La mayoría de las herramientas de IaC son declarativas.

Estado: Es el registro de qué recursos existen realmente y con qué configuración. Le permite a la herramienta comparar "lo que pedí" contra "lo que hay" y saber qué cambiar.

Provider: Es el plugin que le permite a la herramienta de IaC hablar con una plataforma específica (AWS, Google Cloud, Kubernetes).

Plan y Apply: Antes de modificar nada, la herramienta genera un plan que muestra exactamente qué va a crear, cambiar o borrar. Apply ejecuta ese plan.

Módulo: Empaqueta un grupo de recursos relacionados como una unidad reusable con sus propios parámetros.

Drift: Ocurre cuando la infraestructura real se modificó por fuera de la herramienta de IaC. Detectarlo es clave para que el archivo de configuración siga siendo la fuente de verdad real.`,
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
git commit -m "feat: add curated Infra as Code docs content to roadmap data"
```

---

## Task 7: Add Monitoring/Observability docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the `'iac has docs available with non-empty content'` block added in Task 6, before the closing `})` of the `describe` block:

```ts
  it('monitoring has docs available with non-empty content', () => {
    const node = getNodeById('monitoring')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion.

- [ ] **Step 3: Update the `monitoring` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'monitoring', title: 'Monitoring / Observability', order: 9, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'monitoring',
    title: 'Monitoring / Observability',
    order: 9,
    docsStatus: 'available',
    docsContent: `Monitoring y observability son las prácticas que permiten saber qué está pasando dentro de un sistema en producción — no solo si está "arriba" o "abajo", sino por qué se comporta como se comporta cuando algo sale mal. Estos son los conceptos clave para entenderlo:

Métrica: Un número medido a lo largo del tiempo — uso de CPU, requests por segundo, tiempo de respuesta. Sirve para ver tendencias y detectar cuándo algo se sale de lo normal.

Log: Un registro de eventos discretos que fue emitiendo la aplicación. Es el detalle fino al que recurrís cuando una métrica te dice que algo anda mal, pero no te dice qué.

Trace: Sigue el recorrido completo de una sola request a través de todos los servicios que tocó. Esencial en sistemas con muchos microservicios.

Alerta: Dispara una notificación automática cuando una métrica cruza un umbral definido, en vez de tener que estar mirando activamente.

Dashboard: Una pantalla que agrupa varias métricas relacionadas en un solo lugar, normalmente como gráficos.

SLA/SLO: Un SLO es un objetivo interno de qué tan bien tiene que funcionar un sistema. Un SLA es ese mismo compromiso, pero pactado formalmente con un cliente.`,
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
git commit -m "feat: add curated Monitoring/Observability docs content to roadmap data"
```

---

## Task 8: Add Cloud docs content

**Files:**
- Modify: `src/lib/content/roadmap.ts`
- Modify: `src/lib/content/roadmap.test.ts`

- [ ] **Step 1: Add the failing-first test**

In `src/lib/content/roadmap.test.ts`, add a new `it` block right after the `'monitoring has docs available with non-empty content'` block added in Task 7, before the closing `})` of the `describe` block:

```ts
  it('cloud has docs available with non-empty content', () => {
    const node = getNodeById('cloud')
    expect(node?.docsStatus).toBe('available')
    expect(node?.docsContent).toBeTruthy()
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: FAIL on the new assertion.

- [ ] **Step 3: Update the `cloud` node data**

In `src/lib/content/roadmap.ts`, find this exact line:

```ts
  { id: 'cloud', title: 'Cloud básico', order: 10, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
```

Replace it with:

```ts
  {
    id: 'cloud',
    title: 'Cloud básico',
    order: 10,
    docsStatus: 'available',
    docsContent: `La nube es alquilar cómputo, almacenamiento y otros servicios de infraestructura bajo demanda a un proveedor, en vez de comprar y mantener servidores propios. Estos son los conceptos clave para entenderlo:

Región y zona de disponibilidad: Una región es una ubicación geográfica del proveedor. Cada región se divide en zonas de disponibilidad — centros de datos físicamente separados — para que si uno falla, los demás sigan funcionando.

Instancia de cómputo: Una máquina virtual que alquilás por tiempo de uso, con la capacidad de CPU y memoria que elijas.

Almacenamiento: Guarda datos por fuera de una instancia específica, para que sobrevivan aunque la instancia se borre. Existen variantes: bloques, objetos, o bases de datos gestionadas.

Servicio gestionado: Una pieza de infraestructura que el proveedor opera, actualiza y escala por vos, a cambio de menos control fino sobre su configuración interna.

IAM: Controla quién puede hacer qué sobre qué recursos de la cuenta de nube. La base de la seguridad en la nube.

Autoescalado: Agrega o quita instancias automáticamente según la demanda real, en vez de dejar capacidad fija reservada todo el tiempo.`,
    gameStatus: 'coming-soon',
  },
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm test
```

Expected: PASS — all 18 tests green (10 pre-existing + 8 new node tests).

- [ ] **Step 5: Commit**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git add src/lib/content/roadmap.ts src/lib/content/roadmap.test.ts
git commit -m "feat: add curated Cloud docs content to roadmap data"
```

---

## Task 9: Full verification pass and roadmap tracker update

**Files:**
- Modify: `docs/Roadmap.md`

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

Expected: all tests pass — 18 total (10 pre-existing + 8 new node-docs assertions from Tasks 1-8).

- [ ] **Step 3: Full static build**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
pnpm build
```

Expected: build succeeds. `adapter-static`'s default `trailingSlash: 'never'` produces flat files, e.g. `build/roadmap/linux.html`, not `build/roadmap/linux/index.html` — this is the existing, correct pattern (same as `kubernetes.html` and `docker.html`).

Verify each of the 8 nodes' content is prerendered:

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
for pair in "linux:Shell: La shell" "git:Repositorio: Un repositorio" "networking:Dirección IP" "helm:Chart: Es un paquete" "cicd:Integración Continua" "iac:Declarativo vs" "monitoring:Métrica: Un número" "cloud:Región y zona"; do
  id="${pair%%:*}"
  needle="${pair#*:}"
  if grep -q "$needle" "build/roadmap/${id}.html"; then
    echo "OK: $id prerendered"
  else
    echo "FAIL: $id missing expected content"
  fi
done
```

Expected output: `OK: <id> prerendered` for all 8 ids, no `FAIL` lines.

- [ ] **Step 4: Update the roadmap tracker**

In `docs/Roadmap.md`, update the Fase 2 section (currently reading `🟡 2/10 (Kubernetes, Docker listos)`) to reflect 10/10 done:

```markdown
### Fase 2 — Docs por nodo (contenido) ✅ 10/10 completo (2026-07-15)
- Kubernetes ✅ (2026-07-14): resumen curado adaptado del glosario de `concepts.ts` en `oh-my-kube` (8 conceptos), `docsStatus: 'available'`. Spec: [[2026-07-14-oh-my-devops-docs-kubernetes-design]]
- Docker ✅ (2026-07-15): resumen curado redactado desde cero (8 conceptos), `docsStatus: 'available'`. Spec: [[2026-07-15-oh-my-devops-docs-docker-design]]
- Linux, Git, Networking, Helm, CI/CD, Infra as Code, Monitoring, Cloud ✅ (2026-07-15): resúmenes curados redactados desde cero (6-7 conceptos cada uno), `docsStatus: 'available'`. Spec: [[2026-07-15-oh-my-devops-docs-remaining-nodes-design]]
- Fase 2 completa — los 10 nodos tienen docs disponibles
```

Also update the full content table further down in the same file. Replace the entire table:

```markdown
| # | Tema | Docs | Juego |
|---|------|------|-------|
| 1 | Linux & Terminal | 🔲 Por escribir | 🔲 Futuro |
| 2 | Git & control de versiones | 🔲 Por escribir | 🔲 Futuro |
| 3 | Networking básico | 🔲 Por escribir | 🔲 Futuro |
| 4 | Docker | ✅ Listo | 🔲 Futuro (`oh-my-docker`) |
| 5 | Kubernetes | ✅ Listo | ✅ `oh-my-kube` |
| 6 | Helm / empaquetado | 🔲 Por escribir | 🔲 Futuro |
| 7 | CI/CD | 🔲 Por escribir | 🔲 Futuro (`oh-my-pipeline`) |
| 8 | Infra as Code | 🔲 Por escribir | 🔲 Futuro (`oh-my-iac`) |
| 9 | Monitoring/Observability | 🔲 Por escribir | 🔲 Futuro |
| 10 | Cloud básico | 🔲 Por escribir | 🔲 Futuro |
```

with:

```markdown
| # | Tema | Docs | Juego |
|---|------|------|-------|
| 1 | Linux & Terminal | ✅ Listo | 🔲 Futuro |
| 2 | Git & control de versiones | ✅ Listo | 🔲 Futuro |
| 3 | Networking básico | ✅ Listo | 🔲 Futuro |
| 4 | Docker | ✅ Listo | 🔲 Futuro (`oh-my-docker`) |
| 5 | Kubernetes | ✅ Listo | ✅ `oh-my-kube` |
| 6 | Helm / empaquetado | ✅ Listo | 🔲 Futuro |
| 7 | CI/CD | ✅ Listo | 🔲 Futuro (`oh-my-pipeline`) |
| 8 | Infra as Code | ✅ Listo | 🔲 Futuro (`oh-my-iac`) |
| 9 | Monitoring/Observability | ✅ Listo | 🔲 Futuro |
| 10 | Cloud básico | ✅ Listo | 🔲 Futuro |
```

- [ ] **Step 5: Commit the tracker update**

```bash
cd /home/lautaro/Documentos/GitHub/oh-my-devops
git add docs/Roadmap.md
git commit -m "docs: mark Fase 2 as 10/10 complete in roadmap tracker"
```

---

## Out of scope (confirmed in spec, not implemented here)

- Any Fase 3+ work (games per node: `oh-my-docker`, `oh-my-pipeline`, `oh-my-iac`, etc.) — no `gameUrl`/`gameStatus` changes for any node.
- No markdown pipeline or structured (per-section) data model.
- No render/CSS changes — already done in the Kubernetes iteration.
