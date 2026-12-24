# oh-my-networking

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-networking.vercel.app)** · aprendé Networking / redes jugando, con un CLI simulado tipo `net`.

## MVP actual

- Motor de comandos: `net dig`, `net ping`, `net fw allow`, `net fw deny`, `net fw list`.
- Ejecución 100% síncrona y determinística.
- 4 niveles básicos: primer dig, ping bloqueado por firewall default-deny, revocar una regla vieja, combo de mínimo privilegio.
- Solo terminal (xterm.js) — sin dashboard visual, sin topología de red editable.
- Sin Tauri — solo web (SvelteKit + `adapter-static`).

Ver `docs/superpowers/specs/2026-07-16-oh-my-networking-mvp-design.md` para el diseño completo y qué queda fuera de esta iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
