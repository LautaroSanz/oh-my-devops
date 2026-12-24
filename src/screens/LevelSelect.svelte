<script lang="ts">
  import { getAllLevels } from '../lib/game/levelManager'
  import { startLevel } from '../lib/stores/game'
  import { playerSave } from '../lib/stores/player'
  import { isLevelUnlocked } from '../lib/game/progression'
  import { checkAchievements, getAllAchievements } from '../lib/gamification/achievements'
  import { certObjectiveFor } from '../lib/content/certAlignment'
  import type { Level } from '../lib/game/objectives'

  const levels = getAllLevels()
  const basics = levels.filter((l) => l.id.startsWith('basics'))
  const challenges = levels.filter((l) => l.id.startsWith('challenges'))
  const advanced = levels.filter((l) => l.id.startsWith('advanced'))
  const allAchievements = getAllAchievements()

  const earned = $derived(checkAchievements($playerSave.levels, $playerSave.stats, levels.length))
  const anyChallengeLocked = $derived(challenges.some((l) => !isLevelUnlocked(l, levels, $playerSave.levels)))
  const anyAdvancedLocked = $derived(advanced.some((l) => !isLevelUnlocked(l, levels, $playerSave.levels)))

  function locked(level: Level): boolean {
    return !isLevelUnlocked(level, levels, $playerSave.levels)
  }

  function stars(level: Level): number {
    return $playerSave.levels[level.id]?.stars ?? 0
  }

  function starDisplay(level: Level): string {
    const won = stars(level)
    return '★'.repeat(won) + '☆'.repeat(3 - won)
  }

  function certLine(level: Level): string {
    const c = certObjectiveFor(level)
    return `${c.cert} · ${c.domain}`
  }

  function select(level: Level): void {
    if (locked(level)) return
    startLevel(level)
  }
</script>

<div class="select-screen">
  <header>
    <h1>oh-my-iac</h1>
    <span class="badge">🏆 {earned.length}/{allAchievements.length}</span>
  </header>
  <p>Elegí un nivel para empezar</p>

  {#if $playerSave.streak.current > 0}
    <p
      class="streak"
      title="Días seguidos practicando · racha más larga: {$playerSave.streak.longest}"
      style="margin:4px 0 12px;color:var(--orange,#fab387);font-size:14px;font-weight:600"
    >
      🔥 {$playerSave.streak.current} día{$playerSave.streak.current === 1 ? '' : 's'} de racha
    </p>
  {/if}

  <section>
    <h2>Básicos</h2>
    <ul>
      {#each basics as level (level.id)}
        <li>
          <button onclick={() => select(level)}>
            <span class="title">{level.title}</span>
            <span class="desc">{level.description}</span>
            <span class="cert" style="display:inline-block;margin-top:4px;font-size:11px;color:var(--muted,#89b4fa)">🎓 {certLine(level)}</span>
            {#if stars(level) > 0}
              <span class="stars">{starDisplay(level)}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  </section>

  <section>
    <h2>Desafíos</h2>
    {#if anyChallengeLocked}
      <p class="lock-note">🔒 Completá todos los niveles básicos para desbloquear los desafíos</p>
    {/if}
    <ul>
      {#each challenges as level (level.id)}
        <li>
          <button
            onclick={() => select(level)}
            disabled={locked(level)}
            class:locked={locked(level)}
          >
            <span class="title">{locked(level) ? '🔒 ' : ''}{level.title}</span>
            <span class="desc">{level.description}</span>
            <span class="cert" style="display:inline-block;margin-top:4px;font-size:11px;color:var(--muted,#89b4fa)">🎓 {certLine(level)}</span>
            {#if !locked(level) && stars(level) > 0}
              <span class="stars">{starDisplay(level)}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  </section>

  <section>
    <h2>Avanzado</h2>
    {#if anyAdvancedLocked}
      <p class="lock-note">🔒 Completá todos los desafíos para desbloquear el nivel avanzado</p>
    {/if}
    <ul>
      {#each advanced as level (level.id)}
        <li>
          <button
            onclick={() => select(level)}
            disabled={locked(level)}
            class:locked={locked(level)}
          >
            <span class="title">{locked(level) ? '🔒 ' : ''}{level.title}</span>
            <span class="desc">{level.description}</span>
            <span class="cert" style="display:inline-block;margin-top:4px;font-size:11px;color:var(--muted,#89b4fa)">🎓 {certLine(level)}</span>
            {#if !locked(level) && stars(level) > 0}
              <span class="stars">{starDisplay(level)}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  </section>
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

  header {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: 100%;
    max-width: 480px;
  }

  h1 {
    font-size: 28px;
  }

  .badge {
    margin-left: auto;
    font-size: 14px;
    color: var(--text-muted);
    font-family: monospace;
  }

  p {
    color: var(--text-muted);
    margin-bottom: 8px;
  }

  section {
    width: 100%;
    max-width: 480px;
    margin-top: 16px;
  }

  h2 {
    font-size: 16px;
    color: var(--text-muted);
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .lock-note {
    font-size: 13px;
    color: var(--yellow);
    margin-bottom: 8px;
  }

  ul {
    list-style: none;
    width: 100%;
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

  button:hover:not(:disabled) {
    border-color: var(--blue);
  }

  button.locked,
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .title {
    font-weight: bold;
  }

  .desc {
    font-size: 13px;
    color: var(--text-muted);
  }

  .stars {
    font-size: 13px;
    color: var(--yellow);
    letter-spacing: 2px;
  }
</style>
