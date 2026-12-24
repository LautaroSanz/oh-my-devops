<script lang="ts">
  import {
    formatDriftLine,
    MAX_DRIFT_LINES,
    type DependencyGraph,
    type GraphEdge,
    type GraphNode,
  } from '../lib/view/dag'

  interface Props {
    graph: DependencyGraph
  }

  let { graph }: Props = $props()

  let hovered: string | null = $state(null)

  const GLYPH: Record<string, string> = {
    instance: '▣',
    network: '⬡',
    database: '⛁',
    storage: '▤',
  }

  /** El color sale del `status`, que es la diferencia entre lo real y lo deseado.
   *  Un error estructural (dependencia inexistente, ciclo) lo pisa: con el grafo
   *  roto no hay apply posible, así que es lo primero que hay que mirar. */
  function nodeColor(n: GraphNode): string {
    if (n.broken) return 'var(--yellow)'
    switch (n.status) {
      case 'applied':
        return 'var(--green)'
      case 'drifted':
        return 'var(--red)'
      case 'unmanaged':
        return 'var(--purple)'
      default:
        return 'var(--blue)'
    }
  }

  function edgeColor(e: GraphEdge): string {
    return e.state === 'cycle'
      ? 'var(--yellow)'
      : e.state === 'blocking'
        ? 'var(--purple)'
        : 'var(--blue)'
  }

  function edgeDash(e: GraphEdge): string {
    return e.state === 'ok' ? 'none' : '5 4'
  }

  /** Curva vertical suave. El rulo de una auto-dependencia sale para el costado
   *  porque los dos extremos están en el mismo nodo. */
  function edgePath(e: GraphEdge): string {
    if (e.selfLoop) {
      return `M ${e.x1} ${e.y1} C ${e.x1 + 34} ${e.y1}, ${e.x2 + 34} ${e.y2}, ${e.x2} ${e.y2}`
    }
    const dy = (e.y2 - e.y1) * 0.45
    return `M ${e.x1} ${e.y1} C ${e.x1} ${e.y1 + dy}, ${e.x2} ${e.y2 - dy}, ${e.x2} ${e.y2}`
  }

  const STATUS_LABEL: Record<string, string> = {
    planned: 'declarado, todavía no existe',
    applied: 'existe y coincide con lo declarado',
    drifted: 'existe pero cambió por fuera de la IaC',
    unmanaged: 'existe en la realidad, no en el estado',
  }

  function describe(n: GraphNode): string {
    const lines = [`${n.id} — ${STATUS_LABEL[n.status] ?? n.status}`]
    if (n.missingDeps.length > 0) {
      lines.push(`dependsOn inexistente: ${n.missingDeps.join(', ')}`)
    }
    if (n.inCycle) lines.push('participa de un ciclo de dependencias')
    if (n.blockedBy.length > 0) {
      lines.push(`el apply se bloquea hasta importar: ${n.blockedBy.join(', ')}`)
    }
    for (const d of n.drift) {
      lines.push(`${d.key}: real "${d.real}" vs declarado "${d.desired}"`)
    }
    lines.push(`turno de apply: ${n.depth + 1}`)
    return lines.join('\n')
  }

  /** Un nodo y sus vecinos directos quedan encendidos al pasar el mouse. */
  const focused = $derived.by(() => {
    if (hovered === null) return null
    const near = new Set([hovered])
    for (const e of graph.edges) {
      if (e.dependent === hovered) near.add(e.dependency)
      if (e.dependency === hovered) near.add(e.dependent)
    }
    return near
  })

  function driftLines(n: GraphNode): string[] {
    const shown = n.drift.slice(0, MAX_DRIFT_LINES).map(formatDriftLine)
    const rest = n.drift.length - shown.length
    return rest > 0 ? [...shown, `+${rest} más`] : shown
  }
</script>

