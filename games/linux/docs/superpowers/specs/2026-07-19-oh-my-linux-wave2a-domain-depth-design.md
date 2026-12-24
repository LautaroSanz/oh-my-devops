---
tags: [spec, oh-my-linux, wave2a-domain-depth]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-linux — Wave 2a: Profundidad de dominio

> [!info] Contexto
> `oh-my-linux` terminó su Wave 1 (progresión y enganche: logros, guardado en `localStorage`, estrellas, revelado incremental de pistas, y un lock `basics → challenges`) con 8 niveles (4 `basics` + 4 `challenges`) sobre un motor de ~650 líneas (`filesystem.ts` + `parser.ts` + `simulator.ts` + `objectives.ts` + `levelValidation.ts` + `levelManager.ts`) que simula 7 verbos (`ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export`) de una shell real, 100% síncrona y determinística. A diferencia de sus hermanos de este ecosistema (`oh-my-kube`, `oh-my-docker`, `oh-my-monitoring`, `oh-my-networking`), este es el único sin un verbo raíz compartido (no hay prefijo `net`/`docker`/`mon` — es una terminal bash desnuda). Esta spec cubre la Wave 2a ("profundidad de dominio") para este repo: agregar mecánicas reales de shell que hoy faltan por completo — pipes, redirección, búsqueda de contenido/nombre, symlinks y expansión de variables — sin tocar dashboard visual ni editor de configuración (otras olas, fuera de alcance acá) y sin romper ninguno de los 8 niveles existentes.

Se leyeron en detalle, antes de diseñar, los 6 archivos del motor (`filesystem.ts`, `parser.ts`, `simulator.ts`, `objectives.ts`, `levelValidation.ts`, `levelManager.ts`), los 3 stores (`game.ts`, `linux.ts`, `player.ts`), `progression.ts`, `achievements.ts`, `scoring.ts`, los 8 niveles JSON existentes, y sus tests (`simulator.test.ts`, `parser.test.ts`, `levelValidation.test.ts`, `levelManager.test.ts`, `progression.test.ts`, `index.test.ts`, `game.test.ts`).

## Hallazgo de riesgo transversal (leído ANTES de diseñar, ver sección "Risk check")

`levelValidation.ts::validateLevel` **no reconstruye el objeto nivel campo por campo**. Valida cada campo requerido/opcional contra el `raw: unknown` de entrada y, al final, hace `return level as unknown as Level` — es decir, devuelve el **mismo objeto crudo** parseado del JSON (post-validación), no un literal `{ id: ..., title: ..., ... }` reescrito a mano. Esto es la clase de bug opuesta a la que causó las dos regresiones reales en los repos hermanos esta sesión (donde el validador SÍ reconstruía por campo y un campo nuevo se caía en silencio). Acá, si mañana alguien agrega un campo nuevo a `Level`/`FileSystemEntry`/`ObjectiveCheck` y **no** agrega su validación correspondiente, el campo **no se pierde** — sigue presente en el objeto devuelto porque nunca se reconstruyó nada. El riesgo real y simétrico en este repo es el opuesto: los `Set` de enums (`VALID_ENTRY_TYPES`, `VALID_VERBS`, `VALID_CHECK_TYPES`) sí actúan como allowlist estricta — si un nuevo valor de enum (p.ej. `'symlink'` como `EntryType`, o `'grep'` como `LinuxVerb`) no se agrega a su `Set` correspondiente, el nivel entero **falla fuerte** (`throw LevelValidationError`) al registrarse, no se corrompe en silencio. Es un fallo ruidoso, no silencioso — pero igual de bloqueante para las 9 niveles nuevos si se olvida. Cada tarea del plan que introduce un valor de enum nuevo actualiza su `Set` en el mismo commit (ver "Global Constraints" del plan).

## Resumen — 6 mecánicas nuevas

