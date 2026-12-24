<script lang="ts">
  import { onDestroy } from 'svelte'
  import { gameState, isLevelComplete, revealHint, completeLevel, setScreen, startLevel } from '../lib/stores/game'
  import { loadLevel } from '../lib/game/levelManager'
  import { playerSave } from '../lib/stores/player'
  import { certObjectiveFor } from '../lib/content/certAlignment'

  interface Props {
    onTypeCommand?: (command: string) => void
  }

  let { onTypeCommand }: Props = $props()

  let certObjective = $derived(
    $gameState.currentLevel ? certObjectiveFor($gameState.currentLevel) : null,
  )

  let revealedHints: string[] = $state([])
  let elapsed = $state(0)
  let interval: ReturnType<typeof setInterval> | undefined
  let autoHintTimer: ReturnType<typeof setTimeout> | undefined
  let result: { score: number; stars: number } | null = $state(null)
  let lastLevelId: string | null = null

  const AUTO_HINT_DELAY = 15_000
  const BASICS_CATEGORIES = new Set(['basics'])

  $effect(() => {
    const level = $gameState.currentLevel
    if (!level || level.id === lastLevelId) return

    lastLevelId = level.id
    elapsed = 0
    revealedHints = []
    result = null
    if (interval) clearInterval(interval)
    if (autoHintTimer) clearTimeout(autoHintTimer)
    interval = setInterval(() => {
      elapsed = Math.floor((Date.now() - $gameState.startTime) / 1000)
    }, 1000)

    if (BASICS_CATEGORIES.has(level.category) && level.hints.length > 0) {
      autoHintTimer = setTimeout(() => {
        if ($gameState.commandCount === 0 && revealedHints.length === 0) {
          onRevealHint()
        }
      }, AUTO_HINT_DELAY)
    }
  })

  $effect(() => {
    if ($isLevelComplete && !result) {
      result = completeLevel()
    }
  })

  function nextLevel() {
    const level = $gameState.currentLevel
    if (!level || level.unlocks.length === 0) {
      setScreen('menu')
      return
    }
    const next = loadLevel(level.unlocks[0])
    if (next) {
      result = null
      startLevel(next)
    } else {
      setScreen('menu')
    }
  }

  function formatTime(s: number): string {
    const min = Math.floor(s / 60).toString().padStart(2, '0')
    const sec = (s % 60).toString().padStart(2, '0')
    return `${min}:${sec}`
  }

  function onRevealHint() {
    const hint = revealHint()
    if (hint) revealedHints = [...revealedHints, hint]
  }

  const allHintsRevealed = $derived(
    $gameState.currentLevel !== null &&
      $gameState.hintsRevealed >= $gameState.currentLevel.hints.length,
  )

  const showMeAvailable = $derived(
    !$isLevelComplete &&
      $gameState.currentLevel !== null &&
      $gameState.currentLevel.hints.length > 0 &&
      (allHintsRevealed || $playerSave.settings.learningMode) &&
      onTypeCommand !== undefined,
  )

  function handleShowMe() {
    const level = $gameState.currentLevel
    if (!level || !onTypeCommand) return
    const lastHint = level.hints[level.hints.length - 1]
    if (lastHint) onTypeCommand(lastHint)
  }

  onDestroy(() => {
    if (interval) clearInterval(interval)
    if (autoHintTimer) clearTimeout(autoHintTimer)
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

    {#if certObjective}
      <div class="cert-badge" title="This level maps to a real {certObjective.cert} exam domain">
        <span class="cert-tag">{certObjective.cert}</span>
        <span class="cert-domain">{certObjective.domain}</span>
        <span class="cert-weight">{certObjective.weight}</span>
      </div>
    {/if}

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

    {#if $gameState.currentLevel.manifests}
      <div class="files">
        <div class="section-label">FILES</div>
        {#each Object.entries($gameState.currentLevel.manifests) as [filename, content]}
          <div class="file">
            <div class="file-name">{filename}</div>
            <pre class="file-content">{content}</pre>
          </div>
        {/each}
      </div>
    {/if}

    {#if $isLevelComplete && !result}
      <div class="complete-banner">✓ Nivel completo</div>
    {/if}

    {#if result}
      {#if $playerSave.settings.learningMode}
        <div class="complete-banner">✓ Nivel completo</div>
      {:else}
        <div class="result">
          <div class="stars-big">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</div>
          <div class="score">Score: {result.score}</div>
        </div>
      {/if}
      <div class="result-actions">
        <button onclick={nextLevel}>Next Level →</button>
        <button onclick={() => setScreen('menu')}>Menu</button>
      </div>
    {/if}

    {#if !$playerSave.settings.learningMode}
      <div class="stats">
        <span class="stat">⏱ {formatTime(elapsed)}</span>
        <span class="stat">
          Cmds: {$gameState.commandCount}{$gameState.currentLevel.maxCommands ? '/' + $gameState.currentLevel.maxCommands : ''}
        </span>
      </div>
    {/if}

    <div class="hints">
      {#each revealedHints as hint}
        <div class="hint">💡 {hint}</div>
      {/each}
      {#if $gameState.hintsRevealed < $gameState.currentLevel.hints.length}
        <button class="hint-btn" onclick={onRevealHint}>
          💡 Pista ({$gameState.hintsRevealed + 1}/{$gameState.currentLevel.hints.length})
        </button>
      {/if}
      {#if showMeAvailable}
        <button class="show-me-btn" onclick={handleShowMe}>
          ✨ Mostrame el comando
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

  .cert-badge {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 6px 0 2px;
    font-size: 11px;
    color: #a6adc8;
  }

  .cert-tag {
    font-weight: 700;
    color: #1e1e2e;
    background: #89b4fa;
    padding: 1px 6px;
    border-radius: 4px;
    letter-spacing: 0.03em;
  }

  .cert-domain {
    color: #cdd6f4;
  }

  .cert-weight {
    color: #6c7086;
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
    color: #a6e3a1;
  }

  .check {
    font-size: 14px;
    flex-shrink: 0;
    color: #6c7086;
  }

  .objective.done .check {
    color: #a6e3a1;
  }

  .obj-text {
    line-height: 1.4;
  }

  .files {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .file-name {
    color: #89b4fa;
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
    margin-bottom: 4px;
  }

  .file-content {
    background: #11111b;
    color: #a6adc8;
    padding: 8px;
    border-radius: 4px;
    font-size: 11px;
    font-family: 'JetBrains Mono', monospace;
    white-space: pre-wrap;
    margin: 0;
    overflow-x: auto;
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
    color: #f9e2af;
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

  .show-me-btn {
    background: rgba(166, 227, 161, 0.1);
    border: 1px solid #a6e3a1;
    color: #a6e3a1;
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
    text-align: left;
    transition: background 0.15s;
  }

  .show-me-btn:hover {
    background: rgba(166, 227, 161, 0.2);
  }

  .no-level {
    padding: 12px;
    color: #6c7086;
    font-size: 12px;
  }

  .result {
    text-align: center;
    padding: 12px;
    background: #1e1e2e;
    border-radius: 6px;
    border: 1px solid #313244;
  }

  .stars-big {
    font-size: 32px;
    color: #f9e2af;
    letter-spacing: 4px;
  }

  .score {
    font-size: 18px;
    margin: 8px 0;
    color: #cdd6f4;
    font-family: 'JetBrains Mono', monospace;
  }

  .result-actions {
    display: flex;
    gap: 8px;
    justify-content: center;
    margin-top: 10px;
  }

  .result-actions button {
    padding: 8px 16px;
    border-radius: 6px;
    border: 1px solid #45475a;
    background: #313244;
    color: #cdd6f4;
    cursor: pointer;
    font-size: 12px;
    transition: background 0.15s;
  }

  .result-actions button:hover {
    background: #45475a;
  }
</style>
