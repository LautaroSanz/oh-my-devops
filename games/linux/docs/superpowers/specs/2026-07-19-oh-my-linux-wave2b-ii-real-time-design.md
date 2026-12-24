---
tags: [spec, oh-my-linux, wave2b-real-time]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-linux — Wave 2b-ii: Tiempo simulado real (columna de modificación en `ls`)

## Contexto

Segundo frente de Wave 2b (el primero, bugs y cheap wins, está en `2026-07-19-oh-my-linux-wave2b-i-fidelity-fixes-design.md`). Este frente es el análogo directo de `oh-my-kube`'s Wave 2b-ii ("real simulated time" / `AGE` deja de ser siempre `0s`), adaptado al dominio de este motor.

Se auditó `filesystem.ts`/`simulator.ts` completos buscando específicamente: ¿el `ls`-equivalente de este motor (no hay flag `-l` — sólo existe un modo de listado, `ls` sin argumentos, que ya imprime permisos junto al nombre) muestra algún valor de tipo tiempo, real o falso? Respuesta: **no muestra ninguno, ni siquiera un placeholder falso.** `LinuxState` no tiene ningún campo de tiempo/reloj; `FileSystemEntry` no tiene ningún campo de fecha; `handleLs` (`simulator.ts:92-106`) sólo imprime `permisos  nombre`. No es un `0s`/fecha-fija-hardcodeada como en `oh-my-kube` — es una columna que directamente no existe. Esto confirma que el frente "hacer el tiempo real" aplica genuinamente aquí (no es un placeholder que ya "parece" real y sólo necesita descongelarse — hay que construir el campo desde cero), tal como autorizó explícitamente el brief de esta tarea.

`parseCommand('ls -la')` ya ignora cualquier flag extra (test `parser.test.ts:20-22`, `ignores extra arguments passed to ls`) — es decir, el único modo de `ls` que existe hoy ya se comporta, en su salida, más como un `ls -l` (muestra permisos por entrada) que como un `ls` desnudo (que en Unix real sólo muestra nombres). Por eso esta spec agrega la columna de tiempo al **único** modo de `ls` existente, sin introducir un flag `-l` nuevo (que sería una mecánica nueva, fuera de alcance de esta ola) — es aditivo sobre el modo que ya se comporta como "long listing".

## Decisiones de diseño

1. **Un solo campo nuevo de datos: `FileSystemEntry.modifiedAt?: number`.** Semántica idéntica a `mtime` real de Unix: el valor del reloj simulado en el momento en que el **contenido** de la entrada fue creado o modificado por última vez. Deliberadamente **no** se agrega ningún campo de tiempo a `ProcessEntry` — el brief de esta tarea pide explícitamente "un campo de modification-time en entradas de filesystem", y `ps` no muestra ninguna columna de tiempo hoy ni esta spec le agrega una (ver "Fuera de alcance").
2. **Un solo campo nuevo de reloj: `LinuxState.time?: number`.** Ambos campos nuevos (`modifiedAt`, `time`) son **opcionales**, no requeridos, específicamente para no tener que tocar ningún JSON de nivel: los 17 niveles existentes definen su `initialState`/`filesystem` sin estos campos, y como son opcionales, se leen con un default de `0` en cada punto de lectura (ver Scope §3) — cero necesidad de agregar `"time": 0`/`"modifiedAt": 0` a ningún archivo de nivel. Esto es más conservador que la alternativa (marcarlos requeridos y backfillear los 17 JSON), y evita cualquier riesgo de tocar un archivo de nivel por error.
3. **Un único punto de incremento síncrono y explícito, en `applyCommandLine`.** A diferencia de `oh-my-kube` (que engancha el tick al tope de `applyCommand`, un comando = una acción), este motor soporta pipelines (`cmd1 | cmd2 | ...`) y redirección (`> archivo`) como una construcción de **línea de comando**, no de comando individual — por lo que el punto de incremento único vive al tope de `applyCommandLine`, evaluado sobre la línea completa antes de ejecutar ninguna etapa:
   ```ts
   const TICK_SECONDS = 60
   const MUTATING_VERBS: ReadonlySet<LinuxVerb> = new Set(['chmod', 'kill', 'export', 'ln'])

   export function applyCommandLine(state: LinuxState, line: CommandLine): CommandResult {
     const isMutating = line.stages.some((s) => MUTATING_VERBS.has(s.verb)) || line.redirect !== undefined
     let currentState = isMutating ? { ...state, time: (state.time ?? 0) + TICK_SECONDS } : state
     // ... resto sin cambios, usando currentState en vez de state
   }
   ```
   Esto sigue siendo "un solo lugar en todo el código donde `state.time` se incrementa" (el requisito duro de la tarea), simplemente ese lugar es a nivel línea-de-comando en vez de a nivel comando-individual, porque así está estructurado este motor.
