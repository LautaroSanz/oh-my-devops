---
tags: [spec, docs, oh-my-devops, contenido, linux, git, networking, helm, cicd, iac, monitoring, cloud]
fecha: 2026-07-15
estado: aprobado
proyecto: "[[oh-my-devops]]"
---

# oh-my-devops — Docs por nodo: nodos restantes (Fase 2)

> [!info] Contexto
> Tercera iteración de la Fase 2 del [[Roadmap]] ("Docs por nodo"), después de Kubernetes y Docker. Cierra la fase completa: cubre los 8 nodos que quedaban pendientes. Brainstormeada y aprobada el 2026-07-15. Ver [[2026-07-15-oh-my-devops-docs-docker-design]] para el precedente directo (mismo patrón de contenido, redactado desde cero) y [[2026-07-10-oh-my-devops-hub-design]] para el modelo de datos y la página de detalle ya implementados en Fase 0.

## Resumen

Escribir el resumen de docs para los 8 nodos que quedaban `coming-soon`: Linux & Terminal, Git & control de versiones, Networking básico, Helm / empaquetado, CI/CD, Infra as Code, Monitoring/Observability, Cloud básico. Ninguno tiene contenido fuente curado previo — mismo caso que Docker, se redacta desde cero a partir de conocimiento consolidado y estable de cada tema.

Se agrupan los 8 en un solo spec y un solo plan (a diferencia de Kubernetes/Docker, que tuvieron cada uno el suyo) porque es un cambio homogéneo: mismo archivo, mismo modelo de datos, misma decisión de fuente/formato repetida 8 veces. Separarlos en 8 specs casi idénticos no agregaría valor.

## Decisiones tomadas

1. **Fuente del contenido:** redactado directo (no adaptado de un glosario existente) para los 8 nodos, mismo tono y formato que Kubernetes/Docker — español rioplatense informal, analogías simples, sin jerga innecesaria. Sin verificación contra documentación oficial: son fundamentos estables de cada tema, con bajo riesgo de desalineación.
2. **Alcance de conceptos por nodo:** variable según lo que cada tema necesite (6 a 7 conceptos), en vez de forzar un número fijo — decisión explícita del usuario para priorizar cobertura real sobre uniformidad visual estricta con Kubernetes/Docker (que tienen 8).
3. **Formato:** texto plano, sin cambios al modelo de datos. `docsContent` sigue siendo `string` en los 8 nodos.
4. **Alcance:** los 8 nodos restantes de la Fase 2. Con esta iteración, la Fase 2 queda 10/10 completa.

## Contenido

Se agrega a `ROADMAP_NODES` en `src/lib/content/roadmap.ts`, un nodo a la vez, todos con `docsStatus: 'available'`:

### `linux` (7 conceptos)

```
Linux es el sistema operativo que corre la gran mayoría de servidores, contenedores y pipelines de CI/CD del mundo. La terminal es la forma de controlarlo escribiendo comandos en vez de hacer clicks — más rápida, más precisa, y la única forma de operar máquinas remotas sin interfaz gráfica. Estos son los conceptos clave para entenderlo:

Shell: La shell es el programa que lee los comandos que escribís en la terminal y se los pasa al sistema operativo (por ejemplo bash o zsh). Es el intérprete entre vos y el sistema — sin ella, la terminal sería solo una ventana vacía.

Filesystem: En Linux todo vive en un único árbol de carpetas que arranca en "/" (la raíz), sin letras de unidad como en Windows. Una ruta puede ser absoluta (empieza en "/", siempre apunta al mismo lugar) o relativa (parte de donde estás parado).

Permisos: Cada archivo tiene tres niveles de permiso (leer, escribir, ejecutar) para tres grupos (dueño, grupo, resto). Comandos como chmod cambian qué se puede hacer con un archivo, y chown cambia quién es el dueño.

Proceso: Un proceso es un programa corriendo en memoria, con su propio identificador (PID). Podés listarlos, matarlos o mandarlos a segundo plano — todo lo que corre en la máquina es un proceso.

Pipes y redirección: Un pipe conecta la salida de un comando con la entrada del siguiente, para encadenar herramientas simples en vez de escribir un programa grande. La redirección manda esa salida a un archivo en vez de a la pantalla.

Variables de entorno: Son valores (rutas, configuración, credenciales) disponibles para cualquier programa que corra en esa sesión, sin tener que pasarlos como argumento cada vez.

Gestor de paquetes: Instala, actualiza y borra software junto con todas sus dependencias, resolviendo conflictos de versiones automáticamente. apt, yum y pacman son ejemplos según la distribución.
```

### `git` (7 conceptos)

