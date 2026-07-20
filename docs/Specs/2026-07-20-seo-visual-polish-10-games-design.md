---
tags: [spec, seo, accesibilidad, frontend, sveltekit, oh-my-devops]
fecha: 2026-07-20
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# Pulido de SEO + visual/a11y en los 10 juegos desplegados en Vercel

> [!info] Contexto
> Los 10 juegos (`oh-my-kube`, `oh-my-docker`, `oh-my-monitoring`, `oh-my-networking`, `oh-my-cloud`, `oh-my-git`, `oh-my-helm`, `oh-my-iac`, `oh-my-linux`, `oh-my-pipeline`) ya están desplegados y en vivo en `https://oh-my-*.vercel.app` (verificado 2026-07-20, los 10 en HTTP 200). El Hub (`oh-my-devops`) todavía no está deployado — eso es la Fase 2, fuera de alcance de esta spec, y ya tiene su propia spec/plan aprobados ("Hub v2 portfolio pivot") esperando ejecución.

## Resumen

Cada uno de los 10 juegos es una SPA de una sola ruta (SvelteKit + `adapter-static`, sin páginas internas que indexar) con un tema Catppuccin Mocha ya deliberado — no parten de un template genérico. El problema no es de diseño de fondo, es de pulido: SEO básicamente inexistente (sin meta description, sin Open Graph/Twitter cards, sin robots.txt, títulos genéricos, y `oh-my-kube` con el `<title>`/favicon default de Tauri sin tocar) y sin pasada de accesibilidad.

## Objetivos

- Cada juego tiene: `<title>` real y descriptivo, `<meta name="description">`, `theme-color` con el acento del juego, Open Graph + Twitter Card completos, `robots.txt` permisivo, favicon correcto (sin residuos de Tauri).
- Los 10 comparten una única imagen OG de marca del ecosistema (no una por juego) — el texto (`og:title`/`og:description`) es lo que diferencia cada link al compartirse.
- Pasada de accesibilidad: contraste, `:focus-visible` en interactivos, `aria-label` en botones solo-ícono, tamaño de touch target en mobile, respeto de `prefers-reduced-motion` donde haya animación.
- El tema visual (Catppuccin Mocha) no cambia — esto es pulido, no rediseño.

## Fuera de alcance

- Rediseño de layout/composición de cualquier juego.
- `sitemap.xml` — son SPAs de una sola ruta, no hay nada adicional que indexar.
- Analytics/tracking.
- Dominio propio — se mantienen los subdominios `*.vercel.app`.
- Cualquier cambio a la Fase 2 (Hub/landing page) — spec separada.

## Arquitectura

### Imagen OG compartida

Una sola tarjeta 1200×630 con la marca del ecosistema (eyebrow "oh-my-devops", título "Diez simuladores DevOps jugables en vivo", los 10 nombres como pills con los colores Catppuccin), generada una vez fuera del repo (HTML/CSS + captura con Playwright, sin agregar dependencias nuevas a ningún repo de juego) y copiada como `static/og.png` en cada uno de los 10 repos. El texto que distingue cada juego vive en `og:title`/`og:description`, no en la imagen.

### Meta tags (por juego, en `src/app.html`)

Reemplaza el `<head>` estático de cada repo por:

```html
<meta charset="utf-8" />
<link rel="icon" href="%sveltekit.assets%/favicon.svg" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="<acento-del-juego>" />
<title><Título real del juego></title>
<meta name="description" content="<1-2 frases de qué simula>" />
<meta property="og:type" content="website" />
<meta property="og:title" content="<mismo título>" />
<meta property="og:description" content="<misma descripción>" />
<meta property="og:image" content="/og.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="<mismo título>" />
<meta name="twitter:description" content="<misma descripción>" />
<meta name="twitter:image" content="/og.png" />
%sveltekit.head%
```

Título + descripción concretos por juego (contenido real, no placeholder):

