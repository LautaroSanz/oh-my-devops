# oh-my-helm

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-helm.vercel.app)** · aprendé Helm / empaquetado jugando, con un CLI simulado tipo `helm`.

## MVP actual

- Motor de comandos: `helm install`, `upgrade`, `rollback`, `uninstall`, `list`, `history`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primera instalación, upgrade, rollback, uninstall.
- Solo terminal (xterm.js) — sin dashboard visual, sin gestión de repositorios, sin editor de values todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-helm-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