```
Git es el sistema de control de versiones que registra el historial completo de cambios de un proyecto, permite que varias personas trabajen en paralelo sin pisarse, y es la base de prácticamente todo flujo de trabajo de desarrollo moderno. Estos son los conceptos clave para entenderlo:

Repositorio: Un repositorio es la carpeta de tu proyecto más todo su historial de cambios guardado por Git. Podés tenerlo solo en tu máquina (local) o también en un servidor compartido (remoto).

Commit: Un commit es una "foto" de cómo estaba el proyecto en un momento dado, con un mensaje que explica qué cambió y por qué. Podés volver a cualquier commit anterior en cualquier momento.

Branch: Una rama es una línea de desarrollo independiente que parte de un punto del historial. Te deja probar cambios o trabajar en una funcionalidad sin afectar el código principal hasta que esté lista.

Merge: Un merge junta los cambios de dos ramas en una sola. Si ambas ramas tocaron las mismas líneas de forma distinta, Git pide que resuelvas ese conflicto a mano.

Staging area: Antes de hacer un commit, elegís qué cambios entran en él con git add — esa selección es el staging area. Te permite armar commits prolijos en vez de meter todos los cambios pendientes de una.

Remote: Un remoto es una copia del repositorio que vive en otro lugar, normalmente un servidor como GitHub. push sube tus commits locales al remoto; pull trae los commits que otros subieron.

Pull Request: Una Pull Request es una propuesta formal de traer los cambios de una rama a otra, pensada para que el equipo la revise y discuta antes de aceptarla.
```

### `networking` (7 conceptos)

```
Entender cómo se comunican las computadoras en una red es la base de casi todo en DevOps: desde por qué un contenedor no puede hablar con otro, hasta por qué un sitio no carga. Estos son los conceptos clave para entenderlo:

Dirección IP: Es el número único que identifica a un dispositivo dentro de una red, algo así como una dirección postal.

DNS: Traduce nombres fáciles de recordar (como google.com) a la dirección IP real de ese servidor. Es la "agenda de contactos" de internet.

Puerto: Identifica, dentro de una misma máquina, a qué servicio en particular va dirigido el tráfico de red (por ejemplo, el 80 para HTTP). Una IP te lleva a la máquina correcta; el puerto te lleva al programa correcto.

Protocolo (TCP/UDP): Define cómo se empaqueta y entrega la información. TCP confirma que cada paquete llegó bien y en orden; UDP no confirma nada, pero es más rápido.

HTTP/HTTPS: HTTP es el protocolo con el que un navegador le pide contenido a un servidor web. HTTPS es lo mismo, pero encriptado, para que nadie en el medio pueda leer o modificar lo que viaja.

Firewall: Es un filtro que decide qué tráfico de red puede entrar o salir de una máquina o red, según reglas definidas de antemano.

Load Balancer: Reparte el tráfico entrante entre varios servidores que hacen lo mismo, para que ninguno se sature y la app siga funcionando si uno se cae.
```

### `helm` (6 conceptos)

```
A medida que una aplicación en Kubernetes crece, sus archivos de configuración se multiplican y se vuelven tediosos de mantener a mano. Helm es el gestor de paquetes de Kubernetes: empaqueta todos esos archivos en una unidad reusable e instalable con un solo comando. Estos son los conceptos clave para entenderlo:

Chart: Es un paquete de Helm — una carpeta con todos los archivos de configuración necesarios para instalar una aplicación completa. El equivalente a un paquete de apt o npm, pero para Kubernetes.

Release: Es una instancia de un Chart ya instalada en un cluster, con un nombre propio. Podés instalar el mismo Chart varias veces y cada instalación es una Release independiente.

Values: Son los parámetros configurables de un Chart (por ejemplo, cuántas réplicas correr). Te dejan reusar el mismo Chart en distintos contextos sin tocar sus archivos internos.

Template: Los archivos de un Chart no son YAML fijo, sino plantillas con espacios donde se insertan los Values al momento de instalar.

Repository: Un lugar donde se publican y comparten Charts, para instalarlos por nombre en vez de escribirlos desde cero. El equivalente de Docker Hub, pero para Charts.

Rollback: Helm guarda el historial de cada Release, así que si una actualización sale mal podés volver a la versión anterior con un solo comando.
```

### `cicd` (6 conceptos)

```
CI/CD es la práctica de automatizar todo el camino que recorre un cambio de código, desde que se sube hasta que llega a producción, para detectar errores rápido y desplegar con confianza. Estos son los conceptos clave para entenderlo:

Integración Continua (CI): Es la práctica de correr automáticamente tests y validaciones cada vez que alguien sube un cambio de código, para detectar errores apenas aparecen.

Entrega/Despliegue Continuo (CD): Automatiza el paso de un cambio ya validado hacia un entorno. "Entrega" suele dejar el último paso a producción en manos de una persona; "Despliegue" continuo lo automatiza también.

Pipeline: Es la secuencia de pasos automatizados que atraviesa un cambio de código: compilar, testear, empaquetar, desplegar. Se define en un archivo versionado junto con el código.

Stage: Cada pipeline se divide en etapas — build, test, deploy — que corren en orden, y donde cada una solo arranca si la anterior terminó bien.

Runner/Agente: Es la máquina, contenedor o proceso que realmente ejecuta los pasos del pipeline.

Artifact: Es el resultado empaquetado de un pipeline — un binario, una imagen, un build listo — que se guarda para no reconstruirlo en cada etapa siguiente.
```

