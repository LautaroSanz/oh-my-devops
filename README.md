# oh-my-pipeline

Tercer juego del ecosistema [oh-my-devops](https://github.com/) — aprendé CI/CD jugando, disparando y observando la ejecución de un pipeline.

## MVP actual

- Motor de comandos: `pipeline trigger`, `status`, `logs`, `retry`, `approve`, `cancel`.
- Ejecución 100% síncrona y determinística — sin timers, sin `Math.random`.
- 4 niveles básicos con objetivos declarativos, sin guardado de progreso.
- Terminal (xterm.js) + panel visual de stages, sin editor de pipelines todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-pipeline-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
