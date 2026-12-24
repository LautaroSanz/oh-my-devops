<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel, setScreen } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import type { Level } from '../lib/game/objectives'

  const levels = getAllLevels()
  const basicsLevels = levels.filter((l) => l.category === 'basics')
  const challengesLevels = levels.filter((l) => l.category === 'challenges')

  const basicsComplete = $derived(
    basicsLevels.length > 0 &&
      basicsLevels.every((l) => $playerSave.levels[l.id]?.completed === true),
  )

  const challengesComplete = $derived(
    challengesLevels.length > 0 &&
      challengesLevels.every((l) => $playerSave.levels[l.id]?.completed === true),
  )

  function isLocked(level: Level): boolean {
    if (level.category === 'challenges') return !basicsComplete
    if (level.category === 'advanced') return !challengesComplete
    return false
  }

  function lockHint(level: Level): string {
    return level.category === 'advanced'
      ? 'Completá todos los desafíos para desbloquear'
      : 'Completá todos los niveles básicos para desbloquear'
  }

  function starsFor(levelId: string): number {
    return $playerSave.levels[levelId]?.stars ?? 0
  }

  function onSelect(level: Level) {
    if (isLocked(level)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <header>
    <h1>oh-my-docker</h1>
    <button class="achievements-link" onclick={() => setScreen('achievements')}>🏆 Logros</button>
  </header>
  <p>Elegí un nivel para empezar</p>
  <ul>
    {#each levels as level (level.id)}
      {@const locked = isLocked(level)}
      {@const earnedStars = starsFor(level.id)}
      <li>
        <button class:locked onclick={() => onSelect(level)} disabled={locked}>
          <span class="title">
            {#if locked}🔒{/if}
            {level.title}
          </span>
          <span class="desc">{level.description}</span>
          {#if locked}
            <span class="lock-hint">{lockHint(level)}</span>
          {:else}
            <span class="stars">{'★'.repeat(earnedStars)}{'☆'.repeat(3 - earnedStars)}</span>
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
    padding: 32px 16px;
    gap: 8px;
    overflow-y: auto;
  }

  header {
    width: 100%;
    max-width: 480px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h1 { font-size: 28px; }

  .achievements-link {
    background: var(--bg-overlay);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 8px 14px;
    color: var(--text);
    cursor: pointer;
    font-size: 14px;
  }

  .achievements-link:hover { border-color: var(--yellow); }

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

  button:hover:not(:disabled) { border-color: var(--blue); }

  button.locked {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }

  .stars { color: var(--yellow); font-size: 14px; }

  .lock-hint { font-size: 12px; color: var(--text-muted); font-style: italic; }
</style>
