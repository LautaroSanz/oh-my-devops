<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let result: { stars: number } | null = $state(null)
  let lastLevelId: string | null = null

  $effect(() => {
    const level = $gameState.currentLevel
    if (!level || level.id === lastLevelId) return
    lastLevelId = level.id
    revealedHints = []
    result = null
  })

  $effect(() => {
    if ($isLevelComplete && !result) {
      result = completeLevel()
    }
  })

  function onRevealHint() {
    const hint = revealHint()
    if (hint) revealedHints = [...revealedHints, hint]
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
      <div class="result">
        <p class="complete">¡Nivel completo!</p>
        <p class="stars">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</p>
      </div>
    {/if}

    <div class="hints">
      {#each revealedHints as hint}
        <p class="hint">💡 {hint}</p>
      {/each}
      {#if $gameState.currentLevel && $gameState.hintsRevealed < $gameState.currentLevel.hints.length}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel.hints.length})
        </button>
      {/if}
    </div>

    <p class="commands">
      Comandos: {$gameState.commandCount}{$gameState.currentLevel?.maxCommands ? ' / ' + $gameState.currentLevel.maxCommands : ''}
    </p>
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

  .back:hover { color: var(--text); }

  .title { font-weight: bold; font-size: 16px; }

  .main-area {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    min-height: 0;
  }

  .description { color: var(--text-muted); margin-bottom: 16px; }

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; }

  .objectives li { display: flex; align-items: center; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .result {
    margin-top: 16px;
    padding: 12px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    text-align: center;
  }

  .complete { color: var(--green); font-weight: bold; margin: 0 0 4px; }

  .stars { color: var(--yellow); font-size: 22px; letter-spacing: 4px; margin: 0; }

  .hints { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }

  .hint {
    color: var(--yellow);
    font-size: 13px;
    padding: 6px 8px;
    background: var(--bg-surface);
    border-left: 2px solid var(--yellow);
    border-radius: 0 4px 4px 0;
    margin: 0;
  }

  .hint-btn {
    align-self: flex-start;
    background: none;
    border: 1px solid var(--border);
    color: var(--text);
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover { background: var(--bg-overlay); }

  .commands {
    margin-top: 16px;
    color: var(--text-muted);
    font-size: 12px;
    font-family: monospace;
  }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
