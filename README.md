# oh-my-monitoring

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-monitoring.vercel.app)** · aprendé Monitoring / Observability jugando, con un CLI simulado propio (`mon`).

## MVP (Fase 6)

- Motor de comandos: `mon metrics`, `logs`, `alert create`, `alert list`, `ack`.
- Ejecución 100% síncrona y determinística — las métricas son fijas por nivel.
- Solo terminal (xterm.js) — sin dashboard visual, sin edición de métricas ni reglas en vivo.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-monitoring-mvp-design.md` para el diseño completo del MVP.

## Wave 1 — Progresión y enganche

- **8 niveles**: 4 `basics` (como el MVP) + 4 `challenges` nuevos de triage multi-alerta, bloqueados hasta completar los `basics`.
- **Logros** (`src/lib/gamification/achievements.ts`): `first-alert`, `first-ack`, `metric-watcher`, `all-levels`, `perfectionist`.
- **Puntaje de 1 a 3 estrellas** (`src/lib/game/scoring.ts`) según pistas usadas y comandos vs. el presupuesto (`maxCommands`) de cada nivel.
- **Guardado de progreso en `localStorage`** (`src/lib/stores/player.ts`) — sin Tauri, síncrono.
- **Onboarding** de 3 pantallas, mostrado una sola vez.
- **Validación runtime de niveles** (`src/lib/game/levelValidation.ts`): cada nivel JSON se valida al registrarse — un nivel mal formado hace `console.error` y lanza, en vez de fallar silenciosamente.

Ver `docs/superpowers/specs/2026-07-16-oh-my-monitoring-wave1-progression-design.md` para el diseño completo de esta ola y qué queda fuera (dashboard visual, editor de config en vivo y profundidad de dominio son las próximas 3 olas).

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
