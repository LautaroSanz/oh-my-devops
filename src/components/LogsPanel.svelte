<script lang="ts">
  import { groupLogsByService } from '../lib/view/dependencies'
  import { monitoringState } from '../lib/stores/monitoring'

  const groups = $derived(groupLogsByService($monitoringState))
  const total = $derived(groups.reduce((sum, g) => sum + g.entries.length, 0))
</script>

<div class="logs">
  {#if groups.length === 0}
    <p class="empty">Este nivel no trae logs.</p>
  {:else}
    <p class="hint">
      {total} línea{total === 1 ? '' : 's'} en {groups.length} servicio{groups.length === 1 ? '' : 's'}.
      El motor no liga logs a métricas — la correlación la hacés vos.
    </p>
    {#each groups as group (group.service)}
      <section>
        <h4>
          <code>{group.service}</code>
          <span class="count">{group.entries.length}</span>
        </h4>
        <ul>
          {#each group.entries as entry, i (i)}
            <li class={entry.level}>{entry.message}</li>
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
</div>

<style>
  .logs {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 10px;
    font-size: 11px;
  }

  .empty,
  .hint {
    color: var(--text-muted);
    font-size: 10.5px;
    line-height: 1.5;
  }

  h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    font-weight: 600;
    margin-bottom: 4px;
  }

  h4 code {
    color: var(--blue);
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  }

  .count {
    color: var(--text-muted);
    font-size: 10px;
    background: var(--bg-overlay);
    border-radius: 8px;
    padding: 0 6px;
  }

  ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    border-left: 2px solid var(--border);
    padding-left: 8px;
  }

  li {
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
    font-size: 10.5px;
    line-height: 1.45;
    color: var(--text-muted);
    word-break: break-word;
  }

  li.error {
    color: var(--red);
  }

  li.warn {
    color: var(--yellow);
  }

  li.info {
    color: var(--text-muted);
  }
</style>
