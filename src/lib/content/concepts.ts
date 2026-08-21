export type ConceptId =
  | 'container'
  | 'namespace'
  | 'pod'
  | 'deployment'
  | 'labels-selectors'
  | 'service'
  | 'nodeport'
  | 'manifest'
  | 'configmap'
  | 'secret'
  | 'ingress'
  | 'crashloopbackoff'
  | 'imagepullbackoff'
  | 'oomkilled'
  | 'replicaset'
  | 'job'
  | 'cronjob'
  | 'daemonset'
  | 'statefulset'
  | 'resource-limits'
  | 'probes'
  | 'hpa'
  | 'rbac'
  | 'networkpolicy'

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
  'labels-selectors': {
    id: 'labels-selectors',
    title: 'Labels y selectores',
    explanation:
      'Acá está el mecanismo central de Kubernetes, y el que más confunde al principio: los recursos NO se conectan por nombre. Cada Pod lleva etiquetas (labels), como "app=web". Un Deployment o un Service declara un selector, como "buscá todo lo que tenga app=web", y se queda con lo que coincida en ese momento. Nada más. Por eso un Service llamado "web" no tiene ninguna relación especial con un Pod llamado "web-abc123": si las labels no coinciden con el selector, no se conocen. Y al revés: un Pod con cualquier nombre, si tiene la label correcta, entra. Un typo de una letra en un selector rompe la conexión sin dar ningún error — el Service simplemente se queda sin nadie a quien mandarle tráfico. En el grafo de topología lo ves directo: la flecha desaparece.',
  },
  service: {
    id: 'service',
    title: 'Service',
    explanation:
      'Los Pods van y vienen (se reinician, cambian de dirección interna), así que necesitan una puerta de entrada estable. Un Service es esa puerta: un nombre y dirección fijos que siempre apuntan a las copias de tu app que estén corriendo en ese momento. A los Pods que encontró se les llama sus "endpoints" — si el selector no coincide con ninguno, el Service existe pero no lleva a ninguna parte.',
  },
  nodeport: {
    id: 'nodeport',
    title: 'Tipos de Service',
    explanation:
      'No todos los Services se exponen igual. ClusterIP (el default) sólo es alcanzable desde adentro del cluster: sirve para que tus apps se hablen entre sí. NodePort abre un puerto en todas las máquinas del cluster, así que se puede entrar desde afuera — útil para probar, tosco para producción. LoadBalancer le pide al proveedor de cloud un balanceador de verdad con IP pública. La regla práctica: usá ClusterIP salvo que tengas una razón concreta para lo contrario.',
  },
  manifest: {
    id: 'manifest',
    title: 'Manifiestos y modo declarativo',
    explanation:
      'Hasta acá venías dando órdenes ("creá esto", "escalá aquello"): eso es el modo imperativo, cómodo para aprender y malo para trabajar. Un manifiesto es un archivo YAML que describe el estado que querés, y con "kubectl apply -f" le pedís a Kubernetes que se encargue de llegar ahí. La diferencia importa: el archivo se puede versionar en git, revisar en un PR y volver a aplicar tal cual en otro cluster. Aplicar el mismo manifiesto dos veces no duplica nada — es la misma descripción del mismo estado deseado.',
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
      'Un Secret es como un ConfigMap, pero pensado para datos sensibles: contraseñas, tokens, claves de acceso. Kubernetes los maneja con más cuidado (por ejemplo, nunca los muestra en texto plano al listarlos). Ojo con una confusión común: por defecto están codificados en base64, que no es lo mismo que encriptados — cualquiera con permiso de lectura los puede leer.',
  },
  ingress: {
    id: 'ingress',
    title: 'Ingress',
    explanation:
      'Un Ingress define cómo entra el tráfico de internet a tus Services — qué dominio y qué ruta (por ejemplo "miapp.com/api") va a cuál Service adentro del cluster. Es la puerta de entrada desde afuera hacia todo lo demás. Apunta a los Services por nombre, así que si el Service no existe o se renombró, el Ingress queda colgado.',
  },
  crashloopbackoff: {
    id: 'crashloopbackoff',
    title: 'CrashLoopBackOff',
    explanation:
      'Este estado significa: el contenedor arranca, se muere, Kubernetes lo reinicia, y se vuelve a morir. El "BackOff" es que Kubernetes espera cada vez más entre reintentos para no quemar el nodo. Es importante entender qué NO es: no es un problema de Kubernetes, es que tu app se está cayendo. La pista está siempre en los logs del contenedor ("kubectl logs"), no en la descripción del Pod. Causas típicas: falta una variable de entorno, no puede conectarse a la base, o el comando de arranque está mal.',
  },
  imagepullbackoff: {
    id: 'imagepullbackoff',
    title: 'ImagePullBackOff',
    explanation:
      'Kubernetes no pudo descargar la imagen del contenedor, así que nunca llegó a arrancarlo. A diferencia de CrashLoopBackOff, acá tu app es inocente: el problema está antes de que corra una sola línea de código. Casi siempre es una de tres cosas: el nombre o el tag de la imagen están mal escritos, la imagen es privada y falta la credencial, o el registry no responde. "kubectl describe pod" te dice cuál de las tres.',
  },
  oomkilled: {
    id: 'oomkilled',
    title: 'OOMKilled',
    explanation:
      'OOM es "Out Of Memory". El contenedor pidió más memoria que el límite que le pusiste, y el sistema lo mató en el acto — no hay aviso ni forma de que la app se defienda. Se distingue de un crash normal porque el motivo de terminación dice OOMKilled. Las dos salidas son distintas y hay que elegir bien: subir el límite (si la app de verdad necesita esa memoria) o arreglar la app (si tiene una fuga). Subir el límite para tapar una fuga sólo hace que el problema tarde más en aparecer.',
  },
  replicaset: {
    id: 'replicaset',
    title: 'ReplicaSet',
    explanation:
      'Entre un Deployment y sus Pods hay una capa intermedia que normalmente no vas a tocar: el ReplicaSet. Su único trabajo es mantener vivo un número exacto de Pods idénticos. El Deployment existe para gestionar ReplicaSets — cuando cambiás la imagen, crea uno nuevo y baja el viejo de a poco, y así logra un despliegue sin caída. Que te suene importa por una razón práctica: cuando las réplicas no aparecen, el error suele estar en el ReplicaSet (por ejemplo, su selector no matchea las labels del template) y no en el Deployment.',
  },
  job: {
    id: 'job',
    title: 'Job',
    explanation:
      'Un Deployment sirve para lo que tiene que estar corriendo siempre; un Job para lo que tiene que correr una vez y terminar bien: una migración de base de datos, un procesamiento por lotes, un backup. La diferencia clave está en qué significa "éxito": para un Deployment, un Pod que termina es una falla que hay que reiniciar; para un Job, es exactamente el objetivo. Un Job completado queda ahí con su registro, no se borra solo.',
  },
  cronjob: {
    id: 'cronjob',
    title: 'CronJob',
    explanation:
      'Un CronJob es un Job con horario: crea un Job nuevo cada vez que le toca. El horario se escribe con la sintaxis de cron, cinco campos que son minuto, hora, día del mes, mes y día de la semana. Por ejemplo "0 3 * * *" es todos los días a las 3 de la mañana. Dos cosas que muerden en la práctica: el horario va en la zona horaria del cluster (normalmente UTC, no la tuya), y si una ejecución se pasa de largo puede solaparse con la siguiente.',
  },
  daemonset: {
    id: 'daemonset',
    title: 'DaemonSet',
    explanation:
      'Un DaemonSet no lleva un número de réplicas: su regla es "una copia en cada nodo del cluster". Si mañana se suma un nodo, aparece un Pod ahí solo; si se va, se va con él. Sirve para lo que tiene que estar presente en toda máquina y no en un lugar cualquiera: recolectores de logs, agentes de métricas, plugins de red o de almacenamiento. Es infraestructura, no aplicación.',
  },
  statefulset: {
    id: 'statefulset',
    title: 'StatefulSet',
    explanation:
      'Los Pods de un Deployment son ganado, no mascotas: intercambiables, con nombres al azar, y da igual cuál se muere. Eso no funciona para una base de datos, donde cada réplica tiene sus propios datos y su propio rol. Un StatefulSet le da a cada Pod una identidad estable: nombres numerados y predecibles (web-0, web-1, web-2), que arrancan en orden y se dan de baja en orden inverso, y donde cada uno conserva su almacenamiento incluso si se reinicia. Si tu app guarda estado en disco, va acá.',
  },
  'resource-limits': {
    id: 'resource-limits',
    title: 'Requests y limits',
    explanation:
      'Son dos números distintos y confundirlos causa la mitad de los problemas de capacidad. El request es lo que tu Pod tiene garantizado, y es lo único que el planificador mira para decidir en qué nodo lo pone. El limit es el techo que no puede pasar. Se comportan distinto según el recurso: pasarse del limit de CPU sólo te frena (throttling), pasarse del de memoria te mata el contenedor en el acto (OOMKilled). Sin request, el planificador está adivinando; sin limit de memoria, un Pod con una fuga se puede llevar puesto todo el nodo.',
  },
  probes: {
    id: 'probes',
    title: 'Probes (liveness y readiness)',
    explanation:
      'Kubernetes no puede saber si tu app está sana mirándola de afuera, así que le pregunta. Y hay dos preguntas distintas que hacen cosas opuestas. La readiness probe pregunta "¿podés atender tráfico ahora?" — si dice que no, te saca de los endpoints del Service, pero te deja vivo. La liveness probe pregunta "¿estás vivo?" — si dice que no, te reinicia el contenedor. Confundirlas es peligroso: poner una liveness probe demasiado agresiva en una app que tarda en arrancar la deja reiniciándose para siempre, sin llegar nunca a estar lista.',
  },
  hpa: {
    id: 'hpa',
    title: 'HorizontalPodAutoscaler',
    explanation:
      'Un HPA ajusta solo la cantidad de réplicas de un Deployment según lo que esté midiendo, normalmente el uso de CPU: le das un mínimo, un máximo y un objetivo (por ejemplo, mantener la CPU al 70%), y él agrega o quita Pods para acercarse. "Horizontal" quiere decir más copias, no copias más grandes. Y depende de los requests: sin un request de CPU declarado no hay porcentaje contra el cual comparar, así que el HPA no tiene con qué decidir y no hace nada.',
  },
  rbac: {
    id: 'rbac',
    title: 'RBAC (Roles y RoleBindings)',
    explanation:
      'RBAC es cómo Kubernetes decide quién puede hacer qué, y se arma con dos piezas separadas a propósito. Un Role es una lista de permisos ("se puede leer y listar pods"), sin decir de quién. Un RoleBinding le pega ese Role a alguien concreto (un usuario, un grupo, una cuenta de servicio). Separarlos permite escribir el permiso una vez y dárselo a diez. Todo es acumulativo y no hay reglas de negación: si nada te da un permiso, no lo tenés, y ese es el default.',
  },
  networkpolicy: {
    id: 'networkpolicy',
    title: 'NetworkPolicy',
    explanation:
      'Por defecto en Kubernetes todos los Pods se pueden hablar con todos, lo que es cómodo y terrible para la seguridad. Una NetworkPolicy cierra eso, pero con una lógica que sorprende: en cuanto una policy selecciona un Pod, ese Pod pasa de "todo permitido" a "sólo lo que las policies permitan explícitamente". El cambio de default lo dispara la existencia de la policy. Otras dos cosas para tener presentes: elige a qué Pods aplica por labels, como todo lo demás; y no hace nada si el plugin de red del cluster no las implementa — se aplica en silencio y no filtra nada.',
  },
}

// Cada concepto se introduce en el primer nivel donde el jugador se lo cruza.
export const FIRST_LEVEL_FOR_CONCEPT: Record<ConceptId, string> = {
  container: 'basics-01',
  namespace: 'basics-01',
  pod: 'basics-03',
  deployment: 'workloads-01',
  // El primer momento en que el jugador tiene que confrontar un selector de verdad
  // es al exponer un Deployment: el Service elige sus pods por label, no por nombre.
  'labels-selectors': 'workloads-04',
  service: 'workloads-04',
  nodeport: 'workloads-05',
  configmap: 'config-01',
  secret: 'config-02',
  manifest: 'config-03',
  ingress: 'config-04',
  crashloopbackoff: 'debugging-01',
  imagepullbackoff: 'debugging-02',
  oomkilled: 'debugging-03',
  replicaset: 'debugging-04',
  job: 'advanced-01',
  cronjob: 'advanced-02',
  daemonset: 'advanced-03',
  statefulset: 'advanced-04',
  'resource-limits': 'advanced-05',
  probes: 'advanced-06',
  hpa: 'advanced-07',
  rbac: 'advanced-08',
  networkpolicy: 'advanced-09',
}
