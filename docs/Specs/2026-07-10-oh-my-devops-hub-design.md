---
tags: [spec, hub, oh-my-devops, frontend, sveltekit]
fecha: 2026-07-10
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-devops — Hub Design Spec

> [!info] Contexto
> Primer sub-proyecto del ecosistema oh-my-devops, brainstormeado y aprobado sección por sección el 2026-07-10. Ver [[Roadmap]] para el contexto general del ecosistema y [[2026-07-10-naming-y-estructura]] para las decisiones de naming/arquitectura previas.

## Resumen

Landing estática que unifica el ecosistema oh-my-devops: hero, roadmap visual interactivo con 10 nodos temáticos, y páginas de detalle por nodo con resumen de docs curado y estado del juego asociado. Sin backend, sin autenticación, sin tracking de progreso — ese scope queda deliberadamente afuera de esta fase.

## Objetivos

- Servir como landing/portfolio del ecosistema completo, aunque hoy solo un nodo (Kubernetes) tenga juego jugable
- Establecer el sistema de diseño y los patrones de datos que las fases siguientes van a reusar
- Quedar 100% privado (repo y contenido) hasta nueva decisión

## Fuera de alcance

- Cuentas de usuario / progreso de aprendizaje entre apps
- CMS o panel admin — las docs son archivos a mano
- Repo público / deploy público
- Contenido real de docs y juegos para 9 de los 10 nodos (son fases futuras independientes — ver [[Roadmap]])
- Dominio propio

## Arquitectura

### Stack

- SvelteKit + Svelte 5 (runes), TypeScript, Vite — mismo stack que `oh-my-kube`
- `@sveltejs/adapter-static` — deploy-agnostic, sin decisión de hosting todavía
- Vitest para tests de lógica de datos

### Estructura de repo

```
oh-my-devops/                    (nuevo repo, sibling de oh-my-kube)
├── src/
│   ├── routes/
│   │   ├── +page.svelte         # landing
│   │   └── roadmap/
│   │       └── [tema]/+page.svelte
│   ├── lib/
│   │   ├── content/
│   │   │   ├── roadmap.ts       # RoadmapNode[] — fuente de verdad
│   │   │   └── docs/            # {id}.md por nodo, cuando exista contenido
│   │   └── components/
│   │       ├── RoadmapSketch.svelte   # SVG interactivo
│   │       ├── NodeCard.svelte
│   │       └── Hero.svelte
│   └── app.css                  # paleta Catppuccin compartida con oh-my-kube
└── package.json
```

### Páginas

- `/` — Hero + roadmap visual embebido + grid de tarjetas por nodo (accesos rápidos)
- `/roadmap/[tema]` — detalle: resumen de docs (si existe) + estado del juego + botón "Jugar" (si existe `gameUrl`) o "Próximamente"

### Modelo de datos

```ts
interface RoadmapNode {
  id: string                  // 'docker', 'kubernetes', ...
  title: string
  order: number
  docsStatus: 'available' | 'coming-soon'
  docsFile?: string            // ruta a src/lib/content/docs/{id}.md, cuando exista
  gameStatus: 'available' | 'coming-soon'
  gameUrl?: string              // link externo al deploy del juego, cuando exista
}
```

10 nodos iniciales (ver tabla completa en [[Roadmap]]), todos con `docsStatus: 'coming-soon'` y `gameStatus: 'coming-soon'` excepto Kubernetes, que arranca con `gameStatus: 'available'` y `gameUrl` como placeholder hasta que exista deploy web de `oh-my-kube` (Fase 1 del roadmap general).

### Componente RoadmapSketch

SVG con estética "dibujada a mano" — reusa la técnica de bordes wobbly de `ClusterViewSketch.svelte` en `oh-my-kube` (paths con jitter determinístico por seed). Nodos como cajas conectadas con flechas punteadas animadas mostrando la progresión de aprendizaje. Cada nodo es clickeable → navega a `/roadmap/[id]`. Colores: verde para disponible, borde punteado gris para "próximamente".

## Sistema visual

- **Paleta:** Catppuccin Mocha, mismas variables que `oh-my-kube` (`--bg`, `--bg-surface`, `--blue`, `--green`, etc.) para cohesión de marca entre el hub y los juegos
- **Tipografía:** fuente hand-drawn (Comic Neue/Patrick Hand, mismo fallback stack que `ClusterViewSketch`) para títulos y nodos del roadmap; `system-ui` para el cuerpo de las páginas de docs, priorizando legibilidad sobre estilo ahí
- Evitar look de template genérico: jerarquía por contraste de escala, profundidad vía sombras/capas, estados de hover intencionales — no un grid plano de cards sin personalidad

## Testing

- Vitest: lógica de `roadmap.ts` (orden correcto, resolución de `docsStatus`/`gameStatus`, unicidad de `id`)
- Sin Playwright en esta fase — no hay suficiente interactividad crítica todavía como para justificarlo

## Deploy

- Build local con `pnpm build` + `pnpm preview` para revisión
- Sin hosting público hasta decisión explícita de abrir el proyecto (Fase N del [[Roadmap]])

## Riesgos / consideraciones

- El `gameUrl` de Kubernetes queda como placeholder hasta que exista deploy web de `oh-my-kube`. El plan de implementación debe decidir si el botón "Jugar" queda deshabilitado o si apunta a un mensaje "próximamente" mientras tanto.
- Compartir paleta/tipografía por copia manual (no por paquete compartido) es aceptable mientras el ecosistema tenga 2 proyectos. Si se suma un tercer juego, reevaluar extraer un paquete de design tokens compartido.

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación (setup del proyecto → modelo de datos → componente roadmap → landing → páginas de detalle → tests).
