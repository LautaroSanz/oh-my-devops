<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es un contenedor?',
      body: 'Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración), aislada de las demás apps de la misma máquina. Es como una caja estándar: la caja siempre tiene la misma forma, pero el contenido de adentro puede ser cualquier cosa.',
    },
    {
      title: '¿Qué es Kubernetes?',
      body: 'Kubernetes es un sistema que corre muchos contenedores en muchas máquinas y los mantiene sanos: si uno se cae, lo reinicia; si una máquina muere, lo mueve a otra. No corre contenedores directamente, sino que los administra a través de objetos como Pods y Deployments — este juego te los va a ir presentando de a uno. En la terminal de abajo vas a escribir comandos que empiezan con "kubectl", apretar Enter, y ver el resultado.',
    },
  ]

  let index = $state(0)

  function next() {
    if (index < SCREENS.length - 1) {
      index += 1
    } else {
      setHasSeenOnboarding(true)
      setScreen('menu')
    }
  }
</script>

<div class="onboarding">
  <div class="card">
    <h2>{SCREENS[index].title}</h2>
    <p>{SCREENS[index].body}</p>
    <button onclick={next}>
      {index < SCREENS.length - 1 ? 'Siguiente →' : 'Empezar →'}
    </button>
  </div>
</div>

<style>
  .onboarding {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100vh;
    background: var(--bg);
  }

  .card {
    max-width: 480px;
    padding: 32px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    text-align: center;
  }

  h2 {
    color: var(--blue);
    margin: 0 0 16px;
  }

  p {
    color: var(--text);
    line-height: 1.6;
    margin: 0 0 24px;
  }

  button {
    padding: 10px 24px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-overlay);
    color: var(--text);
    cursor: pointer;
    font-size: 14px;
  }

  button:hover {
    background: var(--border);
  }
</style>
