---
tags: [spec, hub, oh-my-devops, frontend, sveltekit, portfolio]
fecha: 2026-07-19
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-devops — Hub v2: Pivot a Portfolio Público

> [!info] Contexto
> Segunda fase del Hub, construida sobre [[2026-07-10-oh-my-devops-hub-design]]. El objetivo del ecosistema cambió: de "roadmap interno de aprendizaje" a "muestra de portfolio DevOps/SysAdmin" (sin fecha límite, perfil generalista — inversión pareja en los 10 nodos, no profundidad en 2-3). Este es el primero de 4 sub-proyectos secuenciados para ese objetivo (los otros tres — READMEs case-study por repo, un capstone integrador, y un panel de "comando real equivalente" en los juegos con CLI inventada — quedan para después, cada uno con su propio ciclo de spec/plan).
>
> Se apoya además en una auditoría completa (misma conversación, 2026-07-19) que comparó los 10 juegos contra la escalera real de certificaciones de cada tecnología — esa auditoría es la fuente del contenido de `demonstrates` por nodo.

## Resumen

Actualiza el estado real de los 10 nodos del roadmap (todos los juegos ya están construidos — Wave 2a + Wave 2b completas al día de hoy, no "coming soon"), despliega los 10 juegos en Vercel con URLs jugables reales, y rota el enfoque narrativo del Hub: de "guía para el propio autor aprendiendo" a "portfolio público que demuestra habilidades reales a un visitante externo".

## Objetivos

- Reflejar el estado real de construcción de los 10 juegos en el modelo de datos (`gameStatus`, `gameUrl`)
- Desplegar los 10 juegos en Vercel vía CLI directa, sin vincular la cuenta de GitHub actual
- Agregar a cada nodo una sección de habilidades concretas que demuestra (`demonstrates`), y dejar preparado (sin valor todavía) el link al repo para cuando se decida abrirlo
- Rotar la copy del Hero y de las páginas de detalle de framing "alumno" a framing "portfolio"
- Mantener el resto de la arquitectura del Hub sin cambios (SvelteKit, `adapter-static`, paleta Catppuccin, `RoadmapSketch`)

## Fuera de alcance

- READMEs case-study por repo (sub-proyecto siguiente, separado)
- El capstone que integra varios juegos (sub-proyecto separado, más adelante)
- El panel "comando real equivalente" en los juegos con CLI inventada (sub-proyecto separado, más adelante)
- Dominio propio — los subdominios `*.vercel.app` alcanzan para esta fase
- CI/CD custom vía GitHub Actions — el auto-deploy nativo de Vercel alcanza, no hace falta un pipeline propio todavía
- Analytics / tracking de visitas
- Cambiar el contenido educativo (`docsContent`) de cada nodo — se mantiene tal cual

## Prerequisito: visibilidad de los repos

Los 10 juegos + `oh-my-devops` son hoy **privados** en GitHub (`LautaroSanz`, confirmado 2026-07-19) **y siguen privados en esta fase** — decisión explícita del usuario (2026-07-19): por ahora no se hacen públicos, y el deploy a Vercel no se conecta a la cuenta de GitHub actual. Esto es una decisión "por ahora", no definitiva — el plan no debe asumir que se revierte, pero tampoco cerrar la puerta a que pase más adelante (ver `repoUrl` opcional, abajo).

## Arquitectura

### Despliegue (Vercel) — deploy directo por CLI, sin integración Git

Dado que no se quiere vincular la cuenta de GitHub actual, el deploy **no** usa la integración nativa GitHub↔Vercel (que exige autorizar Vercel sobre una cuenta/org de GitHub). En su lugar, cada uno de los 10 repos de juego se despliega con **`vercel deploy`/`vercel --prod` desde la CLI**, ejecutado localmente desde la carpeta de cada proyecto: sube directamente el build ya generado (`pnpm build`), sin que Vercel necesite leer ni conectarse a ningún repositorio Git.