1. **Pipes (`comando | comando`)**: composición de dos o más etapas; la salida de texto de una etapa se pasa como `stdin` a la siguiente.
2. **Redirección (`>`, `>>`)**: la salida de una línea de comando (con o sin pipe) se escribe a un archivo en vez de imprimirse — crea el archivo si no existe (`>`/`>>`) o le agrega una línea (`>>`).
3. **`echo <texto>`**: nuevo verbo que imprime texto literal; combinado con redirección es la forma principal de crear/modificar contenido de archivos.
4. **`grep <patrón> [archivo]`**: busca un substring dentro del contenido de un archivo (uso directo) o dentro del `stdin` recibido por pipe (uso encadenado).
5. **`find <path> -name <patrón>`**: busca por nombre (con comodín `*`) entre todas las entradas del árbol de archivos bajo `path`.
6. **Symlinks (`ln -s <target> <link>`)**: nuevo `EntryType` `'symlink'`; `cd`/`cat`/`grep` lo desreferencian de forma transparente (con detección de bucles); `ls` lo muestra con notación `nombre -> target`; `chmod` rechaza operar sobre un symlink explícitamente.
7. **Expansión de variables de entorno (`$VAR`, `${VAR}`)**: cualquier argumento de `path`/`pattern`/`text`/`linkTarget`/`varValue` se expande contra `state.env` antes de ejecutar el verbo.

(7 puntos de la lista de arriba pero 6 "mecánicas" con nombre propio en el brief — `echo` se cuenta junto con redirección porque no tiene valor pedagógico aislado en este motor: no existe otro verbo que produzca contenido para redirigir.)

Además: 2 `ObjectiveCheck` nuevos (`fileContentEquals`, `symlinkTarget`) — ninguno de los 6 existentes alcanza para verificar "se escribió el contenido correcto en un archivo nuevo" o "el symlink apunta al target correcto", y una tercera categoría de nivel `'advanced'` (9 niveles nuevos), destrabada al completar los 4 `challenges` — igual patrón de lock que Wave 1, extendido un escalón más.

## Decisiones tomadas

