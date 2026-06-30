<script lang="ts">
  import { onDestroy } from 'svelte'
  import { gameState, isLevelComplete, revealHint } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let elapsed = $state(0)
  let interval: ReturnType<typeof setInterval> | undefined

  $effect(() => {
    const level = $gameState.currentLevel
    if (level) {
      elapsed = 0
      revealedHints = []
      if (interval) clearInterval(interval)
      interval = setInterval(() => {
        elapsed = Math.floor((Date.now() - $gameState.startTime) / 1000)
      }, 1000)
    }
  })

  function formatTime(s: number): string {
    const min = Math.floor(s / 60).toString().padStart(2, '0')
    const sec = (s % 60).toString().padStart(2, '0')
    return `${min}:${sec}`
  }

  function onRevealHint() {
    const hint = revealHint()
    if (hint) revealedHints = [...revealedHints, hint]
  }

  onDestroy(() => {
    if (interval) clearInterval(interval)
  })
</script>

{#if $gameState.currentLevel}
  <div class="level-info">
    <div class="header">
      <h2>{$gameState.currentLevel.title}</h2>
      <div class="difficulty">
        {#each { length: 3 } as _, i}
          <span class="star" class:filled={i < $gameState.currentLevel.difficulty}>★</span>
        {/each}
      </div>
    </div>

    <p class="description">{$gameState.currentLevel.description}</p>

    <div class="objectives">
      <div class="section-label">OBJECTIVES</div>
      {#each $gameState.currentLevel.objectives as obj, i}
        <div class="objective" class:done={$gameState.objectiveResults[i]}>
          <span class="check">{$gameState.objectiveResults[i] ? '☑' : '☐'}</span>
          <span class="obj-text">{obj.description}</span>
        </div>
      {/each}
    </div>

    {#if $isLevelComplete}
      <div class="complete-banner">✓ Level Complete!</div>
    {/if}

    <div class="stats">
      <span class="stat">⏱ {formatTime(elapsed)}</span>
      <span class="stat">
        Cmds: {$gameState.commandCount}{$gameState.currentLevel.maxCommands ? '/' + $gameState.currentLevel.maxCommands : ''}
      </span>
    </div>

    <div class="hints">
      {#each revealedHints as hint}
        <div class="hint">💡 {hint}</div>
      {/each}
      {#if $gameState.hintsRevealed < $gameState.currentLevel.hints.length}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Hint ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel.hints.length})
        </button>
      {/if}
    </div>
  </div>
{:else}
  <div class="no-level">No level active</div>
{/if}

<style>
  .level-info {
    padding: 12px;
    height: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 12px;
    font-family: system-ui, sans-serif;
    font-size: 13px;
    background: #181825;
    color: #cdd6f4;
    overflow-y: auto;
  }

  .header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  h2 {
    margin: 0;
    font-size: 16px;
    color: #cdd6f4;
    line-height: 1.2;
  }

  .difficulty {
    display: flex;
    gap: 2px;
    flex-shrink: 0;
  }

  .star {
    color: #313244;
    font-size: 14px;
  }

  .star.filled {
    color: #f9e2af;
  }

  .section-label {
    font-size: 9px;
    letter-spacing: 0.1em;
    color: #6c7086;
    margin-bottom: 6px;
    font-family: 'JetBrains Mono', monospace;
  }

  .description {
    color: #a6adc8;
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
  }

  .objectives {
    display: flex;
    flex-direction: column;
  }

  .objective {
    display: flex;
    gap: 8px;
    padding: 3px 0;
    color: #a6adc8;
    font-size: 12px;
  }

  .objective.done {
    color: '#a6e3a1';
  }

  .check {
    font-size: 14px;
    flex-shrink: 0;
    color: #6c7086;
  }

  .objective.done .check {
    color: '#a6e3a1';
  }

  .obj-text {
    line-height: 1.4;
  }

  .complete-banner {
    background: #a6e3a1;
    color: #1e1e2e;
    text-align: center;
    padding: 8px;
    border-radius: 6px;
    font-weight: bold;
    font-size: 13px;
  }

  .stats {
    display: flex;
    gap: 16px;
    color: #6c7086;
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
  }

  .stat {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .hints {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: auto;
  }

  .hint {
    color: '#f9e2af';
    font-size: 12px;
    padding: 6px 8px;
    background: #1e1e2e;
    border-left: 2px solid #f9e2af;
    border-radius: 0 4px 4px 0;
    line-height: 1.4;
  }

  .hint-btn {
    background: none;
    border: 1px solid #45475a;
    color: #cdd6f4;
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
    text-align: left;
    transition: background 0.15s;
  }

  .hint-btn:hover {
    background: #313244;
  }

  .no-level {
    padding: 12px;
    color: #6c7086;
    font-size: 12px;
  }
</style>
