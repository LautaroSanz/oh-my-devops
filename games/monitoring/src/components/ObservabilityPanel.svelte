<script lang="ts">
  import DependencyGraphView from './DependencyGraphView.svelte'
  import LogsPanel from './LogsPanel.svelte'
  import { buildDependencyGraph, groupLogsByService } from '../lib/view/dependencies'
  import { monitoringState } from '../lib/stores/monitoring'

  type View = 'graph' | 'logs'

  // Preferencia de sesión, no de jugador: no se persiste en el save. Agregar un
  // campo al save obliga a tocar el tipo, el default y el sanitizador, y esto no
  // lo justifica — es qué pestaña estabas mirando, no cómo querés jugar.
  let view: View = $state('graph')

  const graph = $derived(buildDependencyGraph($monitoringState))
  const logGroups = $derived(groupLogsByService($monitoringState))
  const logLines = $derived(logGroups.reduce((sum, g) => sum + g.entries.length, 0))

  const summary = $derived.by(() => {
    const count = (kind: string) => graph.nodes.filter((n) => n.kind === kind).length
    const parts = [
      `${count('metric')} métrica${count('metric') === 1 ? '' : 's'}`,
      `${count('series')} serie${count('series') === 1 ? '' : 's'}`,
      `${count('alert') + count('slo')} regla${count('alert') + count('slo') === 1 ? '' : 's'}`,
    ]
    const broken = graph.nodes.filter((n) => n.broken).length
    if (broken > 0) parts.push(`${broken} para mirar`)
    return parts.join(' · ')
  })
</script>

<div class="panel">
  <div class="tabs">
    <div class="group" role="tablist" aria-label="Vista del estado observable">
      <button
        role="tab"
        aria-selected={view === 'graph'}
        class:active={view === 'graph'}
        onclick={() => (view = 'graph')}
      >
        Dependencias
      </button>
      <button
        role="tab"
        aria-selected={view === 'logs'}
        class:active={view === 'logs'}
        onclick={() => (view = 'logs')}
      >
        Logs
        {#if logLines > 0}<span class="badge">{logLines}</span>{/if}
      </button>
    </div>
    <span class="summary">{summary}</span>
  </div>

  <div class="body">
    {#if view === 'graph'}
      <DependencyGraphView />
    {:else}
      <LogsPanel />
    {/if}
  </div>
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  .tabs {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 8px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }

  .group {
    display: flex;
    gap: 4px;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: none;
    border: 1px solid transparent;
    border-radius: 4px;
    color: var(--text-muted);
    padding: 2px 10px;
    cursor: pointer;
    font-size: 11px;
    transition: opacity 150ms ease-out;
  }

  button:hover {
    color: var(--text);
    border-color: var(--border);
  }

  button.active {
    color: var(--text);
    border-color: var(--border);
    background: var(--bg-overlay);
  }

  .badge {
    font-size: 9.5px;
    background: var(--bg);
    border-radius: 8px;
    padding: 0 5px;
    color: var(--text-muted);
  }

  .summary {
    font-size: 10px;
    color: var(--text-muted);
    text-align: right;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
</style>