1. **Sin nueva colección de nivel superior en `LinuxState`.** Los symlinks viven como entradas normales dentro de `filesystem: Record<string, FileSystemEntry>` (con `type: 'symlink'` y `linkTarget`), no en un mapa aparte. Esto evita agregar una clave nueva a `LinuxState` — el test `createLinuxState returns ... exact object` en `simulator.test.ts` (`toEqual` de las 4 claves) sigue pasando sin tocarlo.
2. **`parseCommand(input): ParsedCommand | null` no cambia de firma ni de comportamiento observable para las 8 líneas existentes.** Se refactoriza internamente para compartir un helper privado `parseTokens(tokens: string[])` con la nueva función pública `parseCommandLine(input): CommandLine | null`, que maneja pipes/redirección tokenizando una sola vez (nunca se vuelve a unir con `.join(' ')` y re-tokenizar — eso rompería argumentos citados con espacios, p.ej. `cat "mi archivo.txt"` dentro de un pipe).
3. **`applyCommand(state, cmd, stdin?)` gana un tercer parámetro opcional.** Sólo `grep` sin `path` lo usa (lee de `stdin` cuando viene de un pipe). Las ~30 llamadas existentes de 2 argumentos en `simulator.test.ts` seguirán compilando y comportándose igual (parámetro opcional, no rompe nada).
4. **Nueva función `applyCommandLine(state, line): CommandResult`** en `simulator.ts` — ejecuta cada etapa de `line.stages` en orden, pasando el `output` de la etapa `i` como `stdin` de la etapa `i+1`; si una etapa falla, corta ahí y devuelve el error (no sigue corriendo etapas después de un fallo — comportamiento predecible, ni intenta imitar `pipefail`/códigos de salida reales de bash). Si el pipeline entero tuvo éxito y `line.redirect` está presente, escribe el `output` final al archivo indicado en vez de devolverlo como texto de terminal.
5. **`game.ts::executeCommand` pasa a usar `parseCommandLine`/`applyCommandLine` en vez de `parseCommand`/`applyCommand`.** Para una línea sin pipe ni redirección esto es 100% equivalente a antes (`CommandLine` con `stages: [cmd]` y `redirect: undefined`) — verificado explícitamente con los tests existentes de `game.test.ts` sin modificar sus expectativas. `ranCommands` pasa a acumular **todas** las etapas de la línea cuando la línea entera tuvo éxito (no parcialmente) — mismo criterio "todo o nada" que ya usaba el comando único.
6. **`src/levels/index.test.ts` se actualiza para correr las soluciones scripteadas con `parseCommandLine`/`applyCommandLine`** en vez de `parseCommand`/`applyCommand` — funciona igual para los 8 niveles viejos (ninguna de sus soluciones usa `|`/`>`) y permite que las soluciones de los niveles `advanced` nuevos usen la sintaxis nueva. Es el único archivo de test de un nivel existente que se toca (no son los JSON de nivel, son los tests).
7. **Sólo `ln -s` (symlinks simbólicos).** No hay hardlinks — no hay modelo de inodos en este motor y agregarlo sería generalidad especulativa (YAGNI) para un juego educativo. `ln` sin `-s` como primer argumento es un error de uso (`ln: usage: ln -s TARGET LINK_NAME`).
8. **`chmod` sobre una ruta que resuelve a un symlink es un error explícito**, no desreferencia ni modifica permisos. Real bash sí desreferencia por default (`chmod` sin `-h`), pero eso obliga a decidir qué "ruta real" mutar y complica el modelo sin aportar valor pedagógico nuevo (las entradas symlink ya se crean con `permissions: 'rwxrwxrwx'` fijo, como en Linux real, y ese valor nunca importa). Se documenta como simplificación explícita.
9. **`cd`/`cat`/`grep` desreferencian symlinks; `ls`/`find` no.** `cd` mueve el `cwd` a la ruta **real** resuelta (no a la ruta del symlink) — simplificación deliberada frente al comportamiento real de bash (que por default mantiene la ruta del symlink en `pwd` salvo `cd -P`); aquí no hay necesidad pedagógica de manejar las dos vistas. `cat`/`grep` leen el contenido del archivo real al que apunta la cadena de symlinks (con límite de profundidad `MAX_SYMLINK_DEPTH = 10` para cortar bucles sin un mensaje de error especial — un bucle se reporta igual que "No such file or directory", simplificación de presupuesto de mensajes). `ls` muestra la entrada symlink tal cual (con `-> target`) sin resolverla — es lo que hace `ls` real sin `-L`. `find` compara por nombre de la entrada tal cual aparece en `filesystem` (no resuelve symlinks al buscar).
10. **Symlinks colgantes (`dangling`) están permitidos.** `ln -s /no/existe target-fantasma` no falla en el momento de crear el link (igual que bash real) — sólo falla al desreferenciarlo (`cd`/`cat`/`grep` sobre él da "No such file or directory").
11. **La expansión de variables ocurre en `simulator.ts`, no en `parser.ts`.** `parseCommand`/`parseTokens` siguen siendo puros y sin estado (no reciben `env`). `applyCommand` expande `$VAR`/`${VAR}` en `path`/`pattern`/`text`/`linkTarget`/`varValue` contra `state.env` **antes** de despachar al verbo, vía un helper `expandCommand(cmd, env)` que devuelve un `ParsedCommand` nuevo (no muta el original — regla de inmutabilidad). Como ninguno de los 8 niveles existentes usa `$` en sus argumentos, la expansión es un no-op para ellos (la regex no matchea nada) — cero cambio de comportamiento observable.
12. **No se distingue comilla simple vs. doble para expansión.** El tokenizer actual (`tokenize()`) ya borra el carácter de comilla (`'` o `"`) sin recordar cuál era, así que no hay forma de replicar la regla real de bash ("comilla simple no expande, doble sí") sin reescribir el tokenizer. Se documenta como simplificación: la expansión de `$VAR` aplica igual sin importar si el token estaba citado.
13. **`grep`/`find` sólo soportan la forma mínima documentada.** `grep <patrón> [archivo]` (substring case-sensitive, no regex real, no flags); `find <path> -name <patrón>` o `find -name <patrón>` (busca desde `cwd`) con comodín `*` únicamente (sin `?`, sin flags `-type`/`-iname`). Ampliar esto es trabajo de una ola futura si hace falta.
14. **Redirección no valida permiso de escritura.** El modelo de permisos actual de este motor sólo hace cumplir el bit de lectura del dueño (posición 0) para `cat`/`grep` — ningún comando existente valida el bit de escritura (posición 1), ni siquiera `chmod` sobre sí mismo. Extender la validación de escritura a redirección sería inconsistente (el resto del motor no lo hace) y es explícitamente fuera de alcance de esta ola.
15. **`>>` en un archivo con contenido previo separa con un `\n`.** `writeRedirect` concatena `${existente}\n${nuevo}` en modo `append` cuando ya había contenido; en modo `>` siempre reemplaza. Redirigir a un directorio (`ls > carpeta/`) es error (`Is a directory`); redirigir a un symlink es error explícito (mismo criterio que `chmod`, decisión 8 — no se resuelve automáticamente qué archivo real mutar).
16. **2 `ObjectiveCheck` nuevos, no más.** `fileContentEquals` (verifica `state.filesystem[path]?.content === content`, con `path` absoluto igual que `cwdEquals`) y `symlinkTarget` (verifica que la entrada en `path` sea `type: 'symlink'` con `linkTarget === target`, también absoluto). No se agrega un check dedicado para pipes/grep/find/expansión de variables — se verifican indirectamente combinando `commandRan{verb:...}` con los checks existentes, exactamente el mismo patrón que Wave 1 usó para verificar `chmod` transitivamente a través de un `cat` exitoso (Decisión 3 de la spec de Wave 1).
17. **Nueva categoría de nivel `'advanced'`, mismo patrón de id que `basics`/`challenges`.** `LevelCategory` pasa a `'basics' | 'challenges' | 'advanced'`; los ids nuevos son `advanced-01` a `advanced-09` (mismo esquema `<categoría>-NN` de 2 dígitos). Se usa una palabra llana en inglés (como `basics`/`challenges`, no un nombre narrativo) para no romper la convención de nomenclatura ya establecida.
18. **`progression.ts` gana un tercer escalón de lock, mismo patrón que el existente.** `isLevelLocked` ahora: `challenges` bloqueado si no todos los `basics` están completos (sin cambios); `advanced` bloqueado si no todos los `challenges` están completos; cualquier otra categoría, sin bloqueo. Se agrega `areChallengesComplete` (mismo shape que `areBasicsComplete`) en vez de reescribir la existente.
19. **`checkAchievements(..., totalLevels = 8)` pasa a `= 17`.** Es sólo el valor por default (nadie en código de producción lo usa sin pasar `levels.length` explícito — sólo `LevelSelect.svelte` llama a `checkAchievements`, y siempre con el 3er argumento explícito); se actualiza igual para que el default no quede mintiendo sobre el conteo real de niveles.
20. **Sin logros nuevos.** El brief no pide logros nuevos para esta ola y agregar uno no solicitado (p.ej. "primer symlink") sería alcance no pedido (YAGNI) — los 5 logros de Wave 1 (`all-levels-complete`/`perfectionist` en particular) automáticamente cubren los 9 niveles `advanced` nuevos porque ya iteran sobre "todos los niveles registrados", no sobre una lista fija.
21. **Terminal.svelte y OnboardingOverlay.svelte se actualizan (texto únicamente)** para mencionar los verbos nuevos y la sintaxis de pipe/redirección — son la única superficie donde el jugador aprende qué comandos existen; dejarla desactualizada sería una mala experiencia educativa, aunque el brief no lo pide explícitamente. Es un cambio de texto plano, sin lógica nueva, sin tests (mismo criterio ya establecido: los `.svelte` no se testean en este repo).

