# oh-my-linux

Sexto juego del ecosistema oh-my-devops — aprendé Linux y la terminal jugando, con una shell simulada que acepta comandos reales.

## Estado actual

- Motor de comandos: `ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export`, `grep`, `find`, `ln`, `echo` — sin verbo raíz compartido, como una terminal real.
- Pipes (`|`), redirección (`>`, `>>`) y expansión de variables de entorno (`$VAR`, `${VAR}`) — se pueden combinar comandos igual que en bash.
- Symlinks (`ln -s`) con desreferencia real en `cd`/`cat`/`grep`.
- Ejecución 100% síncrona y determinística — sin timers, sin `Math.random()`.
- 17 niveles en 3 categorías con desbloqueo progresivo: 4 `basics` → 4 `challenges` (se destraban al completar los básicos) → 9 `advanced` (se destraban al completar los challenges), enseñando pipes/redirección/`grep`/`find`/symlinks/variables.
- Logros, puntaje por estrellas, pistas incrementales y guardado de progreso en `localStorage`.
- Solo terminal (xterm.js) — sin dashboard visual, sin editor de archivos, sin modelo de usuarios/grupos.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-linux-mvp-design.md` (MVP), `2026-07-16-oh-my-linux-wave1-progression-design.md` (logros/guardado/estrellas) y `2026-07-19-oh-my-linux-wave2a-domain-depth-design.md` (pipes/redirección/grep/find/symlinks/variables) para el diseño completo de cada iteración y qué queda fuera de cada una.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
