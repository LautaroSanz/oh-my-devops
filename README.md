# oh-my-docker

Parte de [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops): diez juegos para aprender DevOps. **[Jugar online](https://oh-my-docker.vercel.app)** · aprendé Docker jugando, en una terminal simulada.

## Estado actual (Wave 1: progresión y enganche)

- Motor de comandos: `docker run`, `ps`, `stop`, `rm`, `logs`, `images`, `build`, `volume create`, `compose up`.
- 8 niveles: 4 "basics" + 4 "challenges" (más difíciles, combinan comandos, escenarios multi-contenedor y orden de limpieza). Los "challenges" se desbloquean al completar todos los "basics".
- Puntaje y estrellas (1-3) por nivel, según pistas usadas y cantidad de comandos vs. el límite del nivel.
- 7 logros, guardado de progreso en `localStorage` (sin Tauri — este repo nunca lo tuvo).
- Onboarding de bienvenida (carrusel de 3 pantallas), mostrado una sola vez.
- Los niveles JSON se validan en runtime al registrarse (`validateLevel`) — un nivel malformado falla fuerte con el id y los campos inválidos, en vez de castearse silenciosamente.

Ver `docs/superpowers/specs/2026-07-16-oh-my-docker-mvp-design.md` (MVP) y `docs/superpowers/specs/2026-07-16-oh-my-docker-wave1-progression-design.md` (esta ola) para el diseño completo y qué queda fuera de cada iteración.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # tests
pnpm check     # type-check
pnpm build     # build de producción
```