## Scope

### 1. `src/lib/engine/filesystem.ts` — tipos nuevos, aditivos

```ts
export type EntryType = 'file' | 'dir' | 'symlink'

export interface FileSystemEntry {
  type: EntryType
  permissions: string
  content?: string
  linkTarget?: string // sólo presente cuando type === 'symlink'; ruta absoluta resuelta al crear el link
}

export type LinuxVerb =
  | 'ls' | 'cd' | 'cat' | 'chmod' | 'ps' | 'kill' | 'export'
  | 'grep' | 'find' | 'ln' | 'echo'

export interface ParsedCommand {
  verb: LinuxVerb
  path?: string
  mode?: string
  pid?: number
  varName?: string
  varValue?: string
  pattern?: string    // grep <pattern>, find -name <pattern>
  linkTarget?: string // ln -s <linkTarget> <path>
  text?: string       // echo <text>
}

export interface RedirectSpec {
  mode: 'overwrite' | 'append' // '>' | '>>'
  path: string
}

export interface CommandLine {
  stages: ParsedCommand[] // longitud 1 para un comando simple; >1 con pipes
  redirect?: RedirectSpec
}

export interface CommandResult {
  state: LinuxState
  output: string
  error?: boolean
  clear?: boolean
}
```

`LinuxState` **no cambia** (mismas 4 claves). `CommandResult` no cambia.

### 2. `src/lib/engine/parser.ts` — refactor interno + pipes/redirección

