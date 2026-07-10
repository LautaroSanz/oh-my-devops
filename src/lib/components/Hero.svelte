<!-- src/lib/components/Hero.svelte -->
<header class="hero">
  <p class="eyebrow">oh-my-devops</p>
  <h1>De cero a DevOps, jugando</h1>
  <p class="tagline">
    Un ecosistema de simuladores interactivos para aprender el camino completo de DevOps:
    Linux, Git, Docker, Kubernetes, CI/CD y más — sin instalar nada, sin arriesgar nada.
  </p>
  <a href="#roadmap" class="cta">Ver el roadmap ↓</a>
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
    border: 1px solid var(--border);
    background: var(--bg-surface);
    color: var(--text);
    text-decoration: none;
    font-size: 15px;
    transition: background 0.15s, border-color 0.15s;
  }

  .cta:hover {
    background: var(--bg-overlay);
    border-color: var(--blue);
  }
</style>
