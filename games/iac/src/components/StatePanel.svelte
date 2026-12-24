<script lang="ts">
  import StateGraph from './StateGraph.svelte'
  import { iacState } from '../lib/stores/iac'
  import { buildDependencyGraph } from '../lib/view/dag'

  const graph = $derived(buildDependencyGraph($iacState))
  const others = $derived(graph.workspaces.filter((w) => !w.current))
</script>

<div class="panel">
  <div class="strip">
    <span class="ws" title="Workspace activo: su estado está aislado del resto">
      <i class="marker"></i>{graph.workspace}
    </span>

    {#each others as ws (ws.name)}
      <span class="ws other" title="Estado aislado, no se ve desde el workspace activo">
        {ws.name}
        <em>{ws.resourceCount}</em>
        {#if ws.lockedBy}<b class="mini-lock">🔒</b>{/if}
      </span>
    {/each}

    <span class="spacer"></span>

    {#if graph.lockedBy}
      <span class="lock" title="Con el estado bloqueado, apply / destroy / import fallan">
        🔒 bloqueado por {graph.lockedBy}
      </span>
    {/if}
    {#if graph.hasCycle}
      <span class="alarm" title="Un ciclo de dependencias hace fallar a Terraform de verdad">
        ⚠ ciclo de dependencias
      </span>
    {/if}
  </div>

  <div class="graph-slot">
    <StateGraph {graph} />
  </div>

  {#if graph.variables.length > 0}
    <div class="vars">
      <h3>variables</h3>
      <ul>
        {#each graph.variables as v (v.name)}
          <li class:invalid={!v.valid}>
            <code class="name">var.{v.name}</code>
            <code class="value">{v.value === '' ? '(vacía)' : v.value}</code>
            {#if v.allowedValues}
              <span class="allowed">
                {#each v.allowedValues as allowed (allowed)}
                  <em class:active={allowed === v.value}>{allowed}</em>
                {/each}
              </span>
            {/if}
            {#if !v.valid}
              <span class="flag">fuera de allowedValues</span>
            {:else if v.usedBy.length > 0}
              <span class="used">→ {v.usedBy.join(', ')}</span>
            {/if}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .strip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 8px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
    font-size: 11px;
    overflow-x: auto;
  }

  .spacer {
    flex: 1;
  }

  .ws {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--blue);
    color: var(--text);
    white-space: nowrap;
    font-family: ui-monospace, monospace;
  }

  .ws .marker {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--blue);
  }

  .ws.other {
    border-color: var(--border);
    color: var(--text-muted);
    opacity: 0.75;
  }

  .ws.other em {
    font-style: normal;
    opacity: 0.6;
  }

  .mini-lock {
    font-size: 9px;
  }

  .lock,
  .alarm {
    padding: 2px 8px;
    border-radius: 4px;
    white-space: nowrap;
    font-weight: 500;
  }

  .lock {
    color: var(--orange);
    background: color-mix(in oklab, var(--orange) 14%, transparent);
  }

  .alarm {
    color: var(--yellow);
    background: color-mix(in oklab, var(--yellow) 14%, transparent);
  }

  .graph-slot {
    flex: 1;
    min-height: 0;
  }

  .vars {
    flex-shrink: 0;
    max-height: 34%;
    overflow-y: auto;
    border-top: 1px solid var(--border);
    background: var(--bg-surface);
    padding: 6px 10px 8px;
  }

  .vars h3 {
    font-size: 9.5px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text-muted);
    font-weight: 600;
    margin-bottom: 5px;
  }

  .vars ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .vars li {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: 11px;
  }

  .vars code {
    font-family: ui-monospace, monospace;
  }

  .vars .name {
    color: var(--purple);
  }

  .vars .value {
    color: var(--text);
    background: var(--bg-overlay);
    padding: 0 5px;
    border-radius: 3px;
  }

  .vars li.invalid .value {
    color: var(--red);
  }

  .allowed {
    display: inline-flex;
    gap: 3px;
  }

  .allowed em {
    font-style: normal;
    font-size: 9.5px;
    padding: 1px 5px;
    border-radius: 3px;
    border: 1px solid var(--border);
    color: var(--text-muted);
    opacity: 0.65;
  }

  .allowed em.active {
    border-color: var(--green);
    color: var(--green);
    opacity: 1;
  }

  .flag {
    font-size: 9.5px;
    color: var(--red);
  }

  .used {
    font-size: 9.5px;
    color: var(--text-muted);
    opacity: 0.75;
    font-family: ui-monospace, monospace;
  }
</style>
