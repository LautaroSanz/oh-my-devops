export type NodeStatus = 'available' | 'coming-soon'

export interface RoadmapNode {
  id: string
  title: string
  order: number
  docsStatus: NodeStatus
  docsContent?: string
  gameStatus: NodeStatus
  gameUrl?: string
}

export const ROADMAP_NODES: RoadmapNode[] = [
  { id: 'linux', title: 'Linux & Terminal', order: 1, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'git', title: 'Git & control de versiones', order: 2, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'networking', title: 'Networking básico', order: 3, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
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
    gameStatus: 'coming-soon',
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
    gameStatus: 'coming-soon',
  },
  { id: 'helm', title: 'Helm / empaquetado', order: 6, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'cicd', title: 'CI/CD', order: 7, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'iac', title: 'Infra as Code', order: 8, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'monitoring', title: 'Monitoring / Observability', order: 9, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
  { id: 'cloud', title: 'Cloud básico', order: 10, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
]

export function getNodeById(id: string): RoadmapNode | undefined {
  return ROADMAP_NODES.find((n) => n.id === id)
}

export function getSortedNodes(): RoadmapNode[] {
  return [...ROADMAP_NODES].sort((a, b) => a.order - b.order)
}
