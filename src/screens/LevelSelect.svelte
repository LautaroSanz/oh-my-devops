<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { isLevelLocked, isAdvancedLevel } from '../lib/game/progression'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'

  const levels = getAllLevels()
  const totalAchievements = getAllAchievements().length

  const earnedAchievements = $derived(
    checkAchievements($playerSave.levels, $playerSave.stats, levels.length).length,
  )
</script>

<div class="select-screen">
  <div class="header-row">
    <h1>oh-my-networking</h1>
    <span class="achievements-badge">🏆 {earnedAchievements}/{totalAchievements}</span>
  </div>
  <p>Elegí un nivel para empezar</p>
  <ul>
    {#each levels as level (level.id)}
      {@const locked = isLevelLocked(level, levels, $playerSave.levels)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button onclick={() => startLevel(level)} disabled={locked}>
          <span class="title">
            {level.title}
            {#if locked}<span class="lock">🔒</span>{/if}
          </span>
          <span class="desc">
            {locked
              ? isAdvancedLevel(level)
                ? 'Completá todos los niveles de challenges para desbloquear'
                : 'Completá todos los niveles de basics para desbloquear'
              : level.description}
          </span>
          {#if progress?.completed}
            <span class="stars">{'★'.repeat(progress.stars)}{'☆'.repeat(3 - progress.stars)}</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .select-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 100vh;
    padding: 48px 16px;
    gap: 8px;
    overflow-y: auto;
  }

  .header-row {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  h1 { font-size: 28px; }

  .achievements-badge {
    font-size: 14px;
    color: var(--text-muted);
    font-family: monospace;
  }

  p { color: var(--text-muted); margin-bottom: 24px; }

  ul {
    list-style: none;
    width: 100%;
    max-width: 480px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  button {
    width: 100%;
    text-align: left;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px 16px;
    color: var(--text);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  button:hover { border-color: var(--blue); }

  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  button:disabled:hover { border-color: var(--border); }

  .title { font-weight: bold; display: flex; align-items: center; gap: 6px; }

  .lock { font-size: 13px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { color: var(--yellow); font-size: 13px; letter-spacing: 2px; }
</style>