- `parseCommand(input): ParsedCommand | null` mantiene firma y comportamiento idénticos; internamente delega a un `parseTokens(tokens: string[])` privado que también usa la nueva `parseCommandLine`.
- 4 casos nuevos en el switch de verbos: `grep`, `find`, `ln`, `echo` (gramática mínima documentada en Decisión 13/7).
- `parseCommandLine(input): CommandLine | null`: tokeniza una vez, separa un `>`/`>>` final (token exacto, siempre rodeado de espacios — no hay `ls>file` pegado, mismo criterio "los tokens son palabras separadas por espacio" que ya rige el tokenizer), después separa el resto en etapas por el token exacto `|`. Devuelve `null` ante cualquier etapa vacía, redirección sin path, o cualquier etapa que no parsee (mismo criterio "silencioso a nivel UI, `command not found` en la terminal" que ya usa `executeCommand` hoy).

### 3. `src/lib/engine/simulator.ts` — dereferencia de symlinks, verbos nuevos, pipeline

- `resolveEntry(state, path): { entry: FileSystemEntry; path: string } | undefined` — sigue la cadena de symlinks hasta una entrada no-symlink, con tope `MAX_SYMLINK_DEPTH = 10` (bucle → `undefined`, mismo mensaje que "no existe").
- `handleCd`/`handleCat` pasan a usar `resolveEntry` en vez de un lookup directo en `state.filesystem` — para las 8 rutas existentes (sin symlinks) es exactamente el mismo resultado que antes.
- `handleLs` distingue `type === 'symlink'` para imprimir `permisos  nombre -> target`.
- `handleChmod` agrega un chequeo temprano: si la entrada resuelta (sin desreferenciar — chequeo directo, no vía `resolveEntry`) es `type === 'symlink'`, error `chmod: no se puede operar sobre un symlink`.
- 4 handlers nuevos: `handleGrep(state, cmd, stdin?)`, `handleFind(state, cmd)`, `handleLn(state, cmd)`, `handleEcho(cmd)`.
- `expandCommand(cmd, env): ParsedCommand` — expande `$VAR`/`${VAR}` en los 5 campos de texto libre, devuelve un objeto nuevo.
- `applyCommand(state, cmd, stdin?)`: primera línea pasa a ser `const expanded = expandCommand(cmd, state.env)`; el switch despacha sobre `expanded` en vez de `cmd`.
- `applyCommandLine(state, line): CommandResult` (nueva, exportada) — pipeline síncrono descrito en Decisión 4, con `writeRedirect` privado para la escritura final.

### 4. `src/lib/game/objectives.ts` — 2 checks nuevos + 1 categoría nueva

```ts
export type ObjectiveCheck =
  | { type: 'cwdEquals'; path: string }
  | { type: 'commandRan'; verb: LinuxVerb }
  | { type: 'processStatus'; pid: number; status: ProcessStatus }
  | { type: 'envVar'; name: string; value: string }
  | { type: 'fileContentEquals'; path: string; content: string }
  | { type: 'symlinkTarget'; path: string; target: string }

export type LevelCategory = 'basics' | 'challenges' | 'advanced'
```

El resto de `Level`/`Objective`/`LevelProgress` no cambia.

### 5. `src/lib/game/levelManager.ts` — 2 casos nuevos en `checkObjective`

```ts
case 'fileContentEquals':
  return state.filesystem[check.path]?.content === check.content
case 'symlinkTarget': {
  const entry = state.filesystem[check.path]
  return entry?.type === 'symlink' && entry.linkTarget === check.target
}
```

### 6. `src/lib/game/levelValidation.ts` — allowlists ampliadas + 2 ramas de check nuevas (ver "Risk check")

- `VALID_ENTRY_TYPES` gana `'symlink'`.
- `VALID_VERBS` gana `'grep'`, `'find'`, `'ln'`, `'echo'`.
- `VALID_CHECK_TYPES` gana `'fileContentEquals'`, `'symlinkTarget'`.
- `validateFileSystemEntry` gana: si `type === 'symlink'`, `linkTarget` debe ser un string no vacío.
- `validateObjectiveCheck` gana 2 ramas: `fileContentEquals` (`path`/`content` strings), `symlinkTarget` (`path`/`target` strings).
- `validateLevel`'s `VALID_CATEGORIES` gana `'advanced'`.

### 7. `src/lib/game/progression.ts` — tercer escalón de lock

