---
tags: [spec, oh-my-linux, mvp, fase-6]
fecha: 2026-07-16
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-linux — MVP (Fase 6 de oh-my-devops)

> [!info] Contexto
> Sexto juego del ecosistema oh-my-devops (ver `docs/Roadmap.md` en el repo `oh-my-devops`, Fase 6 — nodo `linux`). Brainstormeado y aprobado el 2026-07-16. A diferencia de los 5 juegos anteriores (`oh-my-kube`, `oh-my-docker`, `oh-my-pipeline`, `oh-my-iac`, `oh-my-helm`), este nodo no tiene un CLI propio con un verbo prefijo compartido (`kubectl`, `docker`, `pipeline`, `iac`, `helm`) — el "CLI" a simular es la shell de Linux misma. Los verbos jugables son directamente comandos reales (`ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export`), sin wrapper. La arquitectura de motor puro/inmutable + terminal xterm.js se reutiliza sin cambios; sólo cambia el parser (sin verbo raíz que filtrar) y el modelo de estado (sistema de archivos + procesos + variables de entorno en vez de un único recurso de dominio).

## Resumen

MVP walking-skeleton: motor de comandos de shell (`ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export`) sobre un estado inmutable compuesto por un árbol de sistema de archivos, un directorio de trabajo actual, una tabla de procesos fija y un mapa de variables de entorno. 4 niveles cubren un subconjunto de los conceptos curados en el nodo `linux` del hub (`docs/Roadmap.md`/`roadmap.ts` de `oh-my-devops`): navegación de filesystem, permisos, procesos y variables de entorno. Pipes, redirección (`|`, `>`, `>>`) y gestión de paquetes quedan como color temático en las descripciones de nivel (no se mecanizan como verbos), igual criterio que dejó `Repository` fuera de `oh-my-helm` y `Provider`/`Módulo` fuera de `oh-my-iac`.

## Decisiones tomadas

1. **Repo nuevo** `oh-my-linux`, mismo patrón polyrepo. Sin Tauri, sin persistencia, sin tutorial/logros/sandbox.
2. **Interacción:** terminal con shell simulada únicamente — sin dashboard visual nuevo, sin editor de archivos.
3. **Grammar de comandos:** 7 verbos, **sin prefijo compartido** (a diferencia de todos los juegos anteriores) — `ls`, `cd <dir>`, `cat <file>`, `chmod <mode> <file>`, `ps`, `kill <pid>`, `export <VAR>=<value>`. El parser reconoce el primer token como el verbo directamente, no como un subcomando de un CLI raíz.
4. **Fidelidad al comportamiento real de la shell:** los verbos que mutan estado sin ser el propósito de "consulta" del comando (`cd`, `chmod`, `kill`, `export`) no imprimen nada en éxito — igual que bash/coreutils reales ("el silencio es dorado"). Sólo `ls`, `cat` y `ps` producen salida visible, porque esa es su función. Los mensajes de error imitan la redacción real de coreutils/bash (`No such file or directory`, `Permission denied`, `Not a directory`, `invalid mode`, `No such process`) para reforzar la transferencia de aprendizaje hacia una terminal real.
5. **Ejecución determinística y síncrona** — mismo criterio que los 5 juegos anteriores: sin timers, sin `Math.random`.
6. **4 niveles:** navegación + listado para encontrar un archivo, arreglo de permisos + lectura, diagnóstico + terminación de un proceso, configuración de una variable de entorno requerida.
7. **Sin modelo de usuarios/grupos.** El chequeo de permisos de lectura en `cat` sólo evalúa el bit de lectura del *owner* (primer carácter de la cadena de permisos) — no hay concepto de usuario actual distinto del propietario implícito. Simplificación consciente para mantener el motor determinístico sin agregar una dimensión de estado (usuario logueado) que ningún nivel necesita.

## Arquitectura

### Stack

Idéntico a `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`: SvelteKit 2 + Svelte 5 + TypeScript + Vitest, `adapter-static` con `fallback: 'index.html'` (sin Tauri), paleta Catppuccin Mocha.

### Modelo de estado

```ts
// src/lib/engine/filesystem.ts
export type EntryType = 'file' | 'dir'

export interface FileSystemEntry {
  type: EntryType
  permissions: string          // "rw-r--r--" — 9 caracteres: owner/group/other, sin el char de tipo inicial
  content?: string             // sólo en archivos
}

export type ProcessStatus = 'running' | 'killed'

export interface ProcessEntry {
  name: string
  status: ProcessStatus
}

export interface LinuxState {
  filesystem: Record<string, FileSystemEntry>   // path absoluto -> entrada; "/" es la raíz, siempre presente
  cwd: string                                    // directorio de trabajo actual, path absoluto
  processes: Record<string, ProcessEntry>        // pid (como string) -> entrada; tabla fija, no se crean procesos nuevos
  env: Record<string, string>                    // variable -> valor
}
```