4. **`line.redirect !== undefined` cuenta como mutación, además de los 4 verbos.** Sin esto, `echo texto > archivo.txt` — el mecanismo principal de creación/modificación de archivos en las 9 niveles `advanced` (`advanced-01`, `advanced-02`, `advanced-09`) — nunca haría avanzar el reloj, porque `echo` en sí mismo no muta nada (sólo imprime texto; es la redirección adjunta la que escribe al filesystem). Sin este caso, la función quedaría prácticamente inútil para la mayoría de los niveles que sí crean/modifican archivos. Esto es consistente con la letra de la restricción dura ("gated to mutating verbs only — file creation/modification/permission changes"): una redirección es exactamente una modificación de archivo, aunque no sea, en sí, un "verbo".
5. **`cd` nunca tickea, aunque cambia `state.cwd`.** Navegar no crea ni modifica ni cambia permisos de nada — está explícitamente excluido por la letra de la restricción dura, y coincide con la intuición (mirar/moverse no debería "gastar" tiempo de la misma manera que escribir).
5b. **El tick se decide por la estructura de la línea parseada, no por si la ejecución termina en éxito o error.** `isMutating` se calcula antes de correr ninguna etapa, mirando únicamente `line.stages`/`line.redirect` — así que una línea como `cat noexiste.txt | kill 123` (falla en la primera etapa, nunca llega a ejecutar el `kill`) o una redirección que falla por apuntar a un directorio existente **igual** hace avanzar el reloj. Esto replica la misma decisión que ya tomó `oh-my-kube` en su Wave 2b-ii (tickea "antes de que corra el resto de la función", sin condicionar al resultado) — es más simple de razonar (una sola decisión estructural, no entrelazada con el resultado de la ejecución) y evita tener que decidir, caso por caso, qué constituye un "intento" válido de mutación.
6. **`chmod` NO actualiza `modifiedAt` de la entrada que modifica.** Unix real distingue `mtime` (tiempo de modificación de **contenido**) de `ctime` (tiempo de cambio de **metadata**, que sí se actualiza con `chmod`) — `ls -l` sin flags muestra `mtime`, no `ctime`. Como esta spec sólo modela un campo (`modifiedAt` ~ `mtime`), la implementación correcta y más fiel es que `chmod` avance el reloj global (`state.time`, porque igual es una acción que "toma tiempo" en la simulación) pero **no** re-estampe `modifiedAt` en la entrada que toca — exactamente el comportamiento de un `chmod` real. Esto es un detalle de fidelidad deliberado, no un descuido: si se estampara `modifiedAt` en cada `chmod`, el timestamp mostrado sería **menos** fiel a Unix real, no más.
7. **`ln` (crea un symlink) y una redirección exitosa (crea o modifica un archivo) sí estampan `modifiedAt: state.time`** en la entrada nueva/tocada — ambas son creación/modificación de contenido genuina.
8. **`kill`/`export` no tocan ningún `FileSystemEntry`**, así que no hay nada que estampar — sólo hacen avanzar el reloj global (Decisión 4 aplica igual: son verbos mutantes de *algo* en `LinuxState`, aunque ese algo no sea el filesystem).
9. **Formato de render: `HH:MM:SS` derivado puramente por aritmética entera de `modifiedAt`, sin `Date`/`Date.now()`.** Real `ls -l` muestra una fecha de calendario (`Jul 19 14:32`), pero fabricar mes/día/año con una fecha-base arbitraria sería inventar más de lo que este motor puede respaldar honestamente (un "epoch" ficticio no es más real que un contador). Un `HH:MM:SS` que crece de forma monótona y verdadera con cada tick (nunca usa el reloj de pared real, nunca es aleatorio, nunca es un placeholder fijo) cumple el objetivo de "reemplazar un valor ausente/falso por uno real derivado del estado" sin agregar complejidad de calendario no solicitada. `TICK_SECONDS = 60` hace que una solución de varios pasos (los niveles van de 1 a 7 comandos, `maxCommands` documentado por nivel) muestre progresión visible (`00:01:00`, `00:02:00`, ...) en vez de valores de un dígito casi indistinguibles de "siempre cero".
10. **`createLinuxState()` inicializa ambos campos explícitamente en `0`** (`time: 0` en el estado, `modifiedAt: 0` en la entrada raíz `/`) — no porque sea obligatorio (son opcionales), sino porque un estado recién creado en código (no proveniente de un nivel) debería ser explícito sobre su propio tiempo inicial.

## Scope

### 1. `src/lib/engine/filesystem.ts` — 2 campos opcionales nuevos

