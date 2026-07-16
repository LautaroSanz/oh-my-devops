# oh-my-iac

Cuarto juego del ecosistema [oh-my-devops](https://github.com/) — aprendé Infra as Code jugando, con un CLI simulado tipo Terraform.

## MVP actual

- Motor de comandos: `iac plan`, `apply`, `destroy`, `state`, `show`, `import`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primer apply, drift, destroy, import.
- Solo terminal (xterm.js) — sin dashboard visual ni editor de configuración todavía.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-iac-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
