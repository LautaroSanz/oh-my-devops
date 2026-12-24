---
tags: [spec, oh-my-linux, wave2b-fidelity]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-linux — Wave 2b-i: Engine Bug Fixes and Cheap Fidelity Wins

## Contexto

Wave 2a (profundidad de dominio: pipes, redirección, `echo`, `grep`, `find`, symlinks, expansión de variables — 8→17 niveles) se implementó y su propia revisión de código encontró y arregló 3 bugs Medium: comillas en `|`/`>` mal interpretadas como operadores, `ln`/redirección permitiendo entradas huérfanas en directorios padre inexistentes, y `$VAR` sin expandir en el destino de una redirección. Esta ola ("Wave 2b") es una auditoría fresca de fidelidad/realismo — leyendo cada archivo del motor de punta a punta de nuevo, no confiando en la nota anterior — siguiendo el mismo arco que corrió el repo hermano `oh-my-kube` (`docs/superpowers/specs/2026-07-17-oh-my-kube-wave2b-*-design.md`, usado como referencia de forma/rigor, no de contenido: ese motor es Kubernetes, este es una shell Linux).

Se releyeron completos, para esta auditoría: `filesystem.ts`, `parser.ts`, `simulator.ts` (motor), `objectives.ts`, `levelManager.ts`, `levelValidation.ts`, `scoring.ts`, `progression.ts` (lógica de juego), `achievements.ts`, los 3 stores (`game.ts`, `linux.ts`, `player.ts`), los 17 niveles JSON completos, y los 4 archivos de test del motor/niveles (`parser.test.ts`, `simulator.test.ts`, `index.test.ts`, más los de `game`/`levelManager`/`levelValidation`/`progression`/`scoring`/`achievements`).

### Re-verificación de los 3 bugs Medium ya arreglados

Los 3 siguen intactos y correctamente manejados, verificado leyendo el código (no sólo confiando en el commit message) y confirmando que sus tests de regresión siguen pasando:

1. **Comillas en `|`/`>` como literal.** `parser.ts::tokenize` (líneas 96-130) marca cada `Token` con un flag `quoted`; `parseCommandLine` (líneas 66, 77) filtra explícitamente `!t.quoted` al buscar el índice de redirección y al partir por pipe. Tests: `parser.test.ts:195-207` (`grep "|" file.txt`, `grep ">" file.txt`). Sigue en verde.
2. **Entradas huérfanas en directorio padre inexistente.** `handleLn` (`simulator.ts:268-269`) chequea `!state.filesystem[parentOf(linkPath)]` antes de crear el symlink; `writeRedirect` (`simulator.ts:309`) hace el mismo chequeo antes de escribir. Tests: `simulator.test.ts:412-417` (ln) y `637-645` (redirect). Sigue en verde.
3. **`$VAR` sin expandir en destino de redirección.** `applyCommandLine` (`simulator.ts:349-353`) expande explícitamente `line.redirect.path` contra `currentState.env` antes de llamar a `writeRedirect`. Test: `simulator.test.ts:647-655`. Sigue en verde.

Ningún caso borde adicional encontrado en estos 3 (se revisaron combinaciones de comillas parciales dentro de un mismo token, pipes con múltiples etapas, y `$VAR` combinado con `>>`/`>` — todos correctos).

### Hallazgo nuevo 1 — `chmod` sobre un symlink es inconsistente con `cat`/`grep` (bug real)

`handleChmod` (`simulator.ts:147-172`) hace un lookup **directo** (`state.filesystem[target]`) y si el `type` es `'symlink'` rechaza con `cannot operate on a symbolic link`, sin excepción. `handleCat`/`handleGrep`, en cambio, usan `resolveEntry` (líneas 45-54) y **desreferencian** la cadena de symlinks hasta la entrada real. Esto es una inconsistencia real entre comandos que deberían tratar symlinks igual (el propio brief de esta ola lo señala como patrón a verificar: "ls/cat/grep/find should all treat symlinks... consistently" — `chmod` es el mismo tipo de comando de "opera sobre una ruta" y comparte la misma superficie).