```ts
export function areChallengesComplete(
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  const challenges = allLevels.filter((l) => l.category === 'challenges')
  return challenges.length > 0 && challenges.every((l) => levels[l.id]?.completed === true)
}

export function isLevelLocked(
  level: Level,
  levels: Record<string, LevelProgress>,
  allLevels: Level[],
): boolean {
  if (level.category === 'challenges') return !areBasicsComplete(levels, allLevels)
  if (level.category === 'advanced') return !areChallengesComplete(levels, allLevels)
  return false
}
```

### 8. `src/lib/stores/game.ts` — usa la API de línea completa

`executeCommand` cambia `parseCommand`/`applyCommand` por `parseCommandLine`/`applyCommandLine`; `ranCommands` acumula `line.stages` completo cuando la línea no tiene error; los incrementadores de stats iteran sobre `line.stages` (mismo criterio "sólo si no hubo error").

### 9. 9 niveles nuevos `advanced-01`..`advanced-09`

Arco narrativo: continúa el tono de incidentes de Wave 1 pero ahora requiere las 6 mecánicas nuevas para resolverlos — el jugador ya no tiene toda la información en la descripción del nivel, tiene que **buscarla** (`grep`/`find`), **componerla** (pipes), **dejar rastro** (redirección/`echo`) y **navegar indirecciones** (symlinks, variables).

1. `advanced-01` — Crear un archivo de reporte con `echo ... > archivo.txt` (redirección simple). Check: `fileContentEquals`.
2. `advanced-02` — Agregar una línea a un log existente con `>>` (redirección en modo append). Check: `fileContentEquals` con el contenido combinado.
3. `advanced-03` — Usar `grep` directo sobre un log para encontrar el PID a matar (no está en la descripción). Check: `commandRan{verb:'grep'}` + `processStatus`.
4. `advanced-04` — Usar `ls | grep` para distinguir, entre varias carpetas de nombre parecido, cuál navegar. Check: `commandRan{verb:'grep'}` + `cwdEquals`.
5. `advanced-05` — Usar `find /ruta -name patrón` para ubicar un archivo enterrado en un árbol profundo y ambiguo. Check: `commandRan{verb:'find'}` + `cwdEquals`.
6. `advanced-06` — Atravesar un symlink ya presente en `initialState` para llegar al archivo/directorio real. Check: `cwdEquals`/`fileContentEquals` sobre la ruta real.
7. `advanced-07` — Crear un symlink con `ln -s` como parte de la solución. Check: `symlinkTarget`.
8. `advanced-08` — Usar expansión de variables (`export` de una variable, después referenciarla con `$VAR` en `cd`/`cat`). Check: `envVar` + `cwdEquals`/`commandRan`.
9. `advanced-09` — Capstone: combina las 6 mecánicas en un solo incidente (grep+pipe para encontrar un PID ambiguo, symlink de por medio, variable expandida, y un `echo ... >> reporte.txt` final de cierre) — mismo espíritu que `challenges-04` pero un escalón más difícil. Check: combinación de `processStatus`, `envVar`, `fileContentEquals`, `symlinkTarget`, `cwdEquals`.

Cada nivel define `maxCommands` igual al largo exacto de su solución scripteada en `index.test.ts` (mismo criterio que Wave 1).

### 10. Textos de UI (sin lógica, sin tests)

`Terminal.svelte` (línea de bienvenida) y `OnboardingOverlay.svelte` (párrafo de comandos) mencionan los 4 verbos nuevos y la sintaxis `|`/`>`/`>>`.

## Explícitamente fuera de alcance

- Dashboard visual, editor de configuración en vivo — otras olas.
- Modelo de usuarios/grupos, `chown`, permisos owner/group/other realmente diferenciados — el chequeo de permisos sigue siendo sólo el bit de lectura del dueño (posición 0), igual que hoy; ampliarlo requeriría un concepto de "usuario actual" que no existe en `LinuxState` y es una pieza de diseño separada, no una extensión natural de esta ola.
- Hardlinks, `-L`/`-P` en `cd`, resolución de symlinks en `find` — sólo symlinks simbólicos con la semántica mínima descrita (Decisión 7/9).
- Regex real en `grep` (sólo substring), flags de `find` más allá de `-name` con `*` (sin `?`, sin `-type`/`-iname`).
- Jobs en segundo plano / `&`/`jobs`/`fg`/`bg` — el brief del hub marca esto como explícitamente riesgoso; no se agrega en esta ola.
- Cualquier timer, `Math.random()`, o `bestTime` — el motor sigue siendo 100% síncrono y determinístico, sin excepciones.
- Nuevos logros — los 5 existentes ya cubren los niveles nuevos automáticamente (Decisión 20).
- Actualizar `Roadmap.md`/`roadmap.ts` del hub `oh-my-devops` — otro repo, fuera del alcance de este trabajo (se hace cuando se cierre la ola completa en los 5 juegos de esta ronda).
- Nueva dependencia de producción o de test — todo se implementa con TypeScript/Vitest ya presentes.

