<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { setHasSeenOnboarding } from '../lib/stores/player'

  const SCREENS = [
    {
      icon: '🏗️',
      title: '¿Qué es Infraestructura como Código?',
      body: 'En vez de crear servidores, redes y bases de datos a mano, los describís en código declarativo: decís CÓMO querés que sea tu infraestructura, y una herramienta se encarga de lograrlo.',
    },
    {
      icon: '📋',
      title: 'Plan, Apply, State',
      body: '"iac plan" te muestra qué va a cambiar antes de tocar nada. "iac apply" lo hace realidad. "iac state" lista todo lo que estás gestionando.',
      tips: [
        'plan nunca modifica nada — es 100% seguro probarlo',
        'apply crea lo que falta y corrige lo que no coincide',
      ],
    },
    {
      icon: '⚠️',
      title: 'Drift: cuando la realidad no coincide',
      body: 'Si alguien cambia un recurso a mano (por fuera de tu código), ese recurso queda "drifted": existe, pero ya no coincide con lo declarado. "iac plan" te lo muestra con un "~", y "iac apply" lo corrige.',
    },
    {
      icon: '⌨️',
      title: '¿Cómo se juega?',
      body: 'Cada nivel te da objetivos para cumplir escribiendo comandos "iac" en la terminal. Elegí un nivel, mirá qué falta, y resolvelo.',
      tips: [
        'Usá las pistas si te trabás — restan estrellas, no progreso',
        'Los niveles de "Desafíos" se desbloquean al completar todos los "Básicos"',
      ],
    },
  ]

  let index = $state(0)

  function next(): void {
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
