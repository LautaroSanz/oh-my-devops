<!-- src/lib/components/Hero.svelte -->
<header class="hero">
  <p class="eyebrow">oh-my-devops</p>
  <h1>Diez simuladores, un ecosistema DevOps</h1>
  <p class="tagline">
    Construí este ecosistema para aprender DevOps a fondo: Linux, Git, Docker, Kubernetes,
    Helm, IaC, CI/CD, Cloud, Networking y Monitoring — cada uno un simulador real, jugable
    en vivo, no solo para leer. Elegí un tema abajo para ver qué demuestra y probarlo vos mismo.
  </p>
  <a href="#roadmap" class="cta">Ver el ecosistema ↓</a>
</header>

<style>
  .hero {
    max-width: 720px;
    margin: 0 auto;
    padding: 96px 24px 64px;
    text-align: center;
  }

  .eyebrow {
    color: var(--blue);
    font-family: 'JetBrains Mono', 'Fira Code', monospace;
    font-size: 14px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-bottom: 16px;
  }

  h1 {
    font-family: var(--font-hand);
    font-size: clamp(2rem, 5vw, 3.5rem);
    font-weight: 700;
    line-height: 1.1;
    margin-bottom: 20px;
  }

  .tagline {
    color: var(--text-muted);
    font-size: 18px;
    line-height: 1.6;
    margin-bottom: 32px;
  }

  .cta {
    display: inline-block;
    padding: 12px 28px;
    border-radius: 8px;
    border: 1px solid var(--text-muted);
    background: var(--bg-overlay);
    color: var(--text);
    text-decoration: none;
    font-size: 15px;
    transition: background 0.15s, border-color 0.15s;
  }

  .cta:hover {
    background: var(--border);
    border-color: var(--blue);
  }
</style>
