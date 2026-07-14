---
tags: [decision, naming, arquitectura]
fecha: 2026-07-10
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# Decisión: Naming y estructura del ecosistema

> [!note] Contexto
> Surge de una sesión de brainstorming sobre cómo escalar `oh-my-kube` hacia un ecosistema de aprendizaje DevOps completo, con doble objetivo de portfolio profesional y recurso open source futuro.

## Decisiones tomadas

1. **Naming del hub:** `oh-my-devops`. Continúa la línea de `oh-my-kube`, deja claro que es el hub que reúne todos los proyectos `oh-my-*`.

2. **Estructura de repos:** polyrepo, no monorepo. Cada juego (`oh-my-kube`, futuros `oh-my-docker`, etc.) mantiene su propio repo independiente. El hub (`oh-my-devops`) es un repo aparte que linkea hacia cada uno. Razón: cada proyecto puede mostrarse como pieza de portfolio individual, tener su propia visibilidad/estrellas en GitHub, y ser clonado sin traer el resto del ecosistema.

3. **Documentación:** vault de Obsidian dedicada en `PROYECTOS/oh-my-devops/`, separada de la vault que tendría cada juego individual (si llegara a necesitarla). Sigue la convención estándar: `Specs/`, `Decisiones/`, `Postmortems/`, `Referencias/`, más un `Roadmap.md` en la raíz como documento vivo de proceso.

4. **Modelo de contenido por nodo:** cada tema del roadmap (Docker, Kubernetes, CI/CD, etc.) tiene dos componentes **independientes**: un resumen de docs curado (en base a documentación oficial) y un juego interactivo. No están acoplados — un nodo puede tener docs sin tener juego, y viceversa. Esto permite avanzar contenido en paralelo sin bloquear por desarrollo de juegos.

5. **Todo privado por ahora.** Ni el código ni el contenido se publican o se hostean públicamente hasta que el usuario tome una decisión explícita de abrir el proyecto (ver Fase N en [[Roadmap]]).

## Alternativas consideradas y descartadas

- **Monorepo:** se descartó por preferencia del usuario de mantener cada app como proyecto de portfolio independiente, a pesar del mayor esfuerzo de mantenimiento que implica duplicar configuración entre repos.
- **Marca personal en vez de "oh-my-devops"** (ej. "Lautaro Sanz — DevOps Lab"): se descartó a favor de continuar la identidad ya establecida por `oh-my-kube`.
- **DevOps Dojo** como nombre alternativo: descartado, se prefirió la coherencia de naming con el juego ya existente.
