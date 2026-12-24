<script lang="ts">
  import { setScreen, startLevel } from '../lib/stores/game'
  import { getAllLevels, getUnlockedLevels } from '../lib/game/levelManager'
  import { playerSave } from '../lib/stores/player'

  const levels = getAllLevels()
  let unlocked = $derived(getUnlockedLevels($playerSave.levels))

  const categoryColors: Record<string, string> = {
    basics: 'var(--green)',
    workloads: 'var(--blue)',
    config: 'var(--yellow)',
    debugging: 'var(--red)',
    challenges: 'var(--purple)',
    advanced: 'var(--orange)',
  }

  function onSelectLevel(level: ReturnType<typeof getAllLevels>[number]) {
    if (unlocked.includes(level.id)) {
      startLevel(level)
    }
  }
</script>

<div class="menu">
  <h1>oh-my-kube</h1>
  <p class="subtitle">Learn Kubernetes interactively</p>

  {#if $playerSave.streak.current > 0}
    <p
      class="streak"
      title="Consecutive days practising · longest streak: {$playerSave.streak.longest}"
      style="margin:4px 0 0;color:var(--orange,#fab387);font-size:14px;font-weight:600"
    >
      🔥 {$playerSave.streak.current} day{$playerSave.streak.current === 1 ? '' : 's'} streak
    </p>
  {/if}

  <div class="actions">
    <button class="sandbox-btn" onclick={() => setScreen('sandbox')}>
      🔧 Sandbox
    </button>
    <button class="achievements-btn" onclick={() => setScreen('achievements')}>
      🏆 Achievements
    </button>
    <button class="settings-btn" onclick={() => setScreen('settings')}>
      ⚙ Settings
    </button>
  </div>

  <div class="level-grid">
    {#each levels as level}
      {@const isUnlocked = unlocked.includes(level.id)}
      {@const progress = $playerSave.levels[level.id]}
      <button
        class="level-card"
        class:locked={!isUnlocked}
        class:completed={progress?.completed}
        style="--cat-color: {categoryColors[level.category] ?? 'var(--text)'}"
        onclick={() => onSelectLevel(level)}
        disabled={!isUnlocked}
      >
        <span class="category-dot" style="background: {categoryColors[level.category]}"></span>
        <span class="level-title">{level.title}</span>
        {#if $playerSave.settings.learningMode}
          {#if progress?.completed}<span class="done-check">✓</span>{/if}
        {:else}
          <span class="stars">
            {'★'.repeat(progress?.stars ?? 0)}{'☆'.repeat(3 - (progress?.stars ?? 0))}
          </span>
        {/if}
        {#if !isUnlocked}<span class="lock">🔒</span>{/if}
      </button>
    {/each}
  </div>

  {#if levels.length === 0}
    <p class="no-levels">No levels loaded yet. They'll appear here once level content is added.</p>
  {/if}
</div>

<style>
  .menu {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 48px 24px;
    gap: 24px;
    height: 100vh;
    overflow-y: auto;
  }

  h1 { font-size: 48px; font-weight: 800; }

  .subtitle { color: var(--text-muted); font-size: 18px; }

  .actions { display: flex; gap: 12px; }

  .actions button {
    padding: 10px 20px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-surface);
    color: var(--text);
    font-size: 16px;
    cursor: pointer;
  }

  .actions button:hover { background: var(--bg-overlay); }

  .level-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 12px;
    width: 100%;
    max-width: 800px;
  }

  .level-card {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-surface);
    color: var(--text);
    cursor: pointer;
    text-align: left;
    font-size: 14px;
    border-left: 3px solid var(--cat-color);
  }

  .level-card:hover:not(.locked) { background: var(--bg-overlay); }

  .level-card.locked { opacity: 0.4; cursor: not-allowed; }

  .level-card.completed { border-color: var(--green); }

  .category-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }

  .level-title { flex: 1; }

  .stars { color: var(--yellow); font-size: 12px; }

  .done-check { color: var(--green); font-size: 14px; }

  .lock { font-size: 12px; }

  .no-levels { color: var(--text-muted); font-style: italic; }
</style>