| Repo | Título | Descripción |
|---|---|---|
| oh-my-linux | oh-my-linux — Terminal Linux simulada y jugable | Simulador de shell con comandos reales (ls, chmod, grep, find, pipes) en 17 niveles progresivos. |
| oh-my-git | oh-my-git — Simulador de Git jugable | Motor de comandos Git real (commit, branch, merge, rebase, cherry-pick) en 18 niveles con desbloqueo progresivo. |
| oh-my-docker | oh-my-docker — Simulador de Docker jugable | Motor de comandos Docker real (run, exec, compose) en 18 niveles sobre redes, volúmenes y ciclo de vida de imágenes. |
| oh-my-kube | oh-my-kube — Simulador de Kubernetes jugable | 40 niveles con verbos kubectl reales, desde lo básico hasta Jobs, HPA, RBAC y NetworkPolicy. |
| oh-my-helm | oh-my-helm — Simulador de Helm jugable | Ciclo de vida real de Helm (install, upgrade, rollback) en 18 niveles con dependencias entre charts. |
| oh-my-pipeline | oh-my-pipeline — Simulador de CI/CD jugable | Motor de pipelines con stages, artefactos y gates de aprobación, en 17 niveles con reloj simulado. |
| oh-my-iac | oh-my-iac — Simulador de Infraestructura como Código | CLI estilo Terraform (plan/apply/destroy, state, workspaces) en 17 niveles con bloqueo de estado. |
| oh-my-monitoring | oh-my-monitoring — Simulador de observabilidad | CLI propia de métricas, alertas y SLOs en 18 niveles con motor determinístico. |
| oh-my-cloud | oh-my-cloud — Simulador de infraestructura cloud | CLI de instancias, storage por tiers, IAM y autoescalado en 17 niveles. |
| oh-my-networking | oh-my-networking — Simulador de networking | CLI de red simulada (dig, ping, firewall) en 18 niveles con dependencias de alcance verificadas. |

### `robots.txt`

Un archivo idéntico en los 10 repos (`static/robots.txt`):

```
User-agent: *
Allow: /
```

### Favicon

`oh-my-kube` reemplaza el `favicon.png` de Tauri por un ícono propio; se elimina `svelte.svg`/`tauri.svg`/`vite.svg` de `static/` si no se usan en el código (verificar antes de borrar). El resto de los repos conserva su favicon actual si ya es propio — el pilot confirma cuál es el caso real.

### Pasada de accesibilidad

Checklist aplicado sobre los componentes existentes de cada juego (sin tocar layout):
- Contraste texto/fondo ≥ 4.5:1 (Catppuccin Mocha ya cumple en la mayoría; se corrige puntualmente si algún texto muted falla).
- `:focus-visible` visible en todo elemento interactivo (botones, niveles seleccionables).
- `aria-label` en botones que sólo tienen ícono.
- Touch targets ≥ 40px en controles de mobile.
- Si hay animaciones/transiciones, respetar `prefers-reduced-motion: reduce`.

## Ejecución

1. **Piloto en `oh-my-kube`**: aplica el checklist completo, corre `pnpm check && pnpm test`, hace build, redeploya a Vercel (`vercel --prod`), commitea y pushea a `master`.
2. **Fan-out paralelo a los otros 9 repos**: un agente por repo aplica el mismo patrón ya validado (mismos archivos: `app.html`, `static/robots.txt`, `static/og.png`, ajustes de a11y puntuales), verifica, redeploya y pushea — sin pausar a confirmar por repo (ya establecido como patrón para expansión de estos juegos).
3. **Verificación final**: `curl` a las 10 URLs, confirmar 200 y que el HTML servido contiene el nuevo `<title>`/meta OG.

## Testing

No hay tests unitarios de `app.html` (no es código Svelte testeable) — la verificación es `pnpm check` (typecheck no se ve afectado, son cambios de HTML/CSS estático) + `pnpm test` (suite existente no debe romperse) + smoke check manual del build.

## Riesgos / consideraciones

- Redeploy usa `vercel --prod` sin integración Git (mismo mecanismo ya usado para el deploy inicial) — cada redeploy es una acción pública, se verifica con `curl` después de cada uno.
- El favicon/OG compartido asume que ningún juego tiene ya un favicon de marca propia mejor que el genérico — el piloto lo confirma antes de generalizar al resto.
- Si algún repo tiene un `app.html` con estructura distinta a la de `oh-my-docker` (usada como referencia en esta spec), el agente de ese repo adapta el mismo contenido a su estructura real, no copia el diff a ciegas.

## Siguiente paso

Invocar `writing-plans` para el plan de implementación (piloto + fan-out) — ver `docs/Planes/2026-07-20-seo-visual-polish-10-games-plan.md`.
