# oh-my-iac

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-iac.vercel.app)** · aprendé Infra as Code jugando, con un CLI simulado tipo Terraform.

## Estado actual

- Motor de comandos: `iac plan`, `apply`, `destroy`, `state`, `show`, `import`, `var set/list`, `workspace new/select/list`, `state lock/unlock`.
- Ejecución 100% síncrona y determinística.
- Profundidad de dominio (Ola 2a): dependencias entre recursos (`dependsOn`, con orden inverso obligatorio en `destroy` y bloqueo en `apply` si la dependencia no está resuelta), variables declaradas con validación (`allowedValues`) e interpolación `${var.NAME}` en `desiredAttributes`, módulos (tag de agrupación + `iac state --module`), workspaces con estado aislado por ambiente, y bloqueo de estado simulado (`iac state lock/unlock --force`).
- 17 niveles: 4 básicos + 4 desafíos + 9 avanzados (uno o dos por mecanismo nuevo, más un capstone que combina dependencias, variables y módulos).
- Progresión y enganche (Ola 1): logros, guardado de progreso en `localStorage`, puntaje por estrellas (1-3), tres niveles de desbloqueo por categoría (Básicos → Desafíos → Avanzado), onboarding de 4 pantallas.
- Solo terminal (xterm.js) — sin dashboard visual ni editor de configuración todavía (llegan en las próximas olas).
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-iac-mvp-design.md` (MVP), `docs/superpowers/specs/2026-07-16-oh-my-iac-wave1-progression-design.md` (Ola 1: progresión y enganche) y `docs/superpowers/specs/2026-07-19-oh-my-iac-wave2a-domain-depth-design.md` (Ola 2a: profundidad de dominio) para el diseño completo y qué queda fuera de cada iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
