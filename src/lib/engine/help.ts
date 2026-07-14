import type { CommandResult, ClusterState } from './resources'

const GENERAL_HELP = `\x1b[1;36moh-my-kube\x1b[0m — Comandos disponibles

\x1b[1mComandos básicos:\x1b[0m
  kubectl get <recurso>              Listar recursos (pods, deployments, services...)
  kubectl describe <recurso> <nombre> Ver detalles de un recurso
  kubectl create <recurso> <nombre>  Crear un recurso nuevo
  kubectl delete <recurso> <nombre>  Eliminar un recurso
  kubectl apply -f <archivo.yaml>    Crear/actualizar desde un archivo YAML

\x1b[1mComandos de trabajo:\x1b[0m
  kubectl run <nombre> --image=<img>                 Crear un pod directamente
  kubectl create deployment <nombre> --image=<img>   Crear un deployment
  kubectl scale deployment <nombre> --replicas=N     Escalar un deployment
  kubectl expose deployment <nombre> --port=N        Exponer un deployment como service
  kubectl logs <pod>                                 Ver logs de un pod

\x1b[1mComandos de configuración:\x1b[0m
  kubectl create namespace <nombre>                  Crear un namespace
  kubectl config set-context --namespace=<nombre>    Cambiar de namespace

\x1b[1mRecursos disponibles:\x1b[0m
  pods (po)        deployments (deploy)   services (svc)
  configmaps (cm)  secrets                ingresses (ing)
  namespaces (ns)  replicasets (rs)

Escribí \x1b[1mhelp <comando>\x1b[0m para más detalles. Ej: \x1b[1mhelp get\x1b[0m`

const VERB_HELP: Record<string, string> = {
  get: `\x1b[1mkubectl get\x1b[0m — Listar recursos

\x1b[1mUso:\x1b[0m
  kubectl get pods                    Listar pods en el namespace actual
  kubectl get deployments             Listar deployments
  kubectl get services                Listar services
  kubectl get namespaces              Listar todos los namespaces
  kubectl get pods -n <namespace>     Listar pods en otro namespace
  kubectl get pod <nombre>            Ver un pod específico

\x1b[1mRecursos:\x1b[0m pods, deployments, services, configmaps, secrets, ingresses, namespaces`,

  create: `\x1b[1mkubectl create\x1b[0m — Crear recursos

\x1b[1mUso:\x1b[0m
  kubectl create namespace <nombre>                  Crear un namespace
  kubectl create deployment <nombre> --image=<img>   Crear un deployment
  kubectl create configmap <nombre> --from-literal=key=value
  kubectl create secret generic <nombre> --from-literal=key=value
  kubectl create ingress <nombre> --rule=host/path=svc:port`,

  delete: `\x1b[1mkubectl delete\x1b[0m — Eliminar recursos

\x1b[1mUso:\x1b[0m
  kubectl delete pod <nombre>         Eliminar un pod
  kubectl delete deployment <nombre>  Eliminar un deployment (y sus pods)
  kubectl delete namespace <nombre>   Eliminar un namespace entero`,

  run: `\x1b[1mkubectl run\x1b[0m — Crear un pod directamente

\x1b[1mUso:\x1b[0m
  kubectl run <nombre> --image=<imagen>
  kubectl run mi-app --image=nginx
  kubectl run mi-app --image=nginx -n dev    (en otro namespace)

Crea un pod con el nombre y la imagen que le pases.`,

  scale: `\x1b[1mkubectl scale\x1b[0m — Cambiar la cantidad de réplicas

\x1b[1mUso:\x1b[0m
  kubectl scale deployment <nombre> --replicas=N

\x1b[1mEjemplo:\x1b[0m
  kubectl scale deployment mi-app --replicas=3    (escalar a 3 copias)`,

  expose: `\x1b[1mkubectl expose\x1b[0m — Crear un Service para un Deployment

\x1b[1mUso:\x1b[0m
  kubectl expose deployment <nombre> --port=<puerto>
  kubectl expose deployment mi-app --port=80
  kubectl expose deployment mi-app --port=80 --type=NodePort`,

  describe: `\x1b[1mkubectl describe\x1b[0m — Ver detalles de un recurso

\x1b[1mUso:\x1b[0m
  kubectl describe pod <nombre>
  kubectl describe deployment <nombre>
  kubectl describe service <nombre>

Muestra información detallada: estado, eventos, configuración.`,

  apply: `\x1b[1mkubectl apply\x1b[0m — Crear o actualizar desde un archivo YAML

\x1b[1mUso:\x1b[0m
  kubectl apply -f <archivo.yaml>

En oh-my-kube, los archivos disponibles se muestran en el panel "FILES" del nivel.`,

  logs: `\x1b[1mkubectl logs\x1b[0m — Ver los logs de un pod

\x1b[1mUso:\x1b[0m
  kubectl logs <nombre-del-pod>

Muestra la salida (stdout) del contenedor principal del pod.`,

  config: `\x1b[1mkubectl config\x1b[0m — Configurar el contexto

\x1b[1mUso:\x1b[0m
  kubectl config set-context --namespace=<nombre>   Cambiar namespace activo

Después de cambiar, todos los comandos usan el nuevo namespace por defecto.`,
}

export function handleHelp(input: string, state: ClusterState): CommandResult {
  const parts = input.trim().split(/\s+/)
  const topic = parts[1]

  if (topic && VERB_HELP[topic]) {
    return { state, output: VERB_HELP[topic] }
  }

  if (topic) {
    return {
      state,
      output: `No hay ayuda para "${topic}". Escribí \x1b[1mhelp\x1b[0m para ver todos los comandos.`,
    }
  }

  return { state, output: GENERAL_HELP }
}
