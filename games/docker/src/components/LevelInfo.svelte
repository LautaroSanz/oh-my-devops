<script lang="ts">
  import { gameState, isLevelComplete, revealHint, completeLevel } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let result: { score: number; stars: number } | null = $state(null)

  $effect(() => {
    if ($isLevelComplete && !result) {
      result = completeLevel()
    }
  })

  function onRevealHint() {
    const hint = revealHint()
    if (hint) revealedHints = [...revealedHints, hint]
  }

  function stars(count: number): string {
    return '★'.repeat(count) + '☆'.repeat(3 - count)
  }
</script>

<div class="level-info">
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
    <div class="complete">
      <p class="complete-title">¡Nivel completo! {stars(result.stars)}</p>
      <p class="score">Puntaje: {result.score}</p>
    </div>
  {/if}

  <div class="hints">
    {#if $gameState.currentLevel && revealedHints.length < $gameState.currentLevel.hints.length}
      <button class="hint-btn" onclick={onRevealHint}>
        💡 Ver pista ({revealedHints.length}/{$gameState.currentLevel.hints.length})
      </button>
    {/if}
    <ul>
      {#each revealedHints as hint}
        <li>{hint}</li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .level-info {
    padding: 16px;
  }

  .description { color: var(--text-muted); margin-bottom: 16px; }

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; }

  .objectives li { display: flex; align-items: center; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .complete {
    margin-top: 16px;
    padding: 12px 16px;
    border: 1px solid var(--green);
    border-radius: 8px;
  }

  .complete-title { color: var(--green); font-weight: bold; }

  .score { color: var(--text-muted); font-size: 14px; margin-top: 4px; }

  .hints { margin-top: 16px; }

  .hint-btn {
    padding: 8px 14px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg-overlay);
    color: var(--text);
    cursor: pointer;
    font-size: 13px;
    transition: border-color 0.15s, transform 0.15s;
  }

  .hint-btn:hover { border-color: var(--yellow); transform: translateY(-1px); }

  .hint-btn:active { transform: translateY(0); }

  .hints ul {
    list-style: none;
    margin-top: 8px;
    color: var(--text-muted);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
</style>