El árbol de archivos es un mapa plano `path -> entry` (no una estructura de nodos anidados) — mismo criterio que el mapa `type.name -> ResourceState` de `oh-my-iac`: más simple de serializar en JSON de nivel, más simple de testear, sin perder expresividad para este alcance. La jerarquía se deriva calculando el "padre" de un path (todo lo anterior a la última `/`), no se navega por referencias.

La tabla de procesos es **fija por nivel** — no hay comando para crear procesos nuevos, sólo para matarlos. Esto es intencional: el nodo `linux` del hub cubre "gestión de procesos" como diagnóstico/control, no como orquestación de nuevos procesos.

### Parser y dispatcher

```ts
// src/lib/engine/filesystem.ts (continuación)
export type LinuxVerb = 'ls' | 'cd' | 'cat' | 'chmod' | 'ps' | 'kill' | 'export'

export interface ParsedCommand {
  verb: LinuxVerb
  path?: string        // cd (destino), cat (archivo a leer), chmod (archivo objetivo)
  mode?: string         // chmod — modo octal como string, ej. "644"
  pid?: number          // kill — undefined si el token no era un entero
  varName?: string      // export — nombre de la variable
  varValue?: string     // export — valor asignado
}

export interface CommandResult {
  state: LinuxState
  output: string
  error?: boolean
  clear?: boolean
}
```

A diferencia de los 5 juegos anteriores, `parseCommand` **no valida un verbo raíz** (`helm`, `iac`, `kubectl`, `docker`, `pipeline`) antes de mirar el subcomando — el primer token *es* el verbo. Si el primer token no es uno de los 7 verbos conocidos, devuelve `null` (la terminal lo trata como `command not found`, igual que una shell real).

Reglas de negocio por verbo (todas devuelven un `LinuxState` nuevo, nunca mutan el original):

- **`ls`** (sin argumentos): lista las entradas cuyo path padre es `cwd`, ordenadas alfabéticamente, con permisos y nombre (`/` de sufijo para directorios). Directorio vacío → salida vacía (nunca error).
- **`cd <dir>`**: resuelve `<dir>` contra `cwd` (soporta paths absolutos, relativos, `.` y `..`, sin clamping por debajo de la raíz salvo quedarse en `/`). Error `No such file or directory` si el path resuelto no existe en `filesystem`. Error `Not a directory` si existe pero es un archivo. Error `missing operand` si no se pasó argumento. Éxito: actualiza `cwd`, sin salida.
- **`cat <file>`**: resuelve `<file>` igual que `cd`. Error `No such file or directory` si no existe. Error `Is a directory` si la entrada es un directorio. Error `Permission denied` si el bit de lectura del owner (primer carácter de `permissions`) no es `r`. Éxito: imprime `content` (o cadena vacía si no tiene).
- **`chmod <mode> <file>`**: valida que `<mode>` sea exactamente 3 dígitos octales (`0`-`7`); si no, error `invalid mode`. Resuelve `<file>`; error `No such file or directory` si no existe. Éxito: convierte cada dígito a su tripleta `rwx` (tabla estándar: `0`→`---`, `1`→`--x`, `2`→`-w-`, `3`→`-wx`, `4`→`r--`, `5`→`r-x`, `6`→`rw-`, `7`→`rwx`) y reemplaza `permissions` en una copia de la entrada. Sin salida en éxito.
- **`ps`** (sin argumentos): lista todos los procesos (`pid`, `name`, `status`) sin filtrar por estado — así el jugador puede confirmar con `ps` que un proceso quedó `killed` después de matarlo. Tabla vacía → `No processes running.` (nunca error).
- **`kill <pid>`**: error `missing pid operand` si no se pasó un entero válido. Error `No such process` si el pid no existe en `processes`. Error `already terminated` si el proceso ya está `killed`. Éxito: marca `status: 'killed'`, sin salida.
- **`export <VAR>=<value>`**: parsea el primer token restante buscando el primer `=`; todo lo anterior es el nombre, todo lo posterior (incluyendo más `=` si los hubiera) es el valor. Error `usage: export VAR=value` si falta el token completo o no contiene `=`. Éxito: agrega/reemplaza la entrada en `env`, sin salida.

### Terminal

Mismo wiring de `oh-my-kube`/`oh-my-docker`/`oh-my-pipeline`/`oh-my-iac`/`oh-my-helm`, sin cambios estructurales — sólo cambia el banner, el import de `executeCommand`, y el hecho de que un comando no reconocido (`command not found`) es ahora la respuesta a **cualquier** primer token que no sea uno de los 7 verbos (antes, era la respuesta a cualquier primer token que no fuera el verbo raíz del CLI simulado).

### Niveles y objetivos

Mismo shape que los juegos anteriores (`Level`, `ObjectiveCheck` discriminated union, sin `unlocks`):

```ts
// src/lib/game/objectives.ts
export type ObjectiveCheck =
  | { type: 'cwdEquals'; path: string }
  | { type: 'commandRan'; verb: LinuxVerb }
  | { type: 'processStatus'; pid: number; status: ProcessStatus }
  | { type: 'envVar'; name: string; value: string }
```

