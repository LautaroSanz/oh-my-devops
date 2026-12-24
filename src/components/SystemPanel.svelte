<script lang="ts">
  import FileTreeView from './FileTreeView.svelte'
  import ProcessPanel from './ProcessPanel.svelte'
  import EnvPanel from './EnvPanel.svelte'
</script>

<div class="system-panel">
  <div class="tree">
    <FileTreeView />
  </div>
  <!-- Procesos y entorno no son parte del árbol: no cuelgan de ningún path. -->
  <div class="strip">
    <ProcessPanel />
    <div class="divider"></div>
    <EnvPanel />
  </div>
</div>

<style>
  .system-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .tree {
    flex: 1;
    min-height: 0;
  }

  .strip {
    display: grid;
    grid-template-columns: 1fr 1px 1fr;
    max-height: 40%;
    min-height: 62px;
    border-top: 1px solid var(--border);
    flex-shrink: 0;
    overflow: hidden;
  }

  .divider {
    background: var(--border);
  }

  @media (max-width: 900px) {
    .strip {
      grid-template-columns: 1fr;
      grid-template-rows: auto 1px auto;
    }
  }
</style>
