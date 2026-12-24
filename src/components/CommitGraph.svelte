<script lang="ts">
  import { gitState } from '../lib/stores/git'
  import { buildDag, REPLAY_BOW, type DagNode, type DagRef } from '../lib/view/dag'

  const dag = $derived(buildDag($gitState))

  /** Cabe algo más de 18 caracteres en el ancho de un nodo. */
  const MSG_CHARS = 18
  /** Cuánto antes del borde del padre termina la flecha, para no taparlo. */
  const ARROW_GAP = 6

  function truncate(text: string, max: number): string {
    return text.length <= max ? text : `${text.slice(0, max - 1)}…`
  }

  function nodeColor(n: DagNode): string {
    if (n.broken) return 'var(--red)'
    if (!n.reachable) return 'var(--text-muted)'
    if (n.head) return 'var(--green)'
    if (n.replayedFrom !== undefined) return 'var(--purple)'
    return 'var(--blue)'
  }

  function refColor(r: DagRef): string {
    if (r.attention) return 'var(--red)'
    switch (r.kind) {
      case 'branch':
        return r.head ? 'var(--green)' : 'var(--blue)'
      case 'tag':
        return 'var(--yellow)'
      case 'remote':
        return 'var(--purple)'
      case 'tracking':
        return 'var(--orange)'
    }
  }

  /** Curva vertical suave entre hijo y padre. */
  function parentPath(x1: number, y1: number, x2: number, y2: number): string {
    const end = y2 + ARROW_GAP
    const dy = (end - y1) * 0.45
    return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${end - dy}, ${x2} ${end}`
  }

  /** La réplica se arquea por debajo de los dos commits que ata. */
  function replayPath(x1: number, y1: number, x2: number, y2: number): string {
    return `M ${x1} ${y1} C ${x1} ${y1 + REPLAY_BOW}, ${x2} ${y2 + REPLAY_BOW}, ${x2} ${y2}`
  }

  function describeNode(n: DagNode): string {
    const parts = [`${n.id} — ${n.message}`]
    parts.push(n.parent === null ? 'raíz: no tiene padre' : `padre: ${n.parent}`)
    if (n.replayedFrom !== undefined) {
      parts.push(`réplica de ${n.replayedFrom}: mismo cambio, otro commit`)
    }
    if (n.head) parts.push('HEAD está acá')
    if (!n.reachable) parts.push('ninguna ref lo alcanza: git lo consideraría basura')
    if (n.broken) parts.push('su padre no existe (o la cadena tiene un ciclo)')
    return parts.join(' · ')
  }

  const KIND_NAME = {
    branch: 'rama',
    tag: 'tag',
    remote: 'remoto',
    tracking: 'tracking',
  } as const
</script>

<div class="graph">
  {#if dag.dangling.length > 0}
    <ul class="dangling">
      {#each dag.dangling as d (`${d.kind}/${d.name}`)}
        <li><code>{d.name}</code> → <code>{d.target}</code>: {d.reason}</li>
      {/each}
    </ul>
  {/if}

  {#if dag.nodes.length === 0}
    <p class="empty">
      Todavía no hay commits.<br />
      <span>
        HEAD apunta a <code>{dag.headBranch || 'main'}</code>, una rama que todavía no nació:
        va a existir recién cuando haya un commit al que apuntar.
      </span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={dag.viewBox}
        width={dag.width}
        height={dag.height}
        role="group"
        aria-label="Grafo de commits del repositorio"
      >
        <defs>
          <marker
            id="dag-arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path d="M 0 0 L 8 4 L 0 8 z" fill="var(--blue)" />
          </marker>
          <marker
            id="dag-arrow-dim"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path d="M 0 0 L 8 4 L 0 8 z" fill="var(--text-muted)" />
          </marker>
        </defs>

        <!-- Aristas debajo de los nodos para que no los tapen -->
        <g class="edges">
          {#each dag.edges as edge (edge.id)}
            {#if edge.relation === 'parent'}
              <path
                class="edge parent"
                class:dim={edge.dim}
                d={parentPath(edge.x1, edge.y1, edge.x2, edge.y2)}
                stroke={edge.dim ? 'var(--text-muted)' : 'var(--blue)'}
                marker-end={edge.dim ? 'url(#dag-arrow-dim)' : 'url(#dag-arrow)'}
              />
            {:else}
              <path
                class="edge replay"
                class:dim={edge.dim}
                d={replayPath(edge.x1, edge.y1, edge.x2, edge.y2)}
                stroke="var(--purple)"
              />
            {/if}
          {/each}
        </g>

        <g class="nodes">
          {#each dag.nodes as node (node.id)}
            <g
              class="node"
              class:head={node.head}
              class:broken={node.broken}
              class:orphan={!node.reachable}
            >
              <title>{describeNode(node)}</title>
              <rect
                x={node.x}
                y={node.y}
                width={node.w}
                height={node.h}
                rx="6"
                stroke={nodeColor(node)}
              />
              <text class="id" x={node.x + 10} y={node.y + 17} fill={nodeColor(node)}>
                {node.id}
              </text>
              {#if node.replayedFrom !== undefined}
                <text class="replayed" x={node.x + node.w - 10} y={node.y + 17}>↺</text>
              {/if}
              <text class="message" x={node.x + 10} y={node.y + 31}>
                {truncate(node.message, MSG_CHARS)}
              </text>
            </g>
          {/each}
        </g>

        <g class="refs">
          {#each dag.refs as ref (ref.id)}
            <g class="ref" class:head={ref.head} class:attention={ref.attention}>
              <title>{KIND_NAME[ref.kind]} {ref.name} — {ref.detail}</title>
              <rect
                x={ref.x}
                y={ref.y}
                width={ref.w}
                height={ref.h}
                rx="8"
                stroke={refColor(ref)}
                stroke-dasharray={ref.kind === 'remote' || ref.kind === 'tracking' ? '3 3' : 'none'}
              />
              <text x={ref.x + 9} y={ref.y + 12} fill={refColor(ref)}>{ref.label}</text>
            </g>
          {/each}
        </g>
      </svg>
    </div>

    <p class="legend">
      <span><i class="line"></i>apunta a su padre</span>
      <span><i class="pill branch"></i>rama</span>
      <span><i class="pill head"></i>HEAD</span>
      <span><i class="pill tag"></i>tag</span>
      <span><i class="pill remote"></i>remoto</span>
      <span><i class="line replay"></i>réplica (rebase/cherry-pick)</span>
      <span><i class="pill orphan"></i>sin refs: basura</span>
    </p>
  {/if}
</div>

<style>
  .graph {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--bg);
  }

  .canvas {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 4px;
  }

  svg {
    display: block;
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
  }

  .dangling {
    list-style: none;
    flex-shrink: 0;
    padding: 6px 10px;
    border-bottom: 1px solid var(--red);
    background: color-mix(in oklab, var(--red) 14%, var(--bg-surface));
    font-size: 10.5px;
    line-height: 1.6;
    color: var(--text);
  }

  .dangling code {
    color: var(--red);
    font-family: ui-monospace, monospace;
  }

  .empty {
    margin: auto;
    max-width: 34ch;
    text-align: center;
    color: var(--text-muted);
    font-size: 13px;
    line-height: 1.7;
    padding: 16px;
  }

  .empty code {
    color: var(--blue);
    font-family: ui-monospace, monospace;
  }

  .empty span {
    font-size: 11.5px;
    opacity: 0.75;
  }

  .nodes rect {
    fill: var(--bg-surface);
    stroke-width: 1.5;
    transition: fill 180ms ease-out;
  }

  .node:hover rect {
    fill: var(--bg-overlay);
  }

  .node.head rect {
    stroke-width: 2.5;
  }

  .node.broken rect {
    fill: color-mix(in oklab, var(--red) 12%, var(--bg-surface));
  }

  .node.orphan {
    opacity: 0.5;
  }

  .node.orphan rect {
    stroke-dasharray: 4 3;
  }

  .refs rect {
    fill: var(--bg-surface);
    stroke-width: 1.2;
    transition: fill 180ms ease-out;
  }

  .ref:hover rect {
    fill: var(--bg-overlay);
  }

  .ref.head rect {
    fill: color-mix(in oklab, var(--green) 16%, var(--bg-surface));
    stroke-width: 2;
  }

  .ref.attention rect {
    fill: color-mix(in oklab, var(--red) 14%, var(--bg-surface));
  }

  .refs text {
    font-size: 10px;
    font-weight: 500;
  }

  .edge {
    fill: none;
    stroke-width: 1.5;
  }

  .edge.dim {
    opacity: 0.4;
  }

  .edge.replay {
    stroke-dasharray: 3 4;
    opacity: 0.6;
  }

  text {
    pointer-events: none;
  }

  .id {
    font-size: 12px;
    font-weight: 600;
  }

  .message {
    font-size: 9.5px;
    fill: var(--text-muted);
  }

  .replayed {
    font-size: 11px;
    fill: var(--purple);
    text-anchor: end;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding: 6px 10px;
    border-top: 1px solid var(--border);
    background: var(--bg-surface);
    font-size: 10px;
    color: var(--text-muted);
    flex-shrink: 0;
  }

  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .legend i {
    flex-shrink: 0;
  }

  .legend i.line {
    width: 14px;
    height: 2px;
    border-radius: 1px;
    background: var(--blue);
  }

  .legend i.line.replay {
    background: repeating-linear-gradient(to right, var(--purple) 0 3px, transparent 3px 7px);
  }

  .legend i.pill {
    width: 14px;
    height: 9px;
    border-radius: 5px;
    border: 1.2px solid var(--blue);
  }

  .legend i.pill.head {
    border-color: var(--green);
    background: color-mix(in oklab, var(--green) 30%, transparent);
  }

  .legend i.pill.tag {
    border-color: var(--yellow);
  }

  .legend i.pill.remote {
    border-color: var(--purple);
    border-style: dashed;
  }

  .legend i.pill.orphan {
    border-color: var(--text-muted);
    border-style: dashed;
    border-radius: 2px;
    opacity: 0.6;
  }
</style>
