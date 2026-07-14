<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import ClusterPanel from '../components/ClusterPanel.svelte'
  import ResizeHandle from '../components/ResizeHandle.svelte'
  import { setScreen } from '../lib/stores/game'
  import { clusterState, resetCluster } from '../lib/stores/cluster'

  const resourceCount = $derived(
    Object.values($clusterState.namespaces).reduce((sum, ns) => {
      return (
        sum +
        Object.keys(ns.pods).length +
        Object.keys(ns.deployments).length +
        Object.keys(ns.services).length +
        Object.keys(ns.configmaps).length +
        Object.keys(ns.secrets).length
      )
    }, 0),
  )

  const namespaceCount = $derived(Object.keys($clusterState.namespaces).length)

  let terminalHeight = $state(250)
  const MIN_TERMINAL = 100
  const MAX_TERMINAL_RATIO = 0.7

  function onTerminalResize(delta: number) {
    const maxH = window.innerHeight * MAX_TERMINAL_RATIO
    terminalHeight = Math.max(MIN_TERMINAL, Math.min(maxH, terminalHeight + delta))
  }
</script>

<div class="sandbox-layout">
  <header>
    <button class="back" onclick={() => setScreen('menu')}>← Back</button>
    <span class="title">Sandbox</span>
    <span class="stats">{resourceCount} resources | {namespaceCount} namespaces</span>
    <button class="reset" onclick={() => resetCluster()}>Reset Cluster</button>
  </header>

  <div class="main-area">
    <div class="panel">
      <ClusterPanel />
    </div>
    <div class="panel info">
      <h3>Free Mode</h3>
      <p>Experiment freely — no objectives, no scoring.</p>
      <p>Try creating deployments, scaling them, exposing services, and managing namespaces.</p>
      <h4>Quick Reference</h4>
      <ul>
        <li><code>kubectl run &lt;name&gt; --image=&lt;img&gt;</code></li>
        <li><code>kubectl create deployment &lt;name&gt; --image=&lt;img&gt;</code></li>
        <li><code>kubectl scale deployment &lt;name&gt; --replicas=N</code></li>
        <li><code>kubectl expose deployment &lt;name&gt; --port=N</code></li>
        <li><code>kubectl get pods|deployments|services</code></li>
        <li><code>kubectl delete pod|deployment &lt;name&gt;</code></li>
      </ul>
    </div>
  </div>

  <ResizeHandle onResize={onTerminalResize} />
  <div class="terminal-area" style="height: {terminalHeight}px">
    <Terminal />
  </div>
</div>

<style>
  .sandbox-layout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
  }

  .back {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 14px;
  }

  .back:hover {
    color: var(--text);
  }

  .title {
    font-weight: bold;
    font-size: 16px;
  }

  .stats {
    margin-left: auto;
    color: var(--text-muted);
    font-size: 13px;
    font-family: monospace;
  }

  .reset {
    background: none;
    border: 1px solid var(--border);
    color: var(--text-muted);
    cursor: pointer;
    font-size: 12px;
    padding: 2px 8px;
    border-radius: 4px;
  }

  .reset:hover {
    border-color: var(--red);
    color: var(--red);
  }

  header {
    flex-shrink: 0;
  }

  .main-area {
    display: grid;
    grid-template-columns: 1fr 1fr;
    overflow: hidden;
    flex: 1;
    min-height: 0;
  }

  .panel {
    border: 1px solid var(--border);
    overflow-y: auto;
  }

  .info {
    padding: 16px;
    font-size: 14px;
  }

  .info h3 {
    margin-bottom: 8px;
  }

  .info h4 {
    margin-top: 16px;
    margin-bottom: 4px;
    color: var(--text-muted);
  }

  .info p {
    color: var(--text-muted);
    margin-bottom: 8px;
  }

  .info ul {
    list-style: none;
    padding: 0;
  }

  .info li {
    padding: 2px 0;
  }

  .info code {
    background: var(--bg-overlay);
    padding: 2px 6px;
    border-radius: 3px;
    font-size: 12px;
    font-family: monospace;
  }

  .terminal-area {
    flex-shrink: 0;
  }
</style>