Es además menos fiel a Unix real: `chmod` en Linux **no tiene** una syscall `lchmod` (los bits de permiso de un symlink no son significativos ni se aplican nunca), así que `chmod` real **siempre desreferencia** por default — cambia los permisos del archivo/directorio al que apunta el link, no rechaza la operación. La Wave 2a documentó esto como "simplificación explícita" (Decisión 8 de su spec), pero una simplificación que además es menos consistente con el resto del motor y menos fiel a Unix real, sin necesidad pedagógica que la sostenga (ningún nivel de los 17 usa `chmod` sobre un symlink — confirmado leyendo los 17 JSON completos), es exactamente el tipo de gap que esta ola corrige.

**Fix:** `handleChmod` usa `resolveEntry` igual que `cat`/`grep`, y aplica el nuevo modo de permisos a la entrada **real** resuelta (`resolved.path`), no al symlink. Si la cadena no resuelve (symlink colgante o loop), error `chmod: ${cmd.path}: No such file or directory` — mismo mensaje/formato que ya usa `chmod` para archivo inexistente (no se inventa una frase nueva tipo "cannot access", para mantener consistencia con la convención ya establecida en este archivo, no con `coreutils` al pie de la letra).

### Hallazgo nuevo 2 — `ps` nunca imprime una fila de encabezado (front de formato genérico)

`handlePs` (`simulator.ts:174-180`) imprime únicamente filas de datos (`pid  name  status`), nunca una fila de cabecera. Cualquier `ps` real (`ps`, `ps aux`, `ps -ef`) siempre imprime una fila de encabezado antes de los datos — es lo primero que un usuario real reconoce como "tabla de verdad" vs. un volcado plano. Esto es puramente cosmético (nada en `ObjectiveCheck` lee el output de `ps`, sólo state.processes) y barato de arreglar.

**Fix:** agregar una fila de encabezado (`PID`/`NAME`/`STATUS`, mismo ancho de columnas `padEnd(8)`/`padEnd(20)` que ya usan las filas de datos) antes de las filas, sólo cuando hay al menos un proceso — el caso vacío sigue devolviendo el mensaje amigable `'No processes running.'` sin encabezado (agregar una tabla con encabezado y cero filas no aporta nada a un juego educativo).

### Hallazgo nuevo 3 — `ls` nunca muestra el carácter de tipo (`d`/`-`/`l`) que real `ls -l` siempre antepone

El campo `FileSystemEntry.permissions` almacena únicamente los 9 caracteres rwx (sin carácter de tipo inicial). `handleLs` (`simulator.ts:92-106`) imprime ese string de 9 caracteres tal cual, y compensa la ambigüedad de tipo con una `/` final para directorios y `-> target` para symlinks — pero real `ls -l` **siempre** antepone un carácter de tipo (`d`, `-`, `l`, etc.) a las 9 letras rwx, columna que aquí no existe en absoluto. Es el detalle más notorio para cualquiera que haya usado una terminal real: una entrada de directorio en este juego se ve `rwxr-xr-x  docs/` en vez de `drwxr-xr-x  docs/`.

Esto es puramente de renderizado — no toca el campo `permissions` almacenado (que sigue siendo el string de 9 caracteres que `chmod`/`cat`/`grep` ya leen/mutan, y que `PERMISSIONS_PATTERN` en `levelValidation.ts` sigue validando sin cambios), sólo cómo `handleLs` lo muestra.

**Fix:** `handleLs` antepone `entry.type === 'dir' ? 'd' : entry.type === 'symlink' ? 'l' : '-'` al string de permisos únicamente al construir la línea de salida. La `/` final en directorios y `-> target` en symlinks se mantienen tal cual (redundante con el nuevo carácter de tipo pero no incorrecto, y cambiar dos cosas de una vez por el mismo hallazgo no aporta valor adicional).

### Por qué no hay un "Wave 2b-iii" (fidelidad de output por tipo) separado

`oh-my-kube` dividió su Wave 2b en 3 frentes porque tenía 9 tipos de recurso compartiendo un formateador `get`/`describe` genérico que necesitaba graduarse tipo por tipo. Este motor no tiene un equivalente: sólo hay dos comandos "tabulares" (`ls`, `ps`), y ambos gaps de formato encontrados (hallazgos 2 y 3 arriba) son mejoras baratas de una función cada uno, no un frente grande de trabajo repetitivo. Se resuelven en esta misma spec en vez de crear una tercera spec artificial.

