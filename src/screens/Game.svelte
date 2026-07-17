<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

  let result = $state<{ score: number; stars: number } | null>(null)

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
  </div>

  <div class="terminal-area">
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
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    min-height: 0;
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
    height: 250px;
    flex-shrink: 0;
  }
</style>