Consecuencias de este enfoque:
- **Sin auto-deploy en push.** Actualizar la versión en vivo de un juego requiere correr `vercel --prod` de nuevo manualmente desde ese repo — no hay CI disparado por `git push`. Aceptable para esta fase (YAGNI: no se construye automatización que dependa de un vínculo que explícitamente no se quiere todavía).
- **Login de Vercel sin OAuth de GitHub.** La CLI se autentica por email (o el método que Vercel ofrezca sin pasar por "Continuar con GitHub") — se decide al momento de ejecutar, es un detalle operativo, no arquitectónico.
- El código fuente permanece privado; solo el **build estático ya compilado** queda público en la URL de Vercel — es una distinción importante: la app en sí es pública (ese es el punto, para que se pueda jugar desde el Hub), pero no hay ninguna conexión, lectura, ni referencia desde Vercel hacia el repositorio o la cuenta de GitHub.

Todos los repos ya usan `@sveltejs/adapter-static`, así que el output de `pnpm build` es un directorio estático listo para `vercel deploy` sin configuración adicional.

URLs resultantes (subdominio por defecto):
```
https://oh-my-kube.vercel.app
https://oh-my-docker.vercel.app
https://oh-my-monitoring.vercel.app
https://oh-my-networking.vercel.app
https://oh-my-cloud.vercel.app
https://oh-my-git.vercel.app
https://oh-my-helm.vercel.app
https://oh-my-iac.vercel.app
https://oh-my-linux.vercel.app
https://oh-my-pipeline.vercel.app
https://oh-my-devops.vercel.app        (el Hub mismo)
```

Requiere una cuenta de Vercel del usuario (nueva o existente, sin importar el método de login elegido). La ejecución real de cada `vercel deploy` se confirma explícitamente antes de correrse — es una acción pública e infraestructural, no un cambio de código reversible con un `git revert`.

### Modelo de datos (`src/lib/content/roadmap.ts`)

```ts
export type NodeStatus = 'available' | 'coming-soon'

export interface RoadmapNode {
  id: string
  title: string
  order: number
  docsStatus: NodeStatus
  docsContent?: string
  gameStatus: NodeStatus
  gameUrl?: string
  repoUrl?: string         // NUEVO — opcional: sin valor mientras los repos sigan privados
  demonstrates: string[]   // NUEVO — 3-5 bullets de habilidades concretas que prueba el juego
}
```

- `gameStatus` pasa de `'coming-soon'` a `'available'` en los 10 nodos — todos están construidos hoy.
- `gameUrl` se completa con la URL real de Vercel de cada juego, una vez desplegado.
- `repoUrl` queda **opcional y sin valor** en esta fase — los repos siguen privados, no hay link real que dar. El campo existe ya en el tipo para no tener que volver a tocar el modelo de datos el día que se decida abrir algún repo; hasta entonces, la UI simplemente no renderiza el botón "Ver el código" cuando `repoUrl` es `undefined`.
- `demonstrates` se puebla con contenido derivado de la auditoría de certificaciones de esta misma conversación. Ejemplo concreto para `kubernetes`:
  ```ts
  demonstrates: [
    'Verbos kubectl reales, con salida fiel (get/describe/-o yaml)',
    'Wave 2a avanzada: Jobs, CronJobs, DaemonSets, HPA, RBAC, NetworkPolicy',
    'Historial de commits con disciplina spec → plan → TDD → code review en cada feature',
  ]
  ```
  El resto de los 9 nodos se completan con el mismo criterio al implementar (contenido real, no placeholder — verificado contra el estado actual de cada repo, no contra su README si está desactualizado).

`getNodeById` y `getSortedNodes` no cambian de firma.

### Nota de nombres: `id` del nodo vs. nombre del repo

El roadmap usa `id: 'cicd'` para el nodo de CI/CD, pero el repo real se llama `oh-my-pipeline` (confirmado en el filesystem). El plan de implementación arma `repoUrl`/`gameUrl` a partir del repo real, no de una interpolación automática `oh-my-${id}` — ese mapeo debe quedar explícito (una tabla chica `id → repoName`) para no romper con este único caso irregular.

### Página de detalle (`/roadmap/[tema]/+page.svelte`)

