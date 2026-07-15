---
tags: [spec, docs, oh-my-devops, contenido, docker]
fecha: 2026-07-15
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-devops — Docs por nodo: Docker (Fase 2)

> [!info] Contexto
> Segunda iteración de la Fase 2 del [[Roadmap]] ("Docs por nodo"), después de Kubernetes. Brainstormeada y aprobada sección por sección el 2026-07-15. Ver [[2026-07-14-oh-my-devops-docs-kubernetes-design]] para el precedente (mismo patrón de contenido) y [[2026-07-10-oh-my-devops-hub-design]] para el modelo de datos y la página de detalle ya implementados en Fase 0.

## Resumen

Escribir el resumen de docs para el nodo `docker`. A diferencia de Kubernetes, no existe un `oh-my-docker` con un glosario curado del que partir (Fase 3 del roadmap, todavía no arrancada) — el contenido se redacta desde cero, a partir de conocimiento consolidado y estable de los fundamentos de Docker (no depende de detalles de versión que puedan haber cambiado recientemente).

## Decisiones tomadas

1. **Fuente del contenido:** redactado directo (no adaptado de un glosario existente), mismo tono y formato que Kubernetes — español rioplatense informal, analogías simples, sin jerga innecesaria. Se descartó verificar contra la documentación oficial de Docker antes de escribir: los conceptos cubiertos son fundamentos estables del proyecto, con bajo riesgo de desalineación.
2. **Alcance de conceptos:** tour amplio de 8 conceptos (iguala el tamaño del resumen de Kubernetes): `Image`, `Container`, `Dockerfile`, `Layer`, `Volume`, `Network`, `Compose`, `Registry`.
3. **Formato:** texto plano, sin cambios al modelo de datos. `docsContent` sigue siendo `string`.
4. **Alcance del nodo:** solo `docker` en esta iteración. Git/Linux/el resto quedan `docsStatus: 'coming-soon'`.

## Contenido

Se agrega a `ROADMAP_NODES` en `src/lib/content/roadmap.ts`, nodo `docker`:

- `docsStatus: 'available'`
- `docsContent`: intro propia sobre qué es Docker, seguida de las explicaciones de los 8 conceptos, cada uno con su nombre como etiqueta en texto plano, separadas por doble salto de línea:

```
Docker es la herramienta que popularizó los contenedores: empaqueta una aplicación con todo lo que necesita para correr, así se comporta igual en la laptop del desarrollador, en un servidor de pruebas o en producción. Es la base sobre la que después Kubernetes orquesta muchos contenedores a la vez. Estos son los conceptos clave para entenderlo:

Image: Una imagen es una plantilla de solo lectura con todo lo que necesita una aplicación para correr: código, dependencias, configuración por defecto. Es la "receta" a partir de la cual se crean contenedores — la misma imagen siempre produce contenedores idénticos.

Container: Un contenedor es una instancia en ejecución de una imagen: un proceso aislado del resto del sistema, con su propio sistema de archivos y red, pero corriendo directamente sobre el kernel de la máquina anfitriona (no es una máquina virtual). Podés crear, parar y borrar contenedores en segundos porque no arrancan un sistema operativo completo.

Dockerfile: Un Dockerfile es un archivo de texto con los pasos para construir una imagen: desde qué base partir, qué archivos copiar, qué dependencias instalar, qué comando correr al iniciar. Reemplaza el "instalá esto, después esto otro" manual por un proceso repetible y versionable.

Layer: Cada instrucción de un Dockerfile genera una capa, y Docker las cachea: si no cambiaste una instrucción ni lo que depende de ella, reusa la capa ya construida en vez de rehacerla. Por eso el orden de las instrucciones importa — poner lo que cambia menos (dependencias) antes que lo que cambia más (código propio) acelera los builds.

Volume: Los contenedores son descartables: si se borran, se pierde todo lo que escribieron en su sistema de archivos. Un volumen es almacenamiento que vive fuera del contenedor y sobrevive aunque el contenedor se borre y se recree — se usa para bases de datos, uploads, o cualquier dato que tenga que persistir.

Network: Docker crea redes virtuales para que los contenedores se hablen entre sí por nombre en vez de por IP, y para controlar qué queda expuesto hacia afuera. Por defecto, un contenedor no ve nada del exterior a menos que vos le mapees un puerto explícitamente.

Compose: Docker Compose describe en un solo archivo YAML un grupo de contenedores que trabajan juntos (la app, la base de datos, un cache) — con qué imagen corre cada uno, cómo se conectan, qué volúmenes usan. Con un solo comando levantás todo el grupo en vez de arrancar cada contenedor a mano.

Registry: Un registry es donde se guardan y se comparten las imágenes ya construidas, para no tener que reconstruirlas en cada máquina. Docker Hub es el registry público por defecto, pero también hay registries privados para imágenes internas de una empresa.
```

## Retoque de render

Ninguno. El `<p>` de `src/routes/roadmap/[tema]/+page.svelte` ya usa la clase `docs-content` con `white-space: pre-line` desde la iteración de Kubernetes — los dobles saltos de línea de arriba ya se respetan sin cambios adicionales.

## Testing

Se agrega un caso a `src/lib/content/roadmap.test.ts` (mismo archivo y estilo que el test de Kubernetes):
- `getNodeById('docker').docsStatus` debe ser `'available'`
- `getNodeById('docker').docsContent` debe ser un string no vacío

## Fuera de alcance

- Git, Linux, y los demás nodos — quedan `docsStatus: 'coming-soon'`, futuras iteraciones de la Fase 2.
- Cualquier trabajo de la Fase 3 (`oh-my-docker`, el juego) — no se toca `gameUrl`/`gameStatus` del nodo `docker`.
- Pipeline de markdown o modelo de datos estructurado por secciones.

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación (dato de contenido → test → verificación). Sin retoque de render esta vez, el plan es más corto que el de Kubernetes.
