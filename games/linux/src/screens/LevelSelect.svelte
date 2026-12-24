<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave, setHasSeenOnboarding } from '../lib/stores/player'
  import { isLevelLocked } from '../lib/game/progression'
  import { getAllAchievements, checkAchievements } from '../lib/gamification/achievements'
  import OnboardingOverlay from '../components/OnboardingOverlay.svelte'

  const levels = getAllLevels()
  const allAchievements = getAllAchievements()

  const earnedAchievements = $derived(
    checkAchievements($playerSave.levels, $playerSave.stats, levels.length),
  )

  function onSelect(level: (typeof levels)[number]) {
    if (isLevelLocked(level, $playerSave.levels, levels)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <h1>oh-my-linux</h1>
  <p>Elegí un nivel para empezar</p>
  <p class="achievements-summary">🏆 {earnedAchievements.length}/{allAchievements.length} logros</p>

  <ul>
    {#each levels as level (level.id)}
      {@const locked = isLevelLocked(level, $playerSave.levels, levels)}
      {@const progress = $playerSave.levels[level.id]}
      <li>
        <button onclick={() => onSelect(level)} disabled={locked} class:locked>
          <span class="title">
            {#if locked}<span class="lock-icon">🔒</span>{/if}
            {level.title}
          </span>
          <span class="desc">{level.description}</span>
          {#if progress?.completed}
            <span class="stars">{'⭐'.repeat(progress.stars)}{'☆'.repeat(3 - progress.stars)}</span>
          {:else if locked}
            <span class="hint-text">Completá todos los niveles básicos para destrabarlo</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
</div>

{#if !$playerSave.hasSeenOnboarding}
  <OnboardingOverlay onDismiss={() => setHasSeenOnboarding(true)} />
{/if}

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

  .achievements-summary {
    font-size: 14px;
    margin-bottom: 24px;
  }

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

  button.locked {
    opacity: 0.55;
    cursor: not-allowed;
  }

  button.locked:hover { border-color: var(--border); }

  .title { font-weight: bold; display: flex; align-items: center; gap: 6px; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { font-size: 14px; }

  .hint-text { font-size: 12px; color: var(--orange); }

  .lock-icon { font-size: 13px; }
</style>
