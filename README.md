# oh-my-git

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-git.vercel.app)** · aprendé Git / control de versiones jugando, con un CLI simulado que usa los verbos reales de `git`.

## MVP actual

- Motor de comandos: `git add`, `commit`, `branch`, `checkout`, `merge`, `log`.
- Ejecución 100% síncrona y determinística — IDs de commit secuenciales (`c1`, `c2`, ...), nunca hashes aleatorios.
- 4 niveles básicos: primer commit, crear y cambiar de rama, merge fast-forward, revisar historial.
- Solo terminal (xterm.js) — sin dashboard visual, sin editor de archivos, sin remotos ni Pull Requests todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-git-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
