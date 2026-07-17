# oh-my-iac

Cuarto juego del ecosistema [oh-my-devops](https://github.com/) — aprendé Infra as Code jugando, con un CLI simulado tipo Terraform.

## Estado actual

- Motor de comandos: `iac plan`, `apply`, `destroy`, `state`, `show`, `import`.
- Ejecución 100% síncrona y determinística.
- 8 niveles: 4 básicos (primer apply, drift, destroy, import) + 4 desafíos (multi-recurso mezclado, doble drift, destroy con ordenamiento tipo dependencia, migración completa).
- Progresión y enganche (Ola 1): logros, guardado de progreso en `localStorage`, puntaje por estrellas (1-3), desbloqueo de "Desafíos" al completar todos los "Básicos", onboarding de 4 pantallas.
- Solo terminal (xterm.js) — sin dashboard visual ni editor de configuración todavía (llegan en las próximas olas).
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-iac-mvp-design.md` (MVP) y `docs/superpowers/specs/2026-07-16-oh-my-iac-wave1-progression-design.md` (Ola 1: progresión y enganche) para el diseño completo y qué queda fuera de cada iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
