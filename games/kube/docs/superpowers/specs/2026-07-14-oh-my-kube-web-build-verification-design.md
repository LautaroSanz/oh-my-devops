# oh-my-kube: Web Build Verification (Fase 1 de oh-my-devops)

## Context

`oh-my-kube` hoy corre como app de escritorio Tauri. El roadmap de `oh-my-devops` (Fase 1) marca "deploy web de oh-my-kube" como candidato fuerte: el hub necesita eventualmente un `gameUrl` real para linkear un demo jugable sin instalación. Al investigar el código antes de brainstormear la fase completa, se encontró que el terreno ya está mayormente allanado:

- `svelte.config.js` ya usa `adapter-static` con `fallback: "index.html"` — ya es un SPA estático standalone, no específico de Tauri.
- El único código que toca APIs de Tauri en todo `src/` es `saveToFile()`/`loadFromFile()` en `src/lib/stores/player.ts`, y ambas ya tienen `try { @tauri-apps/plugin-fs } catch { localStorage }` — en un navegador sin runtime de Tauri, el import falla al invocarse y cae automáticamente a `localStorage`.
- `vite.config.js` (puerto 1420, `strictPort`) y el CSP de `src-tauri/tauri.conf.json` son configuración de desarrollo/empaquetado de Tauri que no afecta el build de producción (`pnpm build`) ni un hosting web futuro.

Dado esto, no hace falta ninguna detección de plataforma ni cambio de arquitectura para que el juego funcione en un navegador. El ecosistema completo sigue marcado como privado (sin decisión de apertura pública) — se decidió no hacer ningún deploy público en esta fase; el deploy real queda pospuesto a la Fase N del roadmap general (lanzamiento open source).

## Scope

Verificación manual únicamente. Sin deploy, sin tests automatizados, sin cambios de código salvo que la verificación encuentre un bug real.

1. Correr `pnpm build` en `oh-my-kube` y confirmar que genera el SPA en `build/` sin errores.
2. Servir ese build con `pnpm preview` (ya existe en `package.json`) y abrirlo en un navegador real — no la ventana de Tauri.
3. Recorrido manual del flujo clave:
   - Jugar/completar al menos un nivel.
   - Confirmar que el progreso se guarda (revisar `localStorage['oh-my-kube-save']` en devtools).
   - Recargar la página y confirmar que el progreso persiste.
   - Revisar la consola del navegador: no debe haber errores no manejados (el `catch` de Tauri es esperado y silencioso; cualquier otro error es un hallazgo real).
4. Documentar el resultado de la verificación (qué funcionó, qué no).
5. Actualizar `docs/Roadmap.md` de `oh-my-devops`: Fase 1 pasa de "🔲 pendiente" a un estado que refleje "código verificado como web-ready, deploy pospuesto a Fase N".

## Fuera de alcance

- Deploy a cualquier hosting, público o privado.
- Tests automatizados (Playwright) — descartado explícitamente por el usuario a favor de verificación manual.
- Cambios de código, salvo que el paso 3 encuentre un bug real (en cuyo caso se documenta como hallazgo y se decide por separado si se arregla ahora o se anota como pendiente).
- Actualizar `gameUrl`/`gameStatus` del nodo `kubernetes` en `roadmap.ts` del hub — no hay URL real todavía porque no hay deploy.
- Cualquier trabajo de hosting/CSP/security headers para producción — se retoma cuando exista una decisión de deploy real (Fase N).

## Riesgos / consideraciones

Ninguno relevante — es una verificación de algo que, por el análisis de código, ya debería funcionar. El único riesgo es que la verificación manual descubra un gap no anticipado (por ejemplo, algún otro punto de la app que asuma silenciosamente el entorno Tauri); si eso pasa, se documenta como hallazgo y se decide el siguiente paso fuera de esta spec.

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación con los pasos de verificación concretos.
