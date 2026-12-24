<!-- src/routes/roadmap/[tema]/+page.svelte -->
<script lang="ts">
  import type { PageData } from './$types'

  interface Props {
    data: PageData
  }

  let { data }: Props = $props()
  const node = $derived(data.node)
</script>

<main class="node-detail">
  <a href="/" class="back">← Volver al roadmap</a>
  <h1>{node.title}</h1>

  <section aria-labelledby="docs-heading">
    <h2 id="docs-heading">📖 Resumen</h2>
    {#if node.docsStatus === 'available' && node.docsContent}
      <p class="docs-content">{node.docsContent}</p>
    {:else}
      <p class="coming-soon">Todavía no escribimos el resumen de este tema. ¡Pronto!</p>
    {/if}
  </section>

  <section aria-labelledby="demonstrates-heading">
    <h2 id="demonstrates-heading">🛠️ Qué demuestra este juego</h2>
    <ul class="demonstrates-list">
      {#each node.demonstrates as bullet (bullet)}
        <li>{bullet}</li>
      {/each}
    </ul>
  </section>

  <section aria-labelledby="game-heading">
    <h2 id="game-heading">🎮 Juego</h2>
    {#if node.gameStatus === 'available' && node.gameUrl}
      <div class="actions">
        <a href={node.gameUrl} rel="external" class="play-btn">Jugar ahora →</a>
        {#if node.repoUrl}
          <a href={node.repoUrl} class="code-btn">Ver el código</a>
        {/if}
      </div>
    {:else}
      <p class="coming-soon">Todavía no armamos el juego de este tema. ¡Pronto!</p>
    {/if}
  </section>
</main>

<style>
  .node-detail {
    max-width: 640px;
    margin: 0 auto;
    padding: 48px 24px 96px;
  }

  .back {
    display: inline-block;
    color: var(--text-muted);
    text-decoration: none;
    font-size: 14px;
    margin-bottom: 24px;
  }

  .back:hover {
    color: var(--text);
  }

  h1 {
    font-family: var(--font-hand);
    font-size: 32px;
    font-weight: 700;
    margin-bottom: 32px;
  }

  section {
    margin-bottom: 32px;
  }

  h2 {
    font-size: 18px;
    color: var(--text-muted);
    margin-bottom: 12px;
  }

  .coming-soon {
    color: var(--text-muted);
    font-style: italic;
  }

  .docs-content {
    white-space: pre-line;
  }

  .play-btn {
    display: inline-block;
    padding: 10px 24px;
    border-radius: 8px;
    background: var(--green);
    color: var(--bg);
    text-decoration: none;
    font-weight: 700;
  }

  .demonstrates-list {
    margin: 0;
    padding-left: 20px;
  }

  .demonstrates-list li {
    margin-bottom: 8px;
    line-height: 1.5;
  }

  .actions {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .code-btn {
    display: inline-block;
    padding: 10px 24px;
    border-radius: 8px;
    border: 1px solid var(--text-muted);
    color: var(--text);
    text-decoration: none;
    font-weight: 700;
  }

  .code-btn:hover {
    border-color: var(--blue);
  }
</style>
