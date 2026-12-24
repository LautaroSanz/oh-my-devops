<script lang="ts">
  import ClusterView from './ClusterView.svelte'
  import ClusterViewSketch from './ClusterViewSketch.svelte'
  import ClusterViewTopology from './ClusterViewTopology.svelte'
  import { playerSave, setClusterView } from '../lib/stores/player'
  import type { ClusterViewMode } from '../lib/stores/player'

  const CYCLE: ClusterViewMode[] = ['topology', 'sketch', 'formal']
  const LABEL: Record<ClusterViewMode, string> = {
    topology: '\u{1F578}\uFE0F Topolog\u00eda',
    sketch: '\u270F\uFE0F Sketch',
    formal: '\u{1F4CB} Formal',
  }

  const mode = $derived($playerSave.settings.clusterView)
  const next = $derived(CYCLE[(CYCLE.indexOf(mode) + 1) % CYCLE.length]!)
</script>

<div class="cluster-panel-wrapper">
  <div class="view-toggle">
    <span class="current">{LABEL[mode]}</span>
    <button
      class="toggle-btn"
      onclick={() => setClusterView(next)}
      title="Cambiar a vista {LABEL[next]}"
    >
      {LABEL[next]} →
    </button>
  </div>

  <div class="view-content">
    {#if mode === 'topology'}
      <ClusterViewTopology />
    {:else if mode === 'sketch'}
      <ClusterViewSketch />
    {:else}
      <ClusterView />
    {/if}
  </div>
</div>

<style>
  .cluster-panel-wrapper {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  .view-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 8px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }

  .toggle-btn {
    background: none;
    border: 1px solid var(--border);
    color: var(--text-muted);
    padding: 2px 10px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 11px;
    transition: all 0.15s;
  }

  .current {
    font-size: 11px;
    color: var(--text);
    font-weight: 500;
  }

  .toggle-btn:hover {
    color: var(--text);
    border-color: var(--text-muted);
  }

  .view-content {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
</style>
