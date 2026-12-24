export interface TutorialStep {
  id: string
  target: 'terminal' | 'cluster' | 'objectives' | 'hints' | 'files' | 'general'
  title: string
  body: string
  command?: string
  waitFor?: 'command' | 'objective-0' | 'objective-1' | 'objective-all' | 'dismiss'
}

export interface LevelTutorial {
  levelId: string
  steps: TutorialStep[]
}

export const LEVEL_TUTORIALS: Record<string, TutorialStep[]> = {
  'basics-01': [
    {
      id: 'b01-welcome',
      target: 'general',
      title: 'Tu primer nivel',
      body: 'En cada nivel tenés un objetivo que cumplir usando comandos de Kubernetes. Vamos paso a paso.',
      waitFor: 'dismiss',
    },
    {
      id: 'b01-objectives',
      target: 'objectives',
      title: 'Objetivos',
      body: 'Acá arriba a la derecha están los objetivos del nivel. Cuando los completás, se marcan con un ✓. Este nivel te pide crear un namespace llamado "dev".',
      waitFor: 'dismiss',
    },
    {
      id: 'b01-terminal',
      target: 'terminal',
      title: 'La terminal',
      body: 'Acá abajo es donde escribís los comandos. Todos los comandos de Kubernetes empiezan con "kubectl". Probá escribir lo siguiente y presioná Enter:',
      command: 'kubectl create namespace dev',
      waitFor: 'objective-0',
    },
    {
      id: 'b01-done',
      target: 'general',
      title: '¡Listo!',
      body: '¡Creaste tu primer namespace! Un namespace es como una carpeta que organiza los recursos dentro del cluster. Hacé click en "Next Level" para seguir.',
      waitFor: 'dismiss',
    },
  ],

  'basics-02': [
    {
      id: 'b02-intro',
      target: 'general',
      title: 'Cambiar de namespace',
      body: 'Ahora que tenés un namespace "dev", necesitás decirle a kubectl que lo use por defecto. Así todos los comandos que ejecutes después van a operar ahí.',
      waitFor: 'dismiss',
    },
    {
      id: 'b02-command',
      target: 'terminal',
      title: 'Cambiá el contexto',
      body: 'Escribí este comando para cambiar al namespace "dev":',
      command: 'kubectl config set-context --namespace=dev',
      waitFor: 'objective-0',
    },
    {
      id: 'b02-done',
      target: 'general',
      title: '¡Bien hecho!',
      body: 'Ahora todos tus comandos van a operar en el namespace "dev" por defecto. Podés usar "-n <namespace>" en cualquier comando para apuntar a otro namespace sin cambiar el contexto.',
      waitFor: 'dismiss',
    },
  ],

  'basics-03': [
    {
      id: 'b03-intro',
      target: 'general',
      title: 'Tu primer Pod',
      body: 'Un Pod es la unidad más chica que corre en Kubernetes. Ahora vas a crear uno. Un Pod necesita un nombre y una imagen (el software que va a correr adentro).',
      waitFor: 'dismiss',
    },
    {
      id: 'b03-cluster',
      target: 'cluster',
      title: 'Vista del Cluster',
      body: 'A la izquierda podés ver el estado visual del cluster. Cuando crees un Pod, va a aparecer acá. Mirá cómo cambia cuando ejecutes el comando.',
      waitFor: 'dismiss',
    },
    {
      id: 'b03-command',
      target: 'terminal',
      title: 'Creá un Pod',
      body: 'Usá "kubectl run" para crear un pod. Escribí:',
      command: 'kubectl run nginx --image=nginx',
      waitFor: 'objective-0',
    },
    {
      id: 'b03-check',
      target: 'terminal',
      title: 'Verificá que funcione',
      body: 'Ahora podés ver tus pods con "kubectl get pods". Probá:',
      command: 'kubectl get pods',
      waitFor: 'command',
    },
    {
      id: 'b03-done',
      target: 'cluster',
      title: '¡Tu primer Pod!',
      body: 'Mirá el cluster a la izquierda — tu pod "nginx" debería estar ahí corriendo. Cada vez que quieras ver qué hay en el cluster, usá "kubectl get <recurso>".',
      waitFor: 'dismiss',
    },
  ],
}
