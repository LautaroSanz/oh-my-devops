---
tags: [spec, docs, oh-my-devops, contenido, kubernetes]
fecha: 2026-07-14
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-devops — Docs por nodo: Kubernetes (Fase 2)

> [!info] Contexto
> Primera iteración de la Fase 2 del [[Roadmap]] ("Docs por nodo"). Brainstormeada y aprobada sección por sección el 2026-07-14. Ver [[2026-07-10-oh-my-devops-hub-design]] para el modelo de datos y la página de detalle ya implementados en Fase 0.

## Resumen

Escribir el resumen de docs para el nodo `kubernetes` — el único de los 10 nodos con contenido fuente curado ya disponible, en `src/lib/content/concepts.ts` de `oh-my-kube`. El resto de los nodos (Docker, Git, Linux, etc.) queda fuera de esta iteración: no tienen contenido de referencia curado todavía y escribirlos ahora sería investigar desde cero, sin el mismo respaldo de calidad.

## Decisiones tomadas

1. **Fuente del contenido:** se reusa y adapta el glosario de 8 conceptos ya escrito en `oh-my-kube` (`container`, `namespace`, `pod`, `deployment`, `service`, `configmap`, `secret`, `ingress`) en vez de redactar contenido nuevo desde documentación oficial. Evita duplicar esfuerzo y evita que el hub diga algo distinto de lo que ya enseña el juego.
2. **Formato:** texto plano, sin cambios al modelo de datos. `docsContent` sigue siendo `string` — no se introduce un pipeline de markdown ni una estructura por secciones (eso quedó explícitamente fuera de alcance en la spec de Fase 0, y se confirma que sigue sin hacer falta).
3. **Alcance:** solo el nodo `kubernetes` en esta iteración. Docker/Git/Linux quedan `docsStatus: 'coming-soon'`.

## Contenido

Se agrega a `ROADMAP_NODES` en `src/lib/content/roadmap.ts`, nodo `kubernetes`:

- `docsStatus: 'available'`
- `docsContent`: intro propia sobre qué es Kubernetes, seguida de las 8 explicaciones de `concepts.ts` reusadas casi textuales (cada una con el nombre del concepto como etiqueta en texto plano, sin markdown), separadas por doble salto de línea:

```
Kubernetes es la herramienta más usada para correr aplicaciones en contenedores a gran escala. Se encarga de mantenerlas corriendo, reiniciarlas si fallan, escalarlas según la demanda y exponerlas a la red, todo a partir de archivos de configuración declarativos en vez de pasos manuales. Estos son los conceptos clave para entenderlo:

Container: Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.

Namespace: Un Namespace es una forma de dividir un cluster de Kubernetes en "carpetas" separadas. Sirve para organizar recursos de distintos equipos o proyectos sin que se pisen entre sí, aunque estén corriendo en el mismo cluster.

Pod: Un Pod es la unidad más chica que corre en Kubernetes: es un contenedor (o un grupo chico de contenedores) que comparten red y almacenamiento. Cuando le pedís a Kubernetes que corra tu app, en el fondo siempre está creando uno o más Pods.

Deployment: Un Deployment le dice a Kubernetes "quiero N copias de este Pod corriendo todo el tiempo". Si una copia se cae, el Deployment crea otra automáticamente. Es la forma normal de correr una app que necesita estar siempre disponible.

Service: Los Pods van y vienen (se reinician, cambian de dirección interna), así que necesitan una puerta de entrada estable. Un Service es esa puerta: un nombre y dirección fijos que siempre apuntan a las copias de tu app que estén corriendo en ese momento.

ConfigMap: Un ConfigMap guarda configuración (valores, textos, archivos) por fuera del código de tu app, para poder cambiarla sin tener que reconstruir la aplicación. Por ejemplo, guardar en qué modo (producción o pruebas) tiene que arrancar.

Secret: Un Secret es como un ConfigMap, pero pensado para datos sensibles: contraseñas, tokens, claves de acceso. Kubernetes los maneja con más cuidado (por ejemplo, nunca los muestra en texto plano al listarlos).

Ingress: Un Ingress define cómo entra el tráfico de internet a tus Services — qué dominio y qué ruta (por ejemplo "miapp.com/api") va a cuál Service adentro del cluster. Es la puerta de entrada desde afuera hacia todo lo demás.
```

## Retoque de render

`docsContent` se renderiza hoy en `src/routes/roadmap/[tema]/+page.svelte` como un único `<p>{node.docsContent}</p>`, y HTML colapsa los saltos de línea dentro de un `<p>` — sin ajuste, el contenido de arriba se vería como un solo bloque de texto ilegible. Se agrega una clase (ej. `docs-content`) a ese `<p>` con `white-space: pre-line` para que los dobles saltos de línea se respeten como separación de párrafos. Es un cambio de una línea de CSS, no un cambio de modelo de datos ni un pipeline de markdown.

## Testing

Se agrega un caso a `src/lib/content/roadmap.test.ts` (mismo archivo y estilo que los tests de Fase 0):
- `getNodeById('kubernetes').docsStatus` debe ser `'available'`
- `getNodeById('kubernetes').docsContent` debe ser un string no vacío

## Fuera de alcance

- Docker, Git, Linux, y los demás nodos — quedan `docsStatus: 'coming-soon'`, futuras iteraciones de la Fase 2.
- Cualquier cambio de código o contenido en el repo `oh-my-kube`.
- Pipeline de markdown o modelo de datos estructurado por secciones.
- Actualizar `gameUrl`/`gameStatus` del nodo `kubernetes` (sigue atado a la Fase 1, deploy pospuesto a Fase N).

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación (dato de contenido → retoque de CSS → test → verificación).
