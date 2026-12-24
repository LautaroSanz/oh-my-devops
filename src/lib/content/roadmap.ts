export type NodeStatus = 'available' | 'coming-soon'

export interface RoadmapNode {
  id: string
  title: string
  order: number
  docsStatus: NodeStatus
  docsContent?: string
  gameStatus: NodeStatus
  gameUrl?: string
  repoUrl?: string
  demonstrates: string[]
}

export const ROADMAP_NODES: RoadmapNode[] = [
  {
    id: 'linux',
    title: 'Linux & Terminal',
    order: 1,
    docsStatus: 'available',
    docsContent: `Linux es el sistema operativo que corre la gran mayoría de servidores, contenedores y pipelines de CI/CD del mundo. La terminal es la forma de controlarlo escribiendo comandos en vez de hacer clicks — más rápida, más precisa, y la única forma de operar máquinas remotas sin interfaz gráfica. Estos son los conceptos clave para entenderlo:

Shell: La shell es el programa que lee los comandos que escribís en la terminal y se los pasa al sistema operativo (por ejemplo bash o zsh). Es el intérprete entre vos y el sistema — sin ella, la terminal sería solo una ventana vacía.

Filesystem: En Linux todo vive en un único árbol de carpetas que arranca en "/" (la raíz), sin letras de unidad como en Windows. Una ruta puede ser absoluta (empieza en "/", siempre apunta al mismo lugar) o relativa (parte de donde estás parado).

Permisos: Cada archivo tiene tres niveles de permiso (leer, escribir, ejecutar) para tres grupos (dueño, grupo, resto). Comandos como chmod cambian qué se puede hacer con un archivo, y chown cambia quién es el dueño.

Proceso: Un proceso es un programa corriendo en memoria, con su propio identificador (PID). Podés listarlos, matarlos o mandarlos a segundo plano — todo lo que corre en la máquina es un proceso.

Pipes y redirección: Un pipe conecta la salida de un comando con la entrada del siguiente, para encadenar herramientas simples en vez de escribir un programa grande. La redirección manda esa salida a un archivo en vez de a la pantalla.

Variables de entorno: Son valores (rutas, configuración, credenciales) disponibles para cualquier programa que corra en esa sesión, sin tener que pasarlos como argumento cada vez.

Gestor de paquetes: Instala, actualiza y borra software junto con todas sus dependencias, resolviendo conflictos de versiones automáticamente. apt, yum y pacman son ejemplos según la distribución.`,
    gameStatus: 'available',
    gameUrl: '/linux',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/linux',
    demonstrates: [
      'Shell simulada con verbos reales (ls, chmod, grep, find, ln) y sintaxis real de pipes y redirección',
      'Symlinks con desreferencia real en cd/cat/grep/chmod, y un reloj simulado con timestamps honestos en ls',
      '17 niveles con desbloqueo progresivo (básicos → desafíos → avanzado)',
    ],
  },
  {
    id: 'git',
    title: 'Git & control de versiones',
    order: 2,
    docsStatus: 'available',
    docsContent: `Git es el sistema de control de versiones que registra el historial completo de cambios de un proyecto, permite que varias personas trabajen en paralelo sin pisarse, y es la base de prácticamente todo flujo de trabajo de desarrollo moderno. Estos son los conceptos clave para entenderlo:

Repositorio: Un repositorio es la carpeta de tu proyecto más todo su historial de cambios guardado por Git. Podés tenerlo solo en tu máquina (local) o también en un servidor compartido (remoto).

Commit: Un commit es una "foto" de cómo estaba el proyecto en un momento dado, con un mensaje que explica qué cambió y por qué. Podés volver a cualquier commit anterior en cualquier momento.

Branch: Una rama es una línea de desarrollo independiente que parte de un punto del historial. Te deja probar cambios o trabajar en una funcionalidad sin afectar el código principal hasta que esté lista.

Merge: Un merge junta los cambios de dos ramas en una sola. Si ambas ramas tocaron las mismas líneas de forma distinta, Git pide que resuelvas ese conflicto a mano.

Staging area: Antes de hacer un commit, elegís qué cambios entran en él con git add — esa selección es el staging area. Te permite armar commits prolijos en vez de meter todos los cambios pendientes de una.

Remote: Un remoto es una copia del repositorio que vive en otro lugar, normalmente un servidor como GitHub. push sube tus commits locales al remoto; pull trae los commits que otros subieron.

Pull Request: Una Pull Request es una propuesta formal de traer los cambios de una rama a otra, pensada para que el equipo la revise y discuta antes de aceptarla.`,
    gameStatus: 'available',
    gameUrl: '/git',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/git',
    demonstrates: [
      'Motor de comandos con los verbos reales de git: add, commit, branch, merge, rebase, reset, cherry-pick, tag',
      'IDs de commit determinísticos y mensajes de salida calcados a los de git real (reset, push, rebase)',
      '18 niveles, con un test end-to-end sobre el DOM real verificando la cadena de desbloqueo',
    ],
  },
  {
    id: 'networking',
    title: 'Networking básico',
    order: 3,
    docsStatus: 'available',
    docsContent: `Entender cómo se comunican las computadoras en una red es la base de casi todo en DevOps: desde por qué un contenedor no puede hablar con otro, hasta por qué un sitio no carga. Estos son los conceptos clave para entenderlo:

Dirección IP: Es el número único que identifica a un dispositivo dentro de una red, algo así como una dirección postal.

DNS: Traduce nombres fáciles de recordar (como google.com) a la dirección IP real de ese servidor. Es la "agenda de contactos" de internet.

Puerto: Identifica, dentro de una misma máquina, a qué servicio en particular va dirigido el tráfico de red (por ejemplo, el 80 para HTTP). Una IP te lleva a la máquina correcta; el puerto te lleva al programa correcto.

Protocolo (TCP/UDP): Define cómo se empaqueta y entrega la información. TCP confirma que cada paquete llegó bien y en orden; UDP no confirma nada, pero es más rápido.

HTTP/HTTPS: HTTP es el protocolo con el que un navegador le pide contenido a un servidor web. HTTPS es lo mismo, pero encriptado, para que nadie en el medio pueda leer o modificar lo que viaja.

Firewall: Es un filtro que decide qué tráfico de red puede entrar o salir de una máquina o red, según reglas definidas de antemano.

Load Balancer: Reparte el tráfico entrante entre varios servidores que hacen lo mismo, para que ninguno se sature y la app siga funcionando si uno se cae.`,
    gameStatus: 'available',
    gameUrl: '/networking',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/networking',
    demonstrates: [
      'CLI de red simulada (net dig, net ping, net fw) con resolución de cadenas CNAME y reglas de firewall default-deny',
      '18 niveles con dependencias de alcance (reachability) verificadas por BFS',
      'Motor 100% determinístico, sin timers ni Math.random',
    ],
  },
  {
    id: 'docker',
    title: 'Docker',
    order: 4,
    docsStatus: 'available',
    docsContent: `Docker es la herramienta que popularizó los contenedores: empaqueta una aplicación junto con todo lo que necesita para correr, así se comporta igual en la laptop del desarrollador, en un servidor de pruebas o en producción. Es la base sobre la que después Kubernetes orquesta muchos contenedores a la vez. Estos son los conceptos clave para entenderlo:

Image: Una imagen es una plantilla de solo lectura con todo lo que necesita una aplicación para correr: código, dependencias, configuración por defecto. Es la "receta" a partir de la cual se crean contenedores — la misma imagen siempre produce contenedores idénticos.

Container: Un contenedor es una instancia en ejecución de una imagen: un proceso aislado del resto del sistema, con su propio sistema de archivos y red, pero corriendo directamente sobre el kernel de la máquina anfitriona (no es una máquina virtual). Podés crear, parar y borrar contenedores en segundos porque no arrancan un sistema operativo completo.

Dockerfile: Un Dockerfile es un archivo de texto con los pasos para construir una imagen: desde qué base partir, qué archivos copiar, qué dependencias instalar, qué comando correr al iniciar. Reemplaza el "instalá esto, después esto otro" manual por un proceso repetible y versionable.

Layer: Cada instrucción de un Dockerfile genera una capa, y Docker las cachea: si no cambiaste una instrucción ni lo que depende de ella, reusa la capa ya construida en vez de rehacerla. Por eso el orden de las instrucciones importa — poner lo que cambia menos (dependencias) antes que lo que cambia más (código propio) acelera los builds.

Volume: Los contenedores son descartables: si se borran, se pierde todo lo que escribieron en su sistema de archivos. Un volumen es almacenamiento que vive fuera del contenedor y sobrevive aunque el contenedor se borre y se recree — se usa para bases de datos, uploads, o cualquier dato que tenga que persistir.

Network: Docker crea redes virtuales para que los contenedores se hablen entre sí por nombre en vez de por IP, y para controlar qué queda expuesto hacia afuera. Por defecto, un contenedor no ve nada del exterior a menos que vos le mapees un puerto explícitamente.

Compose: Docker Compose describe en un solo archivo YAML un grupo de contenedores que trabajan juntos (la app, la base de datos, un cache) — con qué imagen corre cada uno, cómo se conectan, qué volúmenes usan. Con un solo comando levantás todo el grupo en vez de arrancar cada contenedor a mano.

Registry: Un registry es donde se guardan y se comparten las imágenes ya construidas, para no tener que reconstruirlas en cada máquina. Docker Hub es el registry público por defecto, pero también hay registries privados para imágenes internas de una empresa.`,
    gameStatus: 'available',
    gameUrl: '/docker',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/docker',
    demonstrates: [
      'Motor de comandos Docker real: run, exec, compose up/down con orden de dependencias topológico',
      'STATUS de docker ps con tiempo de actividad real, calculado desde un reloj simulado',
      '18 niveles cubriendo redes, volúmenes, variables de entorno y ciclo de vida de imágenes',
    ],
  },
  {
    id: 'kubernetes',
    title: 'Kubernetes',
    order: 5,
    docsStatus: 'available',
    docsContent: `Kubernetes es la herramienta más usada para correr aplicaciones en contenedores a gran escala. Se encarga de mantenerlas corriendo, reiniciarlas si fallan, escalarlas según la demanda y exponerlas a la red, todo a partir de archivos de configuración declarativos en vez de pasos manuales. Estos son los conceptos clave para entenderlo:

Container: Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.

Namespace: Un Namespace es una forma de dividir un cluster de Kubernetes en "carpetas" separadas. Sirve para organizar recursos de distintos equipos o proyectos sin que se pisen entre sí, aunque estén corriendo en el mismo cluster.

Pod: Un Pod es la unidad más chica que corre en Kubernetes: es un contenedor (o un grupo chico de contenedores) que comparten red y almacenamiento. Cuando le pedís a Kubernetes que corra tu app, en el fondo siempre está creando uno o más Pods.

Deployment: Un Deployment le dice a Kubernetes "quiero N copias de este Pod corriendo todo el tiempo". Si una copia se cae, el Deployment crea otra automáticamente. Es la forma normal de correr una app que necesita estar siempre disponible.

Service: Los Pods van y vienen (se reinician, cambian de dirección interna), así que necesitan una puerta de entrada estable. Un Service es esa puerta: un nombre y dirección fijos que siempre apuntan a las copias de tu app que estén corriendo en ese momento.

ConfigMap: Un ConfigMap guarda configuración (valores, textos, archivos) por fuera del código de tu app, para poder cambiarla sin tener que reconstruir la aplicación. Por ejemplo, guardar en qué modo (producción o pruebas) tiene que arrancar.

Secret: Un Secret es como un ConfigMap, pero pensado para datos sensibles: contraseñas, tokens, claves de acceso. Kubernetes los maneja con más cuidado (por ejemplo, nunca los muestra en texto plano al listarlos).

Ingress: Un Ingress define cómo entra el tráfico de internet a tus Services — qué dominio y qué ruta (por ejemplo "miapp.com/api") va a cuál Service adentro del cluster. Es la puerta de entrada desde afuera hacia todo lo demás.`,
    gameStatus: 'available',
    gameUrl: '/kube',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/kube',
    demonstrates: [
      'Verbos kubectl reales con salida fiel (get/describe/-o yaml)',
      '40 niveles, incluyendo Jobs, CronJobs, DaemonSets, HPA, RBAC y NetworkPolicy',
      'Historial de commits con disciplina spec → plan → TDD → code review en cada feature',
    ],
  },
  {
    id: 'helm',
    title: 'Helm / empaquetado',
    order: 6,
    docsStatus: 'available',
    docsContent: `A medida que una aplicación en Kubernetes crece, sus archivos de configuración se multiplican y se vuelven tediosos de mantener a mano. Helm es el gestor de paquetes de Kubernetes: empaqueta todos esos archivos en una unidad reusable e instalable con un solo comando. Estos son los conceptos clave para entenderlo:

Chart: Es un paquete de Helm — una carpeta con todos los archivos de configuración necesarios para instalar una aplicación completa. El equivalente a un paquete de apt o npm, pero para Kubernetes.

Release: Es una instancia de un Chart ya instalada en un cluster, con un nombre propio. Podés instalar el mismo Chart varias veces y cada instalación es una Release independiente.

Values: Son los parámetros configurables de un Chart (por ejemplo, cuántas réplicas correr). Te dejan reusar el mismo Chart en distintos contextos sin tocar sus archivos internos.

Template: Los archivos de un Chart no son YAML fijo, sino plantillas con espacios donde se insertan los Values al momento de instalar.

Repository: Un lugar donde se publican y comparten Charts, para instalarlos por nombre en vez de escribirlos desde cero. El equivalente de Docker Hub, pero para Charts.

Rollback: Helm guarda el historial de cada Release, así que si una actualización sale mal podés volver a la versión anterior con un solo comando.`,
    gameStatus: 'available',
    gameUrl: '/helm',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/helm',
    demonstrates: [
      'Ciclo de vida real de Helm: install, upgrade, rollback, uninstall, con historial de revisiones',
      'Columnas reales de helm list y helm history, incluyendo descripción por revisión',
      '18 niveles con dependencias entre charts y namespaces',
    ],
  },
  {
    id: 'cicd',
    title: 'CI/CD',
    order: 7,
    docsStatus: 'available',
    docsContent: `CI/CD es la práctica de automatizar todo el camino que recorre un cambio de código, desde que se sube hasta que llega a producción, para detectar errores rápido y desplegar con confianza. Estos son los conceptos clave para entenderlo:

Integración Continua (CI): Es la práctica de correr automáticamente tests y validaciones cada vez que alguien sube un cambio de código, para detectar errores apenas aparecen.

Entrega/Despliegue Continuo (CD): Automatiza el paso de un cambio ya validado hacia un entorno. "Entrega" suele dejar el último paso a producción en manos de una persona; "Despliegue" continuo lo automatiza también.

Pipeline: Es la secuencia de pasos automatizados que atraviesa un cambio de código: compilar, testear, empaquetar, desplegar. Se define en un archivo versionado junto con el código.

Stage: Cada pipeline se divide en etapas — build, test, deploy — que corren en orden, y donde cada una solo arranca si la anterior terminó bien.

Runner/Agente: Es la máquina, contenedor o proceso que realmente ejecuta los pasos del pipeline.

Artifact: Es el resultado empaquetado de un pipeline — un binario, una imagen, un build listo — que se guarda para no reconstruirlo en cada etapa siguiente.`,
    gameStatus: 'available',
    gameUrl: '/pipeline',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/pipeline',
    demonstrates: [
      'Motor de pipeline con dependencias fan-out/fan-in entre stages, artefactos y gates de aprobación N-de-M',
      'Validación de grafo de dependencias (ciclos, referencias colgantes) con un detector de punto fijo',
      '17 niveles y un reloj simulado con timing real por stage',
    ],
  },
  {
    id: 'iac',
    title: 'Infra as Code',
    order: 8,
    docsStatus: 'available',
    docsContent: `Infraestructura como Código es describir servidores, redes y demás recursos en archivos de configuración versionables, en vez de crearlos a mano haciendo clicks en una consola. Estos son los conceptos clave para entenderlo:

Declarativo vs. imperativo: Un enfoque imperativo describe los pasos para llegar a un resultado; uno declarativo describe el resultado final deseado y la herramienta decide cómo llegar ahí. La mayoría de las herramientas de IaC son declarativas.

Estado: Es el registro de qué recursos existen realmente y con qué configuración. Le permite a la herramienta comparar "lo que pedí" contra "lo que hay" y saber qué cambiar.

Provider: Es el plugin que le permite a la herramienta de IaC hablar con una plataforma específica (AWS, Google Cloud, Kubernetes).

Plan y Apply: Antes de modificar nada, la herramienta genera un plan que muestra exactamente qué va a crear, cambiar o borrar. Apply ejecuta ese plan.

Módulo: Empaqueta un grupo de recursos relacionados como una unidad reusable con sus propios parámetros.

Drift: Ocurre cuando la infraestructura real se modificó por fuera de la herramienta de IaC. Detectarlo es clave para que el archivo de configuración siga siendo la fuente de verdad real.`,
    gameStatus: 'available',
    gameUrl: '/iac',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/iac',
    demonstrates: [
      'CLI estilo Terraform: plan/apply/destroy, state, workspaces, variables con validación',
      'Dependencias entre recursos con orden inverso obligatorio en destroy',
      '17 niveles con módulos, interpolación de variables y bloqueo de estado',
    ],
  },
  {
    id: 'monitoring',
    title: 'Monitoring / Observability',
    order: 9,
    docsStatus: 'available',
    docsContent: `Monitoring y observability son las prácticas que permiten saber qué está pasando dentro de un sistema en producción — no solo si está "arriba" o "abajo", sino por qué se comporta como se comporta cuando algo sale mal. Estos son los conceptos clave para entenderlo:

Métrica: Un número medido a lo largo del tiempo — uso de CPU, requests por segundo, tiempo de respuesta. Sirve para ver tendencias y detectar cuándo algo se sale de lo normal.

Log: Un registro de eventos discretos que fue emitiendo la aplicación. Es el detalle fino al que recurrís cuando una métrica te dice que algo anda mal, pero no te dice qué.

Trace: Sigue el recorrido completo de una sola request a través de todos los servicios que tocó. Esencial en sistemas con muchos microservicios.

Alerta: Dispara una notificación automática cuando una métrica cruza un umbral definido, en vez de tener que estar mirando activamente.

Dashboard: Una pantalla que agrupa varias métricas relacionadas en un solo lugar, normalmente como gráficos.

SLA/SLO: Un SLO es un objetivo interno de qué tan bien tiene que funcionar un sistema. Un SLA es ese mismo compromiso, pero pactado formalmente con un cliente.`,
    gameStatus: 'available',
    gameUrl: '/monitoring',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/monitoring',
    demonstrates: [
      'CLI de observabilidad propia: métricas, alertas con ciclo de vida (pending/firing/resolved/silenced) y SLOs con presupuesto de error',
      'Reglas de alerta multi-condición y reglas de grabación (recording rules)',
      '18 niveles, motor 100% determinístico y sincrónico',
    ],
  },
  {
    id: 'cloud',
    title: 'Cloud básico',
    order: 10,
    docsStatus: 'available',
    docsContent: `La nube es alquilar cómputo, almacenamiento y otros servicios de infraestructura bajo demanda a un proveedor, en vez de comprar y mantener servidores propios. Estos son los conceptos clave para entenderlo:

Región y zona de disponibilidad: Una región es una ubicación geográfica del proveedor. Cada región se divide en zonas de disponibilidad — centros de datos físicamente separados — para que si uno falla, los demás sigan funcionando.

Instancia de cómputo: Una máquina virtual que alquilás por tiempo de uso, con la capacidad de CPU y memoria que elijas.

Almacenamiento: Guarda datos por fuera de una instancia específica, para que sobrevivan aunque la instancia se borre. Existen variantes: bloques, objetos, o bases de datos gestionadas.

Servicio gestionado: Una pieza de infraestructura que el proveedor opera, actualiza y escala por vos, a cambio de menos control fino sobre su configuración interna.

IAM: Controla quién puede hacer qué sobre qué recursos de la cuenta de nube. La base de la seguridad en la nube.

Autoescalado: Agrega o quita instancias automáticamente según la demanda real, en vez de dejar capacidad fija reservada todo el tiempo.`,
    gameStatus: 'available',
    gameUrl: '/cloud',
    repoUrl: 'https://github.com/LautaroSanz/oh-my-devops/tree/master/games/cloud',
    demonstrates: [
      'CLI de cloud: instancias, storage por tiers, IAM, autoescalado',
      '17 niveles, incluyendo un tier experto desbloqueado al completar los desafíos',
      'Motor 100% determinístico y sincrónico',
    ],
  },
]

export function getNodeById(id: string): RoadmapNode | undefined {
  return ROADMAP_NODES.find((n) => n.id === id)
}

export function getSortedNodes(): RoadmapNode[] {
  return [...ROADMAP_NODES].sort((a, b) => a.order - b.order)
}
