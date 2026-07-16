# oh-my-monitoring

Sexto juego del ecosistema oh-my-devops — aprendé Monitoring / Observability jugando, con un CLI simulado propio (`mon`).

## MVP actual

- Motor de comandos: `mon metrics`, `logs`, `alert create`, `alert list`, `ack`.
- Ejecución 100% síncrona y determinística — las métricas son fijas por nivel.
- 4 niveles básicos: inspección de métrica, alerta que dispara, ack, diagnóstico con logs.
- Solo terminal (xterm.js) — sin dashboard visual, sin edición de métricas ni reglas en vivo.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-monitoring-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
