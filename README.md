# oh-my-docker

Segundo juego del ecosistema [oh-my-devops](https://github.com/) — aprendé Docker jugando, en una terminal simulada.

## MVP actual

- Motor de comandos: `docker run`, `ps`, `stop`, `rm`, `logs`, `images`.
- 4 niveles básicos con objetivos declarativos, sin guardado de progreso.
- Sin Tauri por ahora — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-docker-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
