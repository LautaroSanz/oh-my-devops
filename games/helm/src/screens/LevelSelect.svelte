<script lang="ts">
  import { getAllLevels, getUnlockedLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  const unlocked = $derived(getUnlockedLevels($playerSave.levels))
  const earned = $derived(checkAchievements($playerSave.levels, $playerSave.stats, levels.length))

  function selectLevel(levelId: string, isUnlocked: boolean) {
    if (!isUnlocked) return
    const level = levels.find((l) => l.id === levelId)
    if (level) startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-helm</h1>
  <p>Elegí un nivel para empezar</p>

  <ul>
    {#each levels as level (level.id)}
      {@const isUnlocked = unlocked.includes(level.id)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button
          class:locked={!isUnlocked}
          disabled={!isUnlocked}
          onclick={() => selectLevel(level.id, isUnlocked)}
        >
          <span class="title">
            {level.title}
            {#if progress?.stars}<span class="stars">{'★'.repeat(progress.stars)}</span>{/if}
          </span>
          <span class="desc">{level.description}</span>
          {#if !isUnlocked}
            <span class="lock">
              🔒 {level.category === 'advanced'
                ? 'Completá todos los niveles de challenges para desbloquear'
                : 'Completá todos los niveles básicos para desbloquear'}
            </span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>

  <details class="achievements">
    <summary>🏆 Logros ({earned.length}/{allAchievements.length})</summary>
    <ul class="achievements-list">
      {#each allAchievements as achievement}
        {@const isEarned = earned.includes(achievement.id)}
        <li class:earned={isEarned}>
          <span class="icon">{isEarned ? '🏆' : '🔒'}</span>
          <span class="info">
            <span class="name">{achievement.title}</span>
            <span class="desc">{achievement.description}</span>
          </span>
        </li>
      {/each}
    </ul>
  </details>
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

  h1 { font-size: 28px; }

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

  button:hover:not(.locked) { border-color: var(--blue); }

  button.locked { opacity: 0.5; cursor: not-allowed; }

  .title { font-weight: bold; display: flex; align-items: center; gap: 8px; }

  .stars { color: var(--yellow); font-size: 13px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .lock { font-size: 12px; color: var(--text-muted); }

  .achievements {
    width: 100%;
    max-width: 480px;
    margin-top: 24px;
    color: var(--text-muted);
  }

  .achievements summary {
    cursor: pointer;
    padding: 8px 0;
    font-weight: bold;
    color: var(--text);
  }

  .achievements-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
  }

  .achievements-list li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px;
    background: var(--bg-surface);
    border-radius: 6px;
    opacity: 0.5;
  }

  .achievements-list li.earned { opacity: 1; }

  .info { display: flex; flex-direction: column; }

  .name { font-weight: bold; color: var(--text); font-size: 13px; }

  .info .desc { font-size: 12px; }
</style>
