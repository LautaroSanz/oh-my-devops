<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import ObservabilityPanel from '../components/ObservabilityPanel.svelte'
  import ResizeHandle from '../components/ResizeHandle.svelte'
  import { gameState, isLevelComplete, setScreen, revealHint, completeLevel } from '../lib/stores/game'

  let revealedHints: string[] = $state([])
  let result: { score: number; stars: number } | null = $state(null)
  let lastLevelId: string | null = null

  let terminalHeight = $state(250)
  const MIN_TERMINAL = 100
  const MAX_TERMINAL_RATIO = 0.7

  function onTerminalResize(delta: number): void {
    const maxHeight = window.innerHeight * MAX_TERMINAL_RATIO
    terminalHeight = Math.max(MIN_TERMINAL, Math.min(maxHeight, terminalHeight + delta))
  }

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

  const allHintsRevealed = $derived(
    $gameState.currentLevel !== null && $gameState.hintsRevealed >= $gameState.currentLevel.hints.length,
  )

  function onRevealHint(): void {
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
    <div class="panel observability-panel">
      <ObservabilityPanel />
    </div>

    <div class="panel level-panel">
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
        <p class="complete">¡Nivel completo! {'⭐'.repeat(result.stars)} — {result.score} puntos</p>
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

  .back:hover { color: var(--text); }

  .title { font-weight: bold; font-size: 16px; }

  .main-area {
    display: grid;
    grid-template-columns: 3fr 2fr;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .panel {
    border: 1px solid var(--border);
    min-width: 0;
    min-height: 0;
  }

  /* El grafo maneja su propio scroll interno; el panel del nivel scrollea entero. */
  .observability-panel {
    border-right: none;
    overflow: hidden;
  }

  .level-panel {
    overflow-y: auto;
    padding: 16px;
  }

  .description { color: var(--text-muted); margin-bottom: 16px; }

  .objectives { list-style: none; display: flex; flex-direction: column; gap: 8px; }

  .objectives li { display: flex; align-items: flex-start; gap: 8px; }

  .objectives li.done { color: var(--green); }

  .check { font-family: monospace; }

  .complete { color: var(--green); font-weight: bold; margin-top: 16px; }

  .hints {
    margin-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hint {
    color: var(--yellow);
    font-size: 14px;
  }

  .hint-btn {
    align-self: flex-start;
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 12px;
    color: var(--text);
    cursor: pointer;
    font-size: 13px;
  }

  .hint-btn:hover { border-color: var(--yellow); }

  .terminal-area {
    flex-shrink: 0;
  }

  /* En pantallas angostas el grafo necesita el ancho completo: apilar. */
  @media (max-width: 900px) {
    .main-area {
      grid-template-columns: 1fr;
      grid-template-rows: 1fr auto;
      overflow-y: auto;
    }

    .observability-panel {
      border-right: 1px solid var(--border);
      min-height: 320px;
    }
  }
</style>
