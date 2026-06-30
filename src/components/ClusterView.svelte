<script lang="ts">
  import { currentPods, currentDeployments, currentServices, currentNamespace } from '../lib/stores/cluster'
  import type { Pod } from '../lib/engine/resources'

  function statusColor(status: string): string {
    switch (status) {
      case 'Running':
        return '#a6e3a1'
      case 'CrashLoopBackOff':
      case 'ImagePullBackOff':
      case 'OOMKilled':
      case 'Error':
      case 'Failed':
        return '#f38ba8'
      case 'Pending':
      case 'ContainerCreating':
        return '#f9e2af'
      case 'Terminating':
        return '#fab387'
      default:
        return '#cdd6f4'
    }
  }

  function statusIcon(status: string): string {
    switch (status) {
      case 'Running':
        return '●'
      case 'CrashLoopBackOff':
      case 'Error':
      case 'Failed':
        return '✗'
      case 'Pending':
      case 'ContainerCreating':
        return '◐'
      case 'Terminating':
        return '◌'
      default:
        return '○'
    }
  }
</script>

<div class="cluster-view">
  <div class="namespace-header">ns: {$currentNamespace}</div>

  {#if $currentPods.length === 0 && $currentDeployments.length === 0 && $currentServices.length === 0}
    <div class="empty">No resources in this namespace</div>
  {/if}

  {#if $currentDeployments.length > 0}
    <div class="section-label">DEPLOYMENTS</div>
    {#each $currentDeployments as deploy}
      <div class="resource">
        <span class="icon deploy-icon">◆</span>
        <span class="name">deploy/{deploy.name}</span>
        <span class="detail">{deploy.replicas} replica{deploy.replicas !== 1 ? 's' : ''}</span>
      </div>
    {/each}
  {/if}

  {#if $currentPods.length > 0}
    <div class="section-label">PODS</div>
    {#each $currentPods as pod}
      <div class="resource">
        <span class="status-icon" style="color: {statusColor(pod.status)}">{statusIcon(pod.status)}</span>
        <span class="name">{pod.name}</span>
        <span class="detail" style="color: {statusColor(pod.status)}">{pod.status}</span>
      </div>
    {/each}
  {/if}

  {#if $currentServices.length > 0}
    <div class="section-label">SERVICES</div>
    {#each $currentServices as svc}
      <div class="resource">
        <span class="icon svc-icon">⬡</span>
        <span class="name">{svc.name}</span>
        <span class="detail">:{svc.port}→:{svc.targetPort}</span>
      </div>
    {/each}
  {/if}
</div>

<style>
  .cluster-view {
    padding: 12px;
    font-family: 'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace;
    font-size: 12px;
    overflow-y: auto;
    height: 100%;
    box-sizing: border-box;
    background: #181825;
    color: #cdd6f4;
  }

  .namespace-header {
    font-weight: bold;
    margin-bottom: 12px;
    padding: 4px 8px;
    border: 1px solid #45475a;
    border-radius: 4px;
    display: inline-block;
    color: #89b4fa;
    font-size: 11px;
  }

  .section-label {
    font-size: 9px;
    letter-spacing: 0.1em;
    color: #6c7086;
    margin: 10px 0 4px;
    text-transform: uppercase;
  }

  .empty {
    color: #6c7086;
    font-style: italic;
    margin-top: 12px;
  }

  .resource {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 0;
    border-bottom: 1px solid #313244;
  }

  .resource:last-child {
    border-bottom: none;
  }

  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #cdd6f4;
  }

  .detail {
    color: #6c7086;
    font-size: 11px;
    white-space: nowrap;
  }

  .icon {
    width: 14px;
    text-align: center;
    flex-shrink: 0;
  }

  .deploy-icon {
    color: #89b4fa;
  }

  .svc-icon {
    color: '#a6e3a1';
  }

  .status-icon {
    width: 14px;
    text-align: center;
    font-weight: bold;
    flex-shrink: 0;
  }
</style>