<div class="graph">
  {#if graph.nodes.length === 0}
    <p class="empty">
      El estado del workspace <code>{graph.workspace}</code> no tiene recursos.
      <span>
        {#if graph.workspaces.length > 1}
          Cada workspace guarda su estado aparte — probá
          <code>iac workspace list</code>.
        {:else}
          Declarás recursos y aparecen acá, ordenados por sus dependencias.
        {/if}
      </span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={graph.viewBox}
        width={graph.width}
        height={graph.height}
        role="group"
        aria-label="Grafo de dependencias del workspace {graph.workspace}"
      >
        <defs>
          {#each ['ok', 'blocking', 'cycle'] as state}
            <marker
              id="arrow-{state}"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path
                d="M 0 0 L 8 4 L 0 8 z"
                fill={state === 'cycle'
                  ? 'var(--yellow)'
                  : state === 'blocking'
                    ? 'var(--purple)'
                    : 'var(--blue)'}
              />
            </marker>
          {/each}
        </defs>

        <!-- Contenedores de módulo: detrás de todo, son el agrupamiento -->
        <g class="modules">
          {#each graph.modules as box (box.module)}
            <g class="module">
              <rect x={box.x} y={box.y} width={box.w} height={box.h} rx="8" />
              <text class="module-label" x={box.x + 10} y={box.y + 13}>
                module.{box.module}
                <tspan class="module-count">· {box.count}</tspan>
              </text>
            </g>
          {/each}
        </g>

        <!-- Aristas debajo de los nodos para que no los tapen -->
        <g class="edges">
          {#each graph.edges as edge (edge.id)}
            <path
              d={edgePath(edge)}
              stroke={edgeColor(edge)}
              stroke-dasharray={edgeDash(edge)}
              marker-end="url(#arrow-{edge.state})"
              class="edge"
              class:dim={focused !== null &&
                !(focused.has(edge.dependent) && focused.has(edge.dependency))}
              class:strong={edge.state !== 'ok'}
            />
          {/each}
        </g>

        <g class="nodes">
          {#each graph.nodes as node (node.id)}
            <g
              class="node"
              class:broken={node.broken}
              class:dim={focused !== null && !focused.has(node.id)}
              role="presentation"
              onmouseenter={() => (hovered = node.id)}
              onmouseleave={() => (hovered = null)}
            >
              <title>{describe(node)}</title>
              <rect
                x={node.x}
                y={node.y}
                width={node.w}
                height={node.h}
                rx="6"
                stroke={nodeColor(node)}
              />
              <!-- Franja de estado: el color se lee incluso con el nodo atenuado -->
              <rect
                class="accent"
                x={node.x}
                y={node.y}
                width="3"
                height={node.h}
                fill={nodeColor(node)}
              />
              <text class="glyph" x={node.x + 12} y={node.y + 18} fill={nodeColor(node)}>
                {GLYPH[node.type] ?? '◆'}
              </text>
              <text class="name" x={node.x + 28} y={node.y + 18}>{node.id}</text>
              {#if graph.maxDepth > 0}
                <text class="order" x={node.x + node.w - 8} y={node.y + 18}>
                  {node.depth + 1}º
                </text>
              {/if}
              <text class="detail" x={node.x + 12} y={node.y + 32} fill={nodeColor(node)}>
                {node.detail}
              </text>
              {#each driftLines(node) as line, i}
                <text class="drift" x={node.x + 12} y={node.y + 44 + i * 12}>{line}</text>
              {/each}
            </g>
          {/each}
        </g>
      </svg>
    </div>

    <p class="legend">
      <span><i class="arrow"></i>depende de → se aplica después</span>
      <span><i class="blocking"></i>dependencia sin gestionar: bloquea el apply</span>
      {#if graph.hasCycle}
        <span><i class="cycle"></i>ciclo: Terraform falla acá</span>
      {/if}
      <span><i class="dot" style="background: var(--blue)"></i>planned</span>
      <span><i class="dot" style="background: var(--green)"></i>applied</span>
      <span><i class="dot" style="background: var(--red)"></i>drifted</span>
      <span><i class="dot" style="background: var(--purple)"></i>unmanaged</span>
      <span><i class="dot" style="background: var(--yellow)"></i>config rota</span>
    </p>
  {/if}
</div>

<style>
  .graph {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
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

  .empty {
    margin: auto;
    text-align: center;
    color: var(--text-muted);
    font-size: 13px;
    line-height: 1.7;
    padding: 16px;
  }

  .empty code {
    color: var(--blue);
  }

  .empty span {
    display: block;
    font-size: 12px;
    opacity: 0.7;
  }

  .module rect {
    fill: color-mix(in oklab, var(--blue) 5%, var(--bg-surface));
    stroke: var(--border);
    stroke-width: 1;
    stroke-dasharray: 3 4;
  }

  .module-label {
    font-size: 10px;
    fill: var(--text-muted);
    letter-spacing: 0.04em;
  }

  .module-count {
    opacity: 0.6;
  }

  .node rect {
    fill: var(--bg-surface);
    stroke-width: 1.5;
    transition:
      opacity 160ms ease-out,
      filter 160ms ease-out;
  }

  .node rect.accent {
    stroke: none;
  }

  .node:hover rect {
    fill: var(--bg-overlay);
  }

  .node.broken rect {
    fill: color-mix(in oklab, var(--yellow) 10%, var(--bg-surface));
  }

  .node,
  .edge {
    transition: opacity 160ms ease-out;
  }

  .node.dim,
  .edge.dim {
    opacity: 0.22;
  }

  .edge {
    fill: none;
    stroke-width: 1.5;
    opacity: 0.7;
  }

  .edge.strong {
    opacity: 1;
  }

  text {
    pointer-events: none;
  }

  .glyph {
    font-size: 13px;
  }

  .name {
    font-size: 11.5px;
    fill: var(--text);
  }

  .order {
    font-size: 9.5px;
    fill: var(--text-muted);
    text-anchor: end;
  }

  .detail {
    font-size: 10px;
    opacity: 0.9;
  }

  .drift {
    font-size: 9.5px;
    fill: var(--text-muted);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 12px;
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
    width: 14px;
    height: 2px;
    border-radius: 1px;
    flex-shrink: 0;
  }

  .legend i.dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .legend i.arrow {
    background: var(--blue);
  }

  .legend i.blocking {
    background: repeating-linear-gradient(to right, var(--purple) 0 5px, transparent 5px 9px);
  }

  .legend i.cycle {
    background: repeating-linear-gradient(to right, var(--yellow) 0 5px, transparent 5px 9px);
  }
</style>
