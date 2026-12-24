<script lang="ts">
  import { linuxState } from '../lib/stores/linux'
  import { buildEnvList } from '../lib/view/filetree'

  const rows = $derived(buildEnvList($linuxState))
</script>

<section class="panel" aria-label="Variables de entorno">
  <h3>
    entorno
    {#if rows.length > 0}<span class="count">{rows.length}</span>{/if}
  </h3>

  {#if rows.length === 0}
    <p class="empty">sin variables — <code>export VAR=valor</code></p>
  {:else}
    <ul>
      {#each rows as row (row.name)}
        <li>
          <span class="name">{row.name}</span><span class="eq">=</span><span class="value"
            >{row.value}</span
          >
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
    opacity: 0.75;
    font-weight: 400;
  }

  .empty {
    padding: 8px 10px;
    font-size: 11px;
    color: var(--text-muted);
    opacity: 0.6;
  }

  .empty code {
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  }

  ul {
    list-style: none;
    overflow-y: auto;
    min-height: 0;
    padding: 2px 0;
  }

  li {
    padding: 2px 10px;
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name { color: var(--blue); }
  .eq { color: var(--text-muted); opacity: 0.6; }
  .value { color: var(--text); }
</style>