```ts
export interface FileSystemEntry {
  type: EntryType
  permissions: string
  content?: string
  linkTarget?: string
  modifiedAt?: number // simulated mtime: value of LinuxState.time when content was last created/modified
}

export interface LinuxState {
  filesystem: Record<string, FileSystemEntry>
  cwd: string
  processes: Record<string, ProcessEntry>
  env: Record<string, string>
  time?: number // simulated clock in seconds, advances only via applyCommandLine's single tick point
}
```

Ningún campo existente cambia de forma. `ProcessEntry`/`ParsedCommand`/`CommandLine`/`CommandResult` no cambian.

### 2. `src/lib/engine/simulator.ts` — reloj + estampado + render

- `createLinuxState()` agrega `time: 0` al estado y `modifiedAt: 0` a la entrada raíz.
- `MUTATING_VERBS`/`TICK_SECONDS` como constantes de módulo (Decisión 3).
- `applyCommandLine` gana el único punto de incremento (Decisión 3/4), reemplazando `state` por `currentState` en el resto de su cuerpo (loop de stages + redirect).
- `handleLn` agrega `modifiedAt: state.time` a la entrada symlink que crea.
- `writeRedirect` agrega `modifiedAt: state.time` (sin condicional — tanto creación como `>`/`>>` sobre un archivo existente cuentan como modificación de contenido) a la entrada que crea/reemplaza.
- `handleChmod` no cambia en absoluto respecto de la spec 2b-i (el spread `{...resolved.entry, permissions}` ya preserva cualquier `modifiedAt` existente sin tocarlo — Decisión 6 se cumple gratis, sin código adicional).
- `handleLs` agrega una función privada `formatSimTime(seconds: number): string` (HH:MM:SS, Decisión 9) y la inserta como columna entre el carácter-tipo+permisos (de la spec 2b-i) y el nombre: `` `${typeChar}${entry.permissions}  ${formatSimTime(entry.modifiedAt ?? 0)}  ${label}` ``.

### 3. Ningún cambio en `objectives.ts`, `levelManager.ts`, `levelValidation.ts`, ni en ningún JSON de nivel

Ningún `ObjectiveCheck` nuevo, ninguna validación nueva — los dos campos nuevos son opcionales y no se validan porque no son parte del contrato observable de un nivel (ver Risk check).

## Explícitamente fuera de alcance

- **Ninguna columna de tiempo en `ps`.** El brief de esta tarea pide el campo específicamente en "entradas de filesystem" — `ProcessEntry` no gana ningún campo de tiempo, y `handlePs` no cambia en esta spec (ya se le agregó un encabezado en 2b-i, sin relación).
- **Ningún flag nuevo de `ls`** (`-l`, `-t`, etc.) — el único modo de `ls` existente gana la columna; no se introduce sintaxis de flags nueva, que sería mecánica nueva.
- **Ninguna fecha de calendario (mes/día/año)** — sólo `HH:MM:SS` derivado por aritmética pura (Decisión 9).
- **`chmod` no estampa `modifiedAt`** — decisión deliberada de fidelidad (Decisión 6), no una omisión.
- **Ningún cambio de `maxCommands` en ningún nivel** — el tick no agrega ni quita comandos disponibles/necesarios, sólo cambia qué valor de tiempo se renderiza.
- **Ningún backfill de `"time"`/`"modifiedAt"` en los 17 JSON de nivel** — campos opcionales con default `0` en cada punto de lectura (Decisión 2).

## Risk check

- **Ningún `ObjectiveCheck` lee `time` ni `modifiedAt`.** Confirmado releyendo `objectives.ts` completo (los 6 variantes ya enumerados en la spec 2b-i) — ninguno referencia estos campos nuevos, ni output de texto de `ls`. Los 17 niveles no se ven afectados en su lógica de victoria.
- **Ningún nivel de los 17 define `time`/`modifiedAt` en su `initialState`** (confirmado leyendo los 17 archivos JSON completos) — todos obtienen el default `0` al leer, sin excepción ni caso especial.
- **`maxCommands` no se ve afectado** — el tick no cambia cuántos comandos hacen falta para resolver un nivel, sólo qué timestamp queda estampado en las entradas tocadas.
- **El punto de tick único no introduce ningún `Date.now()`/`setTimeout`/aleatoriedad** — `TICK_SECONDS` es una constante fija, `state.time` es un contador puramente derivado de cuántas líneas de comando mutantes se ejecutaron, 100% determinístico y reproducible (mismo input de comandos → mismo `state.time` final, siempre).
- Se re-confirmará empíricamente (no asumido) que las 17 pruebas de "solving X satisfies all its objectives" en `index.test.ts` siguen en verde después de implementar, junto con la suite completa y `pnpm check`.

## Siguiente paso

Plan de implementación combinado para 2b-i + 2b-ii en `docs/superpowers/plans/2026-07-19-oh-my-linux-wave2b-fidelity-and-time-plan.md` (un solo plan cubre ambas specs por su tamaño acotado — ver razonamiento en el propio plan).