### `iac` (6 conceptos)

```
Infraestructura como Código es describir servidores, redes y demás recursos en archivos de configuración versionables, en vez de crearlos a mano haciendo clicks en una consola. Estos son los conceptos clave para entenderlo:

Declarativo vs. imperativo: Un enfoque imperativo describe los pasos para llegar a un resultado; uno declarativo describe el resultado final deseado y la herramienta decide cómo llegar ahí. La mayoría de las herramientas de IaC son declarativas.

Estado: Es el registro de qué recursos existen realmente y con qué configuración. Le permite a la herramienta comparar "lo que pedí" contra "lo que hay" y saber qué cambiar.

Provider: Es el plugin que le permite a la herramienta de IaC hablar con una plataforma específica (AWS, Google Cloud, Kubernetes).

Plan y Apply: Antes de modificar nada, la herramienta genera un plan que muestra exactamente qué va a crear, cambiar o borrar. Apply ejecuta ese plan.

Módulo: Empaqueta un grupo de recursos relacionados como una unidad reusable con sus propios parámetros.

Drift: Ocurre cuando la infraestructura real se modificó por fuera de la herramienta de IaC. Detectarlo es clave para que el archivo de configuración siga siendo la fuente de verdad real.
```

### `monitoring` (6 conceptos)

```
Monitoring y observability son las prácticas que permiten saber qué está pasando dentro de un sistema en producción — no solo si está "arriba" o "abajo", sino por qué se comporta como se comporta cuando algo sale mal. Estos son los conceptos clave para entenderlo:

Métrica: Un número medido a lo largo del tiempo — uso de CPU, requests por segundo, tiempo de respuesta. Sirve para ver tendencias y detectar cuándo algo se sale de lo normal.

Log: Un registro de eventos discretos que fue emitiendo la aplicación. Es el detalle fino al que recurrís cuando una métrica te dice que algo anda mal, pero no te dice qué.

Trace: Sigue el recorrido completo de una sola request a través de todos los servicios que tocó. Esencial en sistemas con muchos microservicios.

Alerta: Dispara una notificación automática cuando una métrica cruza un umbral definido, en vez de tener que estar mirando activamente.

Dashboard: Una pantalla que agrupa varias métricas relacionadas en un solo lugar, normalmente como gráficos.

SLA/SLO: Un SLO es un objetivo interno de qué tan bien tiene que funcionar un sistema. Un SLA es ese mismo compromiso, pero pactado formalmente con un cliente.
```

### `cloud` (6 conceptos)

```
La nube es alquilar cómputo, almacenamiento y otros servicios de infraestructura bajo demanda a un proveedor, en vez de comprar y mantener servidores propios. Estos son los conceptos clave para entenderlo:

Región y zona de disponibilidad: Una región es una ubicación geográfica del proveedor. Cada región se divide en zonas de disponibilidad — centros de datos físicamente separados — para que si uno falla, los demás sigan funcionando.

Instancia de cómputo: Una máquina virtual que alquilás por tiempo de uso, con la capacidad de CPU y memoria que elijas.

Almacenamiento: Guarda datos por fuera de una instancia específica, para que sobrevivan aunque la instancia se borre. Existen variantes: bloques, objetos, o bases de datos gestionadas.

Servicio gestionado: Una pieza de infraestructura que el proveedor opera, actualiza y escala por vos, a cambio de menos control fino sobre su configuración interna.

IAM: Controla quién puede hacer qué sobre qué recursos de la cuenta de nube. La base de la seguridad en la nube.

Autoescalado: Agrega o quita instancias automáticamente según la demanda real, en vez de dejar capacidad fija reservada todo el tiempo.
```

## Retoque de render

Ninguno. El `<p class="docs-content">` con `white-space: pre-line` ya existe desde la iteración de Kubernetes — cubre los 8 nodos sin cambios adicionales.

## Testing

Se agrega un caso por nodo a `src/lib/content/roadmap.test.ts` (mismo estilo que los tests de Kubernetes/Docker):
- `getNodeById(<id>).docsStatus` debe ser `'available'`
- `getNodeById(<id>).docsContent` debe ser un string no vacío

8 casos nuevos, uno por nodo: `linux`, `git`, `networking`, `helm`, `cicd`, `iac`, `monitoring`, `cloud`.

## Fuera de alcance

- Cualquier trabajo de fases futuras (juegos por nodo: `oh-my-docker`, `oh-my-pipeline`, `oh-my-iac`, etc.) — no se toca `gameUrl`/`gameStatus` de ningún nodo.
- Pipeline de markdown o modelo de datos estructurado por secciones.
- Actualizar el estado de "Juego" en la tabla de contenidos del Roadmap (sigue como estaba, esto es solo Docs).

## Siguiente paso

Invocar `writing-plans` para convertir esta spec en un plan de implementación con una tarea por nodo (8 tareas), ejecutado con `subagent-driven-development`. Al completarse, la Fase 2 queda 10/10 — actualizar el tracker del Roadmap para reflejarlo.
