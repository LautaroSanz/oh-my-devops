# oh-my-linux

Sexto juego del ecosistema oh-my-devops — aprendé Linux y la terminal jugando, con una shell simulada que acepta comandos reales.

## MVP actual

- Motor de comandos: `ls`, `cd`, `cat`, `chmod`, `ps`, `kill`, `export` — sin verbo raíz compartido, como una terminal real.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: navegación de archivos, permisos, procesos, variables de entorno.
- Solo terminal (xterm.js) — sin dashboard visual, sin editor de archivos, sin modelo de usuarios/grupos todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-linux-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
