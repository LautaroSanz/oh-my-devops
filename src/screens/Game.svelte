<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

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
    if ($isLevelComplete) {
      const res = completeLevel()
      if (res) result = res
    }
  })

  function onRevealHint() {
    const hint = revealHint()
    if (hint) revealedHints = [...revealedHints, hint]
  }

  const totalHints = $derived($gameState.currentLevel?.hints.length ?? 0)
  const allHintsRevealed = $derived(revealedHints.length >= totalHints)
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
        ¡Nivel completo! {'⭐'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)} · {result.score} pts
      </p>
    {/if}

    <div class="hints">
      <div class="hints-header">
        <span>Pistas ({revealedHints.length}/{totalHints})</span>
        <button onclick={onRevealHint} disabled={allHintsRevealed || totalHints === 0}>
          Ver otra pista
        </button>
      </div>
      {#if revealedHints.length > 0}
        <ul class="hints-list">
          {#each revealedHints as hint}
            <li>{hint}</li>
          {/each}
        </ul>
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

  .hints { margin-top: 16px; }

  .hints-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    color: var(--text-muted);
  }

  .hints-header button {
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--text);
    padding: 4px 10px;
    cursor: pointer;
    font-size: 13px;
  }

  .hints-header button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .hints-list {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--yellow);
    font-size: 13px;
  }

  .terminal-area {
    height: 250px;
    flex-shrink: 0;
  }
</style>
