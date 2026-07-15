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
  { id: 'docker', title: 'Docker', order: 4, docsStatus: 'coming-soon', gameStatus: 'coming-soon' },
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
