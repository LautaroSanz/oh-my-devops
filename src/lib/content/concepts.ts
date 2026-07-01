export type ConceptId =
  | 'container'
  | 'namespace'
  | 'pod'
  | 'deployment'
  | 'service'
  | 'configmap'
  | 'secret'
  | 'ingress'

export interface ConceptEntry {
  id: ConceptId
  title: string
  explanation: string
}

export const CONCEPTS: Record<ConceptId, ConceptEntry> = {
  container: {
    id: 'container',
    title: 'Contenedor',
    explanation:
      'Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.',
  },
  namespace: {
    id: 'namespace',
    title: 'Namespace',
    explanation:
      'Un Namespace es una forma de dividir un cluster de Kubernetes en "carpetas" separadas. Sirve para organizar recursos de distintos equipos o proyectos sin que se pisen entre sí, aunque estén corriendo en el mismo cluster.',
  },
  pod: {
    id: 'pod',
    title: 'Pod',
    explanation:
      'Un Pod es la unidad más chica que corre en Kubernetes: es un contenedor (o un grupo chico de contenedores) que comparten red y almacenamiento. Cuando le pedís a Kubernetes que corra tu app, en el fondo siempre está creando uno o más Pods.',
  },
  deployment: {
    id: 'deployment',
    title: 'Deployment',
    explanation:
      'Un Deployment le dice a Kubernetes "quiero N copias de este Pod corriendo todo el tiempo". Si una copia se cae, el Deployment crea otra automáticamente. Es la forma normal de correr una app que necesita estar siempre disponible.',
  },
  service: {
    id: 'service',
    title: 'Service',
    explanation:
      'Los Pods van y vienen (se reinician, cambian de dirección interna), así que necesitan una puerta de entrada estable. Un Service es esa puerta: un nombre y dirección fijos que siempre apuntan a las copias de tu app que estén corriendo en ese momento.',
  },
  configmap: {
    id: 'configmap',
    title: 'ConfigMap',
    explanation:
      'Un ConfigMap guarda configuración (valores, textos, archivos) por fuera del código de tu app, para poder cambiarla sin tener que reconstruir la aplicación. Por ejemplo, guardar en qué modo (producción o pruebas) tiene que arrancar.',
  },
  secret: {
    id: 'secret',
    title: 'Secret',
    explanation:
      'Un Secret es como un ConfigMap, pero pensado para datos sensibles: contraseñas, tokens, claves de acceso. Kubernetes los maneja con más cuidado (por ejemplo, nunca los muestra en texto plano al listarlos).',
  },
  ingress: {
    id: 'ingress',
    title: 'Ingress',
    explanation:
      'Un Ingress define cómo entra el tráfico de internet a tus Services — qué dominio y qué ruta (por ejemplo "miapp.com/api") va a cuál Service adentro del cluster. Es la puerta de entrada desde afuera hacia todo lo demás.',
  },
}

// Maps each concept to the first level in the curriculum that introduces it.
export const FIRST_LEVEL_FOR_CONCEPT: Record<ConceptId, string> = {
  container: 'basics-01',
  namespace: 'basics-01',
  pod: 'basics-03',
  deployment: 'workloads-01',
  service: 'workloads-04',
  configmap: 'config-01',
  secret: 'config-02',
  ingress: 'config-04',
}
