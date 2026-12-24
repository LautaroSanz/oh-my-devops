# oh-my-pipeline

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-pipeline.vercel.app)** · aprendé CI/CD jugando, disparando y observando la ejecución de un pipeline.

## Estado actual

- Motor de comandos: `pipeline trigger`, `status`, `logs`, `retry`, `approve`, `cancel`, `skip`, `artifacts`.
- Ejecución 100% síncrona y determinística — sin timers, sin `Math.random`.
- Dependencias entre stages (fan-out/fan-in), artefactos que pasan de un stage a otro, gates de aprobación N-de-M, stages cacheados y stages opcionales salteables.
- 17 niveles con objetivos declarativos: 4 básicos, 4 challenges (desbloqueados al completar los básicos) y 9 avanzados (desbloqueados al completar los challenges).
- Progresión completa: logros, puntaje con estrellas, guardado en `localStorage`.
- Terminal (xterm.js) + panel visual de stages, sin editor de pipelines todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-pipeline-mvp-design.md` para el diseño del MVP original, `docs/superpowers/specs/2026-07-16-oh-my-pipeline-wave1-progression-design.md` para la capa de progresión, y `docs/superpowers/specs/2026-07-19-oh-my-pipeline-wave2a-domain-depth-design.md` para las mecánicas de profundidad de dominio y los niveles avanzados.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
