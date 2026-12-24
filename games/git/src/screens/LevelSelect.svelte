<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { isLevelLocked } from '../lib/game/levelLock'

  const levels = getAllLevels()

  const REQUIRED_CATEGORY_LABEL: Record<string, string> = {
    basics: 'básicos',
    challenges: 'challenges',
  }

  function requiredCategoryLabel(category: string): string {
    if (category === 'advanced') return REQUIRED_CATEGORY_LABEL.challenges
    return REQUIRED_CATEGORY_LABEL.basics
  }
</script>

<div class="select-screen">
  <h1>oh-my-git</h1>
  <p>Elegí un nivel para empezar</p>
  <ul>
    {#each levels as level (level.id)}
      {@const locked = isLevelLocked(level, levels, $playerSave.levels)}
      <li>
        <button onclick={() => startLevel(level)} disabled={locked} class:locked>
          <span class="title">{locked ? '🔒 ' : ''}{level.title}</span>
          <span class="desc">
            {locked
              ? `Completá todos los niveles de ${requiredCategoryLabel(level.category)} para desbloquear`
              : level.description}
          </span>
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

  button.locked {
    cursor: not-allowed;
    opacity: 0.6;
  }

  button.locked:hover { border-color: var(--border); }

  .title { font-weight: bold; }

  .desc { font-size: 13px; color: var(--text-muted); }
</style>