## Scope: 3 fixes

1. `handleChmod` desreferencia symlinks vía `resolveEntry` (como `cat`/`grep`), mutando la entrada real resuelta; error consistente en caso de cadena rota.
2. `handlePs` agrega una fila de encabezado antes de las filas de datos (sólo cuando hay procesos).
3. `handleLs` antepone el carácter de tipo (`d`/`-`/`l`) al string de permisos en cada línea.

## Explícitamente fuera de alcance

- Cualquier verbo, mecánica o nivel nuevo — esta ola es sólo fidelidad/hardening sobre lo que ya existe, no dominio nuevo (eso fue Wave 2a).
- Permisos de lectura/ejecución sobre directorios (`cd`/`ls`/`find` no verifican ningún bit de permiso de directorio hoy, sólo `cat`/`grep` verifican el bit de lectura de un archivo). Esto es una simplificación real y preexistente (documentada implícitamente por Wave 2a: "el chequeo de permisos sigue siendo sólo el bit de lectura del dueño"), y no un problema de *consistencia* entre comandos hermanos — los 4 (`ls`, `cd`, `cat`/`grep`, `find`) coinciden entre sí en no verificar permisos de directorio; sólo archivos individuales tienen el bit de lectura exigido, y sólo por `cat`/`grep`. Cambiar esto sería agregar un modelo de permisos de directorio que hoy no existe en ningún lado — alcance nuevo, no un bug.
- Mensaje de `ln`/`writeRedirect` en su fraseo exacto ("File exists", "Is a directory", etc.) — ya son razonablemente fieles y no hay inconsistencia interna que corregir; retocar fraseo sin un motivo concreto no es un "cheap win", es iterar por iterar.
- `-l`/otros flags de `ls`, columnas de owner/group/size — no hay modelo de usuario/grupo en `LinuxState` (Wave 2a lo marcó explícitamente fuera de alcance) y el tamaño de una entrada no está modelado; inventar esos valores sería fabricar datos, no fidelidad. La columna de fecha de modificación real se cubre en la spec 2b-ii (`2026-07-19-oh-my-linux-wave2b-ii-real-time-design.md`), que es el único campo nuevo genuinamente derivable del estado existente sin inventar nada.

## Risk check

- **`ObjectiveCheck` no lee output de `ps`/`ls` ni el string `permissions` directamente.** Se confirmó leyendo `objectives.ts` completo: los 6 variantes (`cwdEquals`, `commandRan`, `processStatus`, `envVar`, `fileContentEquals`, `symlinkTarget`) sólo leen `state.cwd`, `ranCommands`, `state.processes[pid].status`, `state.env[name]`, `state.filesystem[path].content`, y `state.filesystem[path].type`/`linkTarget`. Ninguno lee `state.filesystem[path].permissions` como string, ni el texto de salida de ningún comando. El cambio de `handleLs`/`handlePs` es 100% cosmético desde la perspectiva de cualquier `ObjectiveCheck`.
- **`chmod` sobre un symlink no lo usa ningún nivel.** Se confirmó grepeando los 17 JSON completos: `chmod` sólo aparece en hints apuntando a archivos regulares (nunca a un symlink ni a un directorio). Cambiar su comportamiento en ese caso no afecta ninguna solución scripteada existente.
- **`PERMISSIONS_PATTERN` (`levelValidation.ts:21`) no cambia** — sigue exigiendo exactamente 9 caracteres `[r-][w-][x-]` × 3. El carácter de tipo del hallazgo 3 es puramente de renderizado en `handleLs`, nunca se agrega al campo `permissions` almacenado ni a la validación de nivel.
- Se verificará empíricamente (no sólo se asume) corriendo `pnpm test` con la suite completa — incluyendo `src/levels/index.test.ts`, que registra los 17 niveles y re-ejecuta cada solución scripteada contra `checkAllObjectives` — después de cada tarea del plan de implementación.