## Risk check

**¿Existe en este repo el patrón de reconstrucción campo-por-campo que causó regresiones silenciosas en los hermanos?** No. `levelValidation.ts::validateLevel` termina con `return level as unknown as Level` — devuelve el objeto crudo ya validado, nunca un literal reescrito a mano. Se verificó leyendo la función completa (líneas 152-183) y sus 4 sub-validadores (`validateFileSystemEntry`, `validateProcessEntry`, `validateInitialState`, `validateObjectiveCheck`, `validateObjective`) — ninguno construye un objeto de retorno; todos son puramente `void` (lanzan o no lanzan). Un campo nuevo en `Level`/`FileSystemEntry`/`ObjectiveCheck` que el validador no valide explícitamente **no se pierde** — sigue presente en el objeto devuelto, simplemente no se verifica su forma en tiempo de registro.

**¿Cuál es el riesgo real y simétrico entonces?** Los 3 `Set<string>` de allowlist (`VALID_ENTRY_TYPES`, `VALID_VERBS`, `VALID_CHECK_TYPES`) más el `Set` de categorías (`VALID_CATEGORIES`, inline en `validateLevel`) son estrictos: cualquier valor de enum nuevo que no se agregue a su `Set` hace que `validateLevel` **lance** (`LevelValidationError`) al registrar cualquier nivel que lo use — falla ruidosa en `registerAllLevels()`, que corre en el top-level de `src/levels/index.ts` e is invocada por `index.test.ts` en import-time, así que un olvido se detecta inmediatamente como test roto, no como comportamiento incorrecto silencioso. Aun así, **cada tarea del plan que introduce un valor de enum nuevo (`'symlink'` en `EntryType`, los 4 verbos nuevos en `LinuxVerb`, `'fileContentEquals'`/`'symlinkTarget'` en `ObjectiveCheck`, `'advanced'` en `LevelCategory`) actualiza su `Set` correspondiente en `levelValidation.ts` en el MISMO commit que introduce el tipo**, para no dejar una ventana donde el tipo compila pero el contenido de nivel real que lo usa no puede registrarse. Esto se remarca explícitamente en la sección "Global Constraints" del plan de implementación.

**Otras verificaciones de riesgo:**
- Ningún campo requerido existente cambia de forma — todos los cambios de tipo son campos opcionales nuevos (`FileSystemEntry.linkTarget`, `ParsedCommand.pattern`/`linkTarget`/`text`) o valores nuevos agregados a una unión ya discriminada (`EntryType`, `LinuxVerb`, `ObjectiveCheck`, `LevelCategory`) — nunca se quita ni se renombra un caso existente.
- `LinuxState` no gana ninguna colección de nivel superior — se verificó que el test `createLinuxState()` de `simulator.test.ts` (que hace `toEqual` de un objeto literal con exactamente 4 claves) sigue pasando sin modificarlo, porque symlinks viven dentro de `filesystem` (colección ya existente) y no en una clave nueva.
- Los 8 niveles JSON existentes no se tocan; se verifica con `pnpm test` que sus 8 tests de "solving X satisfies all its objectives" en `index.test.ts` siguen en verde después de cada tarea del plan.
- No se cambia la firma pública de `parseCommand`/`applyCommand` de forma incompatible — sólo se agrega un parámetro opcional al final de `applyCommand`, y `parseCommand` es 100% idéntica.

## Siguiente paso

Invocar `writing-plans` para el plan task-by-task: tipos (`filesystem.ts`) → parser (pipes/redirección + 4 verbos) → simulator (symlinks + handlers nuevos + expansión + pipeline) → `objectives.ts` (2 checks + categoría) → `levelManager.ts` (2 casos de check) → `levelValidation.ts` (allowlists + 2 ramas, en el mismo commit que cada tipo nuevo que valida) → `progression.ts` (tercer escalón) → `index.test.ts` (usar API de línea completa) → 9 niveles `advanced` + wiring final → textos de `Terminal.svelte`/`OnboardingOverlay.svelte` → verificación de suite completa + typecheck + README.
