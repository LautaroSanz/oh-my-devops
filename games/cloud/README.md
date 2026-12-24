# oh-my-cloud

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-cloud.vercel.app)** · aprendé Cloud básico jugando, con un CLI simulado propio (`cloud`).

## MVP actual

- Motor de comandos: `cloud instance create/stop/list`, `cloud storage create`, `cloud iam grant`, `cloud autoscale set`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primera instancia, apagar una instancia (ahorro de costos), otorgar un rol IAM, configurar autoescalado.
- Solo terminal (xterm.js) — sin dashboard visual, sin billing simulado, sin verbo para borrar instancias todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-cloud-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
