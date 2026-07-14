<script lang="ts">
  import ClusterView from './ClusterView.svelte'
  import ClusterViewSketch from './ClusterViewSketch.svelte'
  import { playerSave, setClusterView } from '../lib/stores/player'
  import type { ClusterViewMode } from '../lib/stores/player'

  const mode = $derived($playerSave.settings.clusterView)

  function toggle() {
    const next: ClusterViewMode = mode === 'formal' ? 'sketch' : 'formal'
    setClusterView(next)
  }
</script>

<div class="cluster-panel-wrapper">
  <div class="view-toggle">
    <button
      class="toggle-btn"
      class:active={mode === 'sketch'}
      onclick={toggle}
      title={mode === 'sketch' ? 'Cambiar a vista formal' : 'Cambiar a vista sketch'}
    >
      {mode === 'sketch' ? '📋 Formal' : '✏️ Sketch'}
    </button>
  </div>

  <div class="view-content">
    {#if mode === 'sketch'}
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
    justify-content: flex-end;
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