`commandRan` no necesita un campo de filtro adicional (a diferencia del `name?`/`verb` combinado de `oh-my-helm`/`oh-my-iac`) porque, en los 4 niveles de este MVP, nunca hay ambigüedad sobre a qué archivo/recurso se refiere el verbo dentro de un mismo nivel — agregar ese campo ahora sería generalidad especulativa sin un caso de uso real (ver `common/coding-style.md`, principio YAGNI). Igual que en los juegos anteriores, `ranCommands` (mantenido por el store, Tarea 6) sólo contiene comandos que **no** dieron error — así `commandRan{verb:'cat'}` certifica que un `cat` exitoso ocurrió, lo cual sólo es posible si los permisos ya estaban arreglados en ese momento.

4 niveles en `src/levels/basics-0{1..4}.json`:

1. `basics-01` — Navegación: un árbol de 2-3 niveles de profundidad con una carpeta señuelo y una carpeta que contiene el archivo buscado → `cd` (uno o más saltos) + `ls` → objetivo: `cwdEquals` (llegó a la carpeta correcta) + `commandRan{verb:'ls'}` (confirmó el contenido).
2. `basics-02` — Permisos: un archivo con `permissions` sin bit de lectura para el owner (ej. `"---r--r--"`) → `chmod <algo con bit r en el owner> <file>` seguido de `cat <file>` exitoso → objetivo: `commandRan{verb:'cat'}` (sólo posible tras el `chmod` correcto, porque antes `cat` da `Permission denied`).
3. `basics-03` — Procesos: tabla de procesos con un proceso normal y un "proceso descontrolado" (nombre temático, ej. `runaway-worker`) → `ps` (diagnóstico) + `kill <pid>` → objetivo: `processStatus{pid, status:'killed'}`.
4. `basics-04` — Variables de entorno: `env` vacío, una app narrativamente requiere una variable con un valor específico anunciado en la descripción → `export VAR=valor` → objetivo: `envVar{name, value}`.

Ejemplo completo de `basics-01.json`:

```json
{
  "id": "basics-01",
  "title": "El archivo perdido",
  "description": "Alguien dejó un archivo de configuración en algún lado de tu home. Navegá con cd y listá el contenido con ls hasta encontrar la carpeta que lo tiene.",
  "initialState": {
    "filesystem": {
      "/": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/fotos": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/docs": { "type": "dir", "permissions": "rwxr-xr-x" },
      "/home/user/docs/config.txt": { "type": "file", "permissions": "rw-r--r--", "content": "puerto=8080" }
    },
    "cwd": "/home/user",
    "processes": {},
    "env": {}
  },
  "objectives": [
    { "description": "Llegá a la carpeta que tiene el archivo", "check": { "type": "cwdEquals", "path": "/home/user/docs" } },
    { "description": "Listá el contenido de esa carpeta", "check": { "type": "commandRan", "verb": "ls" } }
  ],
  "hints": ["Probá ls para ver qué hay en tu carpeta actual", "cd docs", "ls"]
}
```

### UI

Selector de nivel simple + panel de objetivos + terminal. Sin dashboard visual nuevo — el estado se ve a través de `ls`/`cat`/`ps` en la terminal, mismo criterio minimalista que `oh-my-docker`/`oh-my-iac`/`oh-my-helm`.

### Testing

Vitest, mismo patrón: unit tests de `parser.ts`/`simulator.ts` (los 7 verbos + casos de error, incluyendo resolución de paths relativos/absolutos/`..`) y de `objectives.ts`/`levelManager.ts`. Test de integración por nivel que verifica que la solución de sus hints resuelve el objetivo.

## Fuera de alcance

- Pipes (`|`) y redirección (`>`, `>>`) — quedan como color temático en descripciones de nivel, no como sintaxis parseada.
- Gestión de paquetes (`apt`/`yum`/etc.) — no es un verbo jugable en este MVP.
- Modelo de usuarios/grupos/`sudo` — el chequeo de permisos sólo mira el bit de owner; no hay concepto de usuario actual.
- Creación de archivos/directorios/procesos nuevos (`touch`, `mkdir`, `rm`, `mv`, spawn de procesos) — el árbol de archivos y la tabla de procesos son fijos por nivel; sólo se navegan, leen, modifican permisos o (para procesos) se terminan.
- Edición de contenido de archivos — `content` es fijo, sólo se lee con `cat`.
- Tauri, tutorial guiado, logros, sandbox, guardado de progreso.
- Dashboard visual — la terminal alcanza para este alcance.
- Ejecución con tiempo real — todo síncrono y determinístico.
- Actualizar `gameUrl`/`gameStatus` del nodo `linux` en el hub `oh-my-devops`.

## Siguiente paso

Invocar `writing-plans`, mismo patrón de ~9 tareas que `oh-my-helm` (sin tarea de dashboard, ya que este MVP no tiene uno).
