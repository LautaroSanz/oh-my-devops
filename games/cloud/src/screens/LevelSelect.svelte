<script lang="ts">
  import { getAllLevels, isLevelUnlocked } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { checkAchievements, getAllAchievements } from '../lib/gamification/achievements'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  const earnedIds = $derived(checkAchievements($playerSave.levels, $playerSave.stats, levels.length))

  function stars(levelId: string): string {
    const count = $playerSave.levels[levelId]?.stars ?? 0
    return '★'.repeat(count) + '☆'.repeat(3 - count)
  }

  function unlocked(level: (typeof levels)[number]): boolean {
    return isLevelUnlocked(level, levels, $playerSave.levels)
  }
</script>

<div class="select-screen">
  <h1>oh-my-cloud</h1>
  <p>Elegí un nivel para empezar</p>

  <div class="achievements-strip">
    <span class="achievements-count">🏆 Logros: {earnedIds.length}/{allAchievements.length}</span>
    <ul class="badges">
      {#each allAchievements as achievement (achievement.id)}
        <li
          class:earned={earnedIds.includes(achievement.id)}
          title="{achievement.title} — {achievement.description}"
        >
          🏅
        </li>
      {/each}
    </ul>
  </div>

  <ul class="levels">
    {#each levels as level (level.id)}
      {@const isUnlocked = unlocked(level)}
      {@const completed = $playerSave.levels[level.id]?.completed ?? false}
      <li>
        <button
          class:locked={!isUnlocked}
          disabled={!isUnlocked}
          onclick={() => startLevel(level)}
        >
          <span class="title">
            {level.title}
            {#if !isUnlocked}<span class="lock">🔒</span>{/if}
          </span>
          <span class="desc">{level.description}</span>
          {#if completed}
            <span class="stars">{stars(level.id)}</span>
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

  h1 { font-size: 28px; }

  p { color: var(--text-muted); margin-bottom: 8px; }

  .achievements-strip {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 24px;
  }

  .achievements-count {
    font-size: 13px;
    color: var(--text-muted);
  }

  .badges {
    list-style: none;
    display: flex;
    gap: 4px;
  }

  .badges li {
    opacity: 0.25;
    font-size: 16px;
    filter: grayscale(1);
  }

  .badges li.earned {
    opacity: 1;
    filter: none;
  }

  .levels {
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

  button.locked {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .title {
    font-weight: bold;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .lock { font-size: 12px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars {
    font-size: 14px;
    color: var(--yellow);
  }
</style>
