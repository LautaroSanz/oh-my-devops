<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es un contenedor?',
      body: 'Un contenedor empaqueta una aplicación junto con todo lo que necesita para correr (código, librerías, configuración) en una unidad aislada y liviana. A diferencia de una máquina virtual, comparte el kernel del sistema operativo, así que arranca en segundos.',
      icon: '📦',
    },
    {
      title: 'Imágenes vs. contenedores',
      body: 'Una imagen es una plantilla de solo lectura (por ejemplo "nginx"). Un contenedor es una instancia en ejecución de esa imagen. De una misma imagen podés correr muchos contenedores distintos, cada uno con su propio estado.',
      icon: '🖼️',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Cada nivel tiene objetivos que se cumplen escribiendo comandos en la terminal de abajo. Todos empiezan con "docker". Escribí el comando, presioná Enter, y mirá cómo cambia el estado de tus contenedores.',
      icon: '⌨️',
      tips: [
        'Usá las pistas (💡) si te trabás — pero suman en contra del puntaje si las usás',
        'Los niveles "challenges" se desbloquean al completar todos los "basics"',
        'No hay penalización por probar — ¡experimentá!',
      ],
    },
  ]

  let index = $state(0)

  function next() {
    if (index < SCREENS.length - 1) {
      index += 1
    } else {
      setHasSeenOnboarding(true)
      setScreen('select')
    }
  }
</script>

<div class="onboarding">
  <div class="card">
    <div class="icon">{SCREENS[index].icon}</div>
    <h2>{SCREENS[index].title}</h2>
    <p>{SCREENS[index].body}</p>
    {#if SCREENS[index].tips}
      <ul class="tips">
        {#each SCREENS[index].tips as tip}
          <li>{tip}</li>
        {/each}
      </ul>
    {/if}
    <div class="nav">
      <span class="dots">
        {#each SCREENS as _, i}
          <span class="dot" class:active={i === index}></span>
        {/each}
      </span>
      <button onclick={next}>
        {index < SCREENS.length - 1 ? 'Siguiente →' : '¡Empezar! →'}
      </button>
    </div>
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
    max-width: 500px;
    padding: 36px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    text-align: center;
  }

  .icon {
    font-size: 48px;
    margin-bottom: 12px;
  }

  h2 {
    color: var(--blue);
    margin: 0 0 16px;
  }

  p {
    color: var(--text);
    line-height: 1.6;
    margin: 0 0 20px;
    text-align: left;
  }

  .tips {
    list-style: none;
    padding: 0;
    margin: 0 0 20px;
    text-align: left;
  }

  .tips li {
    padding: 6px 0;
    color: var(--text-muted);
    font-size: 14px;
    line-height: 1.5;
  }

  .tips li::before {
    content: '→ ';
    color: var(--green);
  }

  .nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .dots {
    display: flex;
    gap: 6px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--border);
    transition: background 0.2s;
  }

  .dot.active {
    background: var(--blue);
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
