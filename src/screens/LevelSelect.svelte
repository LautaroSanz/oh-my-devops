<script lang="ts">
  import { getAllLevels, isLevelUnlocked } from '../lib/game/levelManager'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  let unlockedIds = $derived(
    new Set(levels.filter((l) => isLevelUnlocked(l, levels, $playerSave.levels)).map((l) => l.id)),
  )
  let earnedAchievements = $derived(
    checkAchievements($playerSave.levels, $playerSave.stats, levels.length),
  )

  function onSelect(level: (typeof levels)[number]) {
    if (unlockedIds.has(level.id)) startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-pipeline</h1>
  <p>Elegí un nivel para empezar</p>

  <ul>
    {#each levels as level (level.id)}
      {@const progress = $playerSave.levels[level.id]}
      {@const unlocked = unlockedIds.has(level.id)}
      <li>
        <button
          class="level-card"
          class:locked={!unlocked}
          class:challenges={level.category === 'challenges'}
          class:advanced={level.category === 'advanced'}
          onclick={() => onSelect(level)}
          disabled={!unlocked}
        >
          <span class="info">
            <span class="title">{level.title}</span>
            <span class="desc">{level.description}</span>
          </span>
          {#if progress?.completed}
            <span class="stars">{'★'.repeat(progress.stars)}{'☆'.repeat(3 - progress.stars)}</span>
          {/if}
          {#if !unlocked}<span class="lock">🔒</span>{/if}
        </button>
      </li>
    {/each}
  </ul>

  {#if levels.some((l) => l.category === 'challenges' && !unlockedIds.has(l.id))}
    <p class="unlock-hint">🔒 Completá los 4 niveles básicos para desbloquear los challenges</p>
  {/if}
  {#if levels.some((l) => l.category === 'advanced' && !unlockedIds.has(l.id))}
    <p class="unlock-hint">🔒 Completá todos los niveles challenges para desbloquear los avanzados</p>
  {/if}

  <details class="achievements">
    <summary>🏆 Logros ({earnedAchievements.length}/{allAchievements.length})</summary>
    <ul class="achievement-list">
      {#each allAchievements as achievement}
        {@const earned = earnedAchievements.includes(achievement.id)}
        <li class:earned>
          <span class="icon">{earned ? '🏆' : '🔒'}</span>
          <span class="achievement-info">
            <span class="name">{achievement.title}</span>
            <span class="achievement-desc">{achievement.description}</span>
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

  .level-card {
    width: 100%;
    text-align: left;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px 16px;
    color: var(--text);
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .level-card:hover:not(.locked) { border-color: var(--blue); }

  .level-card.challenges { border-left: 3px solid var(--purple); }

  .level-card.advanced { border-left: 3px solid var(--orange); }

  .level-card.locked { opacity: 0.45; cursor: not-allowed; }

  .info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { color: var(--yellow); font-size: 14px; flex-shrink: 0; }

  .lock { font-size: 14px; flex-shrink: 0; }

  .unlock-hint {
    max-width: 480px;
    color: var(--text-muted);
    font-size: 13px;
    text-align: center;
    margin-top: 4px;
  }

  .achievements {
    width: 100%;
    max-width: 480px;
    margin-top: 16px;
    color: var(--text-muted);
  }

  .achievements summary {
    cursor: pointer;
    padding: 8px 0;
    font-size: 14px;
  }

  .achievement-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
  }

  .achievement-list li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 6px;
    opacity: 0.5;
  }

  .achievement-list li.earned {
    opacity: 1;
    border-color: var(--yellow);
  }

  .icon { font-size: 18px; flex-shrink: 0; }

  .achievement-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name { font-weight: 600; font-size: 13px; color: var(--text); }

  .achievement-desc { font-size: 12px; }
</style>
