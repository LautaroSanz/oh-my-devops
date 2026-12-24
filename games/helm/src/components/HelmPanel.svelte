<script lang="ts">
  import ReleaseLineage from './ReleaseLineage.svelte'
  import RevisionLadder from './RevisionLadder.svelte'
  import { playerSave, setHelmView } from '../lib/stores/player'
  import type { HelmViewMode } from '../lib/stores/player'

  const CYCLE: HelmViewMode[] = ['history', 'lineage']

  const LABEL: Record<HelmViewMode, string> = {
    history: '⏱️ Revisiones',
    lineage: '\u{1F4E6} Procedencia',
  }

  const HINT: Record<HelmViewMode, string> = {
    history: 'Qué revisión corre ahora y qué cambió en cada paso',
    lineage: 'De qué repo salió el chart y qué release lo usa',
  }

  const mode = $derived($playerSave.settings.helmView)
  const next = $derived(CYCLE[(CYCLE.indexOf(mode) + 1) % CYCLE.length]!)
</script>

<div class="helm-panel">
  <div class="view-toggle">
    <span class="current">{LABEL[mode]}</span>
    <span class="hint">{HINT[mode]}</span>
    <button class="toggle-btn" onclick={() => setHelmView(next)} title="Cambiar a vista {LABEL[next]}">
      {LABEL[next]} →
    </button>
  </div>

  <div class="view-content">
    {#if mode === 'history'}
      <RevisionLadder />
    {:else}
      <ReleaseLineage />
    {/if}
  </div>
</div>

<style>
  .helm-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  .view-toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 8px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }

  .current {
    font-size: 11px;
    color: var(--text);
    font-weight: 500;
    white-space: nowrap;
  }

  .hint {
    font-size: 10px;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
  }

  .toggle-btn {
    background: none;
    border: 1px solid var(--border);
    color: var(--text-muted);
    padding: 2px 10px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 11px;
    white-space: nowrap;
    flex-shrink: 0;
    transition:
      color 0.15s,
      border-color 0.15s;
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
