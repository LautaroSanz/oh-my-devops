<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      title: '¿Qué es una métrica?',
      body: 'Una métrica es un número que describe el estado de un sistema en un momento dado — uso de CPU, latencia de una request, porcentaje de errores. Los equipos de observability las consultan todo el tiempo para saber si algo anda mal antes de que un usuario lo note.',
      icon: '📊',
    },
    {
      title: '¿Qué es una alerta?',
      body: 'Una regla de alerta compara una métrica contra un umbral: si lo supera, la alerta pasa a estado "firing" (disparada) y alguien tiene que ocuparse. Reconocerla ("ack") le dice al resto del equipo "ya la vi, me estoy ocupando" — no la apaga, solo la reconoce.',
      icon: '🚨',
    },
    {
      title: '¿Cómo se juega?',
      body: 'Vas a usar un CLI simulado llamado "mon" desde la terminal de abajo. Con él podés consultar métricas, crear alertas, listarlas, reconocerlas y revisar logs para diagnosticar la causa antes de actuar.',
      icon: '⌨️',
      tips: [
        'mon metrics <nombre> — consultá el valor de una métrica',
        'mon alert create <nombre> <métrica> <umbral> — creá una regla',
        'mon ack <nombre> — reconocé una alerta disparada',
        'mon logs <servicio> — revisá los logs de un servicio',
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
    max-width: 520px;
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
    font-family: monospace;
  }

  .tips li::before {
    content: '→ ';
    color: var(--green);
    font-family: system-ui, sans-serif;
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
