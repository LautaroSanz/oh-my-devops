<script lang="ts">
  import { pipelineState } from '../lib/stores/pipeline'
  import type { StageStatus } from '../lib/engine/resources'

  function statusColor(status: StageStatus): string {
    switch (status) {
      case 'success': return 'var(--green)'
      case 'failed': return 'var(--red)'
      case 'waiting-approval': return 'var(--yellow)'
      case 'running': return 'var(--blue)'
      case 'cancelled': return 'var(--text-muted)'
      default: return 'var(--text-muted)'
    }
  }

  function statusIcon(status: StageStatus): string {
    switch (status) {
      case 'success': return '✓'
      case 'failed': return '✗'
      case 'waiting-approval': return '⏸'
      case 'running': return '◐'
      case 'cancelled': return '⊘'
      default: return '○'
    }
  }
</script>

<div class="stage-panel">
  {#each $pipelineState.stages as stage (stage.name)}
    <div class="stage" style="border-color: {statusColor(stage.status)}">
      <span class="icon" style="color: {statusColor(stage.status)}">{statusIcon(stage.status)}</span>
      <span class="name">{stage.name}</span>
      <span class="status" style="color: {statusColor(stage.status)}">{stage.status}</span>
    </div>
  {/each}
</div>

<style>
  .stage-panel {
    display: flex;
    gap: 12px;
    padding: 16px;
    flex-wrap: wrap;
  }

  .stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 12px 16px;
    border: 2px solid var(--border);
    border-radius: 8px;
    background: var(--bg-surface);
    min-width: 100px;
  }

  .icon {
    font-size: 20px;
  }

  .name {
    font-weight: bold;
  }

  .status {
    font-size: 12px;
  }
</style>
