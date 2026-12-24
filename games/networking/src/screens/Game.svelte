<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, revealHint, completeLevel, setScreen } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let result: { score: number; stars: number } | null = $state(null)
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

  const allHintsRevealed = $derived(
    $gameState.currentLevel !== null && $gameState.hintsRevealed >= $gameState.currentLevel.hints.length,
  )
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
        <div class="stars-big">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</div>
        <div class="score">Puntaje: {result.score}</div>
      </div>
    {:else if $isLevelComplete}
      <p class="complete">¡Nivel completo!</p>
    {/if}

    <div class="hints">
      {#each revealedHints as hint}
        <div class="hint">💡 {hint}</div>
      {/each}
      {#if !allHintsRevealed && ($gameState.currentLevel?.hints.length ?? 0) > 0}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel?.hints.length ?? 0})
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

  .complete { color: var(--green); font-weight: bold; margin-top: 16px; }

  .result {
    text-align: center;
    padding: 12px;
    margin-top: 16px;
    background: var(--bg-surface);
    border-radius: 6px;
    border: 1px solid var(--border);
  }

  .stars-big {
    font-size: 28px;
    color: var(--yellow);
    letter-spacing: 4px;
  }

  .score {
    font-size: 15px;
    margin-top: 6px;
    color: var(--text);
    font-family: monospace;
  }

  .hints {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 16px;
  }

  .hint {
    color: var(--yellow);
    font-size: 12px;
    padding: 6px 8px;
    background: var(--bg);
    border-left: 2px solid var(--yellow);
    border-radius: 0 4px 4px 0;
    line-height: 1.4;
  }

  .hint-btn {
    background: none;
    border: 1px solid var(--border);
    color: var(--text);
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
    text-align: left;
    align-self: flex-start;
  }

  .hint-btn:hover { background: var(--bg-overlay); }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
