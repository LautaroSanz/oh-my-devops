<script lang="ts">
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'
  import { getAllLevels } from '../lib/game/levelManager'
  import { playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'

  const allAchievements = getAllAchievements()
  const totalLevels = getAllLevels().length

  const earned = $derived(checkAchievements($playerSave.levels, $playerSave.stats, totalLevels))
</script>

<div class="achievements-screen">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">Logros</span>
    <span class="count">{earned.length}/{allAchievements.length}</span>
  </header>

  <div class="grid">
    {#each allAchievements as achievement}
      {@const unlocked = earned.includes(achievement.id)}
      <div class="achievement" class:locked={!unlocked}>
        <span class="icon">{unlocked ? '🏆' : '🔒'}</span>
        <div class="info">
          <span class="name">{achievement.title}</span>
          <span class="desc">{achievement.description}</span>
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .achievements-screen {
    height: 100vh;
    display: flex;
    flex-direction: column;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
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

  .title { font-weight: bold; font-size: 18px; }

  .count {
    margin-left: auto;
    color: var(--text-muted);
    font-size: 14px;
    font-family: monospace;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 12px;
    padding: 24px;
    overflow-y: auto;
  }

  .achievement {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-surface);
    transition: border-color 0.15s;
  }

  .achievement:not(.locked):hover {
    border-color: var(--yellow);
  }

  .achievement.locked {
    opacity: 0.4;
  }

  .icon {
    font-size: 28px;
    flex-shrink: 0;
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name {
    font-weight: 600;
    font-size: 14px;
  }

  .desc {
    font-size: 13px;
    color: var(--text-muted);
  }
</style>
