<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { getAllAchievements } from '../lib/gamification/achievements'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import type { Level } from '../lib/game/objectives'

  const levels = getAllLevels()
  const achievementDefs = getAllAchievements()
  const basicsLevels = levels.filter((l) => l.category === 'basics')
  const challengesLevels = levels.filter((l) => l.category === 'challenges')

  const allBasicsComplete = $derived(
    basicsLevels.length > 0 && basicsLevels.every((l) => $playerSave.levels[l.id]?.completed === true),
  )
  const allChallengesComplete = $derived(
    challengesLevels.length > 0 && challengesLevels.every((l) => $playerSave.levels[l.id]?.completed === true),
  )

  function isLocked(level: Level): boolean {
    if (level.category === 'challenges') return !allBasicsComplete
    if (level.category === 'advanced') return !allChallengesComplete
    return false
  }

  function lockedMessage(level: Level): string {
    if (level.category === 'advanced') return 'Completá los desafíos para desbloquear'
    return 'Completá los niveles básicos para desbloquear'
  }

  function onSelectLevel(level: Level): void {
    if (isLocked(level)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-monitoring</h1>
  <p>Elegí un nivel para empezar</p>

  <details class="achievements-panel">
    <summary>🏆 Logros: {$playerSave.achievements.length}/{achievementDefs.length}</summary>
    <ul>
      {#each achievementDefs as achievement (achievement.id)}
        {@const earned = $playerSave.achievements.includes(achievement.id)}
        <li class:earned>
          <span class="badge">{earned ? '🏆' : '🔒'}</span>
          <span class="achievement-text">
            <span class="achievement-title">{achievement.title}</span>
            <span class="achievement-desc">{achievement.description}</span>
          </span>
        </li>
      {/each}
    </ul>
  </details>

  <ul class="levels">
    {#each levels as level (level.id)}
      {@const locked = isLocked(level)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button class:locked onclick={() => onSelectLevel(level)} disabled={locked}>
          <span class="title">{locked ? '🔒 ' : ''}{level.title}</span>
          <span class="desc">{locked ? lockedMessage(level) : level.description}</span>
          {#if progress?.completed}
            <span class="stars">{'⭐'.repeat(progress.stars)}</span>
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

  .achievements-panel {
    width: 100%;
    max-width: 480px;
    margin-bottom: 16px;
    color: var(--text-muted);
  }

  .achievements-panel summary {
    cursor: pointer;
    color: var(--yellow);
    font-weight: bold;
  }

  .achievements-panel ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 12px;
  }

  .achievements-panel li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    opacity: 0.5;
  }

  .achievements-panel li.earned {
    opacity: 1;
  }

  .badge { font-size: 18px; }

  .achievement-text { display: flex; flex-direction: column; }

  .achievement-title { font-weight: bold; color: var(--text); font-size: 14px; }

  .achievement-desc { font-size: 12px; }

  ul.levels {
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

  button:hover:not(:disabled) { border-color: var(--blue); }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { font-size: 13px; }
</style>
