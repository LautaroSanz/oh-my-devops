<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import StatePanel from '../components/StatePanel.svelte'
  import ResizeHandle from '../components/ResizeHandle.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

  let result = $state<{ score: number; stars: number } | null>(null)

  let terminalHeight = $state(250)
  const MIN_TERMINAL = 120
  const MAX_TERMINAL_RATIO = 0.7

  function onTerminalResize(delta: number): void {
    const maxH = window.innerHeight * MAX_TERMINAL_RATIO
    terminalHeight = Math.max(MIN_TERMINAL, Math.min(maxH, terminalHeight + delta))
  }

  $effect(() => {
    if ($isLevelComplete && !$gameState.resultSaved) {
      result = completeLevel()
    }
  })

  const revealedHints = $derived($gameState.currentLevel?.hints.slice(0, $gameState.hintsRevealed) ?? [])
  const hasMoreHints = $derived($gameState.hintsRevealed < ($gameState.currentLevel?.hints.length ?? 0))

  function handleRevealHint(): void {
    revealHint()
  }
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">{$gameState.currentLevel?.title ?? ''}</span>
  </header>

  <div class="main-area">
    <section class="panel state-panel" aria-label="Estado de la infraestructura">
      <StatePanel />
    </section>

    <section class="panel level-panel" aria-label="Objetivos del nivel">
      <p class="description">{$gameState.currentLevel?.description ?? ''}</p>
      <ul class="objectives">
        {#each $gameState.currentLevel?.objectives ?? [] as objective, i}
          <li class:done={$gameState.objectiveResults[i]}>
            <span class="check">{$gameState.objectiveResults[i] ? '✓' : '○'}</span>
            {objective.description}
          </li>
        {/each}
      </ul>
      {#if result}
        <p class="complete">
          ¡Nivel completo! {'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)} — {result.score} puntos
        </p>
      {:else if $isLevelComplete}
        <p class="complete">¡Nivel completo!</p>
      {/if}
      <div class="hints">
        {#each revealedHints as hint}
          <p class="hint">💡 {hint}</p>
        {/each}
        {#if hasMoreHints}
          <button class="hint-btn" onclick={handleRevealHint}>
            Ver pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel?.hints.length})
          </button>
        {/if}
      </div>
    </section>
  </div>

  <ResizeHandle onResize={onTerminalResize} />
  <div class="terminal-area" style="height: {terminalHeight}px">
    <Terminal />
  </div>
</div>

<style>
  .game-layout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    height: 40px;
    flex-shrink: 0;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
  }

  .back {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 14px;
  }

  .back:hover {
    color: var(--text);
  }

  .title {
    font-weight: bold;
    font-size: 16px;
  }

  .main-area {
    display: grid;
    /* El grafo se lleva la parte más grande: es la vista del dominio. */
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .panel {
    min-width: 0;
    overflow: hidden;
  }

  .state-panel {
    border-right: 1px solid var(--border);
  }

  .level-panel {
    overflow-y: auto;
    padding: 16px;
  }

  .description {
    color: var(--text-muted);
    margin-bottom: 16px;
  }

  .objectives {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .objectives li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .objectives li.done {
    color: var(--green);
  }

  .check {
    font-family: monospace;
  }

  .complete {
    color: var(--green);
    font-weight: bold;
    margin-top: 16px;
  }

  .hints {
    margin-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hint {
    color: var(--text-muted);
    font-size: 14px;
    margin: 0;
  }

  .hint-btn {
    align-self: flex-start;
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    color: var(--text);
    padding: 6px 12px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover {
    border-color: var(--yellow);
  }

  .terminal-area {
    flex-shrink: 0;
  }

  /* En pantallas angostas la grilla de dos columnas deja el grafo ilegible:
     mejor apilar y dejar que el área scrollee. */
  @media (max-width: 900px) {
    .main-area {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(220px, 1fr) auto;
      overflow-y: auto;
    }

    .state-panel {
      border-right: none;
      border-bottom: 1px solid var(--border);
    }
  }
</style>