Estructura actualizada:
1. Título + `docsContent` (sin cambios)
2. Nueva sección "Qué demuestra este juego" — lista `demonstrates`
3. Footer con acción primaria "Jugar" (→ `gameUrl`) siempre presente; el botón secundario "Ver el código" (→ `repoUrl`) solo se renderiza si `repoUrl` tiene valor — en esta fase, para ningún nodo (repos privados), así que el footer queda con un solo botón hasta que eso cambie.

Con los 10 nodos en `gameStatus: 'available'`, la rama "Próximamente" de esta página deja de tener casos reales que la ejerciten. El plan de implementación decide si se limpia o se deja dormida para un futuro nodo 11 — es un detalle de implementación, no de diseño.

### Landing (`/+page.svelte`, `RoadmapSketch.svelte`)

Sin cambios estructurales. `RoadmapSketch` ya distingue visualmente nodos disponibles (verde) de "próximamente" (gris punteado); con los 10 nodos disponibles, esa distinción no tiene casos activos, pero el código de ambos estados se mantiene (no hay señal de que el ecosistema esté cerrado a 10 temas para siempre).

## Sistema visual / copy

Cambia el framing narrativo, no la paleta ni la tipografía — se mantiene Catppuccin Mocha + fuente hand-drawn para el roadmap, `system-ui` para el cuerpo (establecido en la spec original).

- **Hero**: de un mensaje en segunda persona dirigido al alumno ("Tu camino DevOps") a un mensaje dirigido a un visitante externo evaluando el proyecto — qué es este ecosistema, por qué existe (aprender DevOps a fondo construyendo simuladores reales), y que es jugable en vivo, no solo para leer.
- **Encabezado del roadmap**: se reformula en la misma dirección — de instrucción en segunda persona a descripción del ecosistema (ej. "Diez simuladores, un ecosistema"), manteniendo la metáfora visual del camino.
- El contenido educativo de cada `docsContent` no cambia — sigue hablándole a quien quiera aprender el concepto, sea un recruiter curioso o un futuro alumno real.

## Testing

- Actualizar `src/lib/content/roadmap.test.ts`: los tests que asumían `gameStatus: 'coming-soon'` en 9 de los 10 nodos pasan a esperar `'available'` en los 10; agregar test de que `demonstrates` es no vacío en los 10 nodos. `repoUrl` no se testea contra un valor todavía — solo que el tipo lo admite como opcional.
- Sin Playwright en esta fase, igual que en la spec original — se reevalúa si el Hub gana interactividad crítica que lo justifique.

## Riesgos / consideraciones

- El deploy a Vercel depende de que cada uno de los 10 juegos compile limpio con `pnpm build`. Los 10 pasaron su propia suite de tests hoy (auditoría de esta sesión), pero se verifica repo por repo antes de desplegar — no se asume por la auditoría previa.
- El build estático desplegado es público en su URL de Vercel (ese es el punto — que se pueda jugar desde el Hub), pero eso es distinto de exponer el código fuente o el historial de commits: sin integración Git, Vercel no tiene ninguna referencia al repositorio ni a la cuenta de GitHub. Si más adelante se decide abrir algún repo, ahí sí vale una revisión de que no haya secretos en el historial antes de cambiar la visibilidad — no aplica hoy.
- Sin auto-deploy en push, hay que acordarse de re-desplegar manualmente (`vercel --prod`) cada vez que se quiera reflejar un cambio nuevo en la versión pública — es un costo de mantenimiento a tener presente, no un problema de diseño.
- Si en el futuro se agrega un dominio propio, o se decide vincular Git para auto-deploy, el único cambio es de configuración de despliegue y el valor de `gameUrl`/`repoUrl` en los datos — sin impacto arquitectónico en el Hub.

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación: (1) verificar build limpio de los 10 juegos, (2) autenticar la CLI de Vercel sin vincular GitHub y desplegar cada uno (`vercel deploy`/`--prod`) para obtener URLs reales, (3) actualizar `roadmap.ts` con esas URLs + `demonstrates` por nodo (`repoUrl` queda sin valor), (4) actualizar página de detalle (botón "Ver el código" condicional) y tests, (5) actualizar copy del Hero/landing.
