<script lang="ts">
  import { linuxState } from '../lib/stores/linux'
  import { buildProcessList } from '../lib/view/filetree'

  const rows = $derived(buildProcessList($linuxState))
  const alive = $derived(rows.filter((r) => r.alive).length)
</script>

<section class="panel" aria-label="Procesos">
  <h3>
    procesos
    {#if rows.length > 0}
      <span class="count">{alive} vivo{alive === 1 ? '' : 's'} / {rows.length}</span>
    {/if}
  </h3>

  {#if rows.length === 0}
    <p class="empty">sin procesos</p>
  {:else}
    <ul>
      {#each rows as row (row.pid)}
        <li class:killed={!row.alive}>
          <span class="dot" aria-hidden="true"></span>
          <span class="pid">{row.pid}</span>
          <span class="name">{row.name}</span>
          <span class="status">{row.status}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  h3 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 4px 10px;
    margin: 0;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--text-muted);
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }

  .count {
    letter-spacing: 0;
    text-transform: none;
    opacity: 0.75;
    font-weight: 400;
  }

  .empty {
    padding: 8px 10px;
    font-size: 11px;
    color: var(--text-muted);
    opacity: 0.6;
  }

  ul {
    list-style: none;
    overflow-y: auto;
    min-height: 0;
    padding: 2px 0;
  }

  li {
    display: grid;
    grid-template-columns: 8px 3.5em 1fr auto;
    align-items: center;
    gap: 8px;
    padding: 2px 10px;
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
    font-size: 11px;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--green);
  }

  .pid {
    color: var(--text-muted);
    text-align: right;
  }

  .name {
    color: var(--text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status {
    font-size: 9.5px;
    color: var(--green);
  }

  /* Un proceso muerto sigue en la tabla de `ps` — tachado, no ausente. */
  li.killed .dot { background: var(--red); }
  li.killed .name { color: var(--text-muted); text-decoration: line-through; }
  li.killed .status { color: var(--red); }
</style>
