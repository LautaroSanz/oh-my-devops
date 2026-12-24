<script lang="ts">
  import { buildDependencyGraph, type GraphNode, type GraphNodeKind } from '../lib/view/dependencies'
  import { monitoringState } from '../lib/stores/monitoring'

  const graph = $derived(buildDependencyGraph($monitoringState))

  /** Nodo bajo el mouse o con el foco. Resalta sus dependencias y apaga el resto. */
  let focused: string | null = $state(null)

  const related = $derived.by(() => {
    if (focused === null) return null
    const nodes = new Set<string>([focused])
    const edges = new Set<string>()
    for (const edge of graph.edges) {
      if (edge.from !== focused && edge.to !== focused) continue
      edges.add(edge.id)
      nodes.add(edge.from)
      nodes.add(edge.to)
    }
    return { nodes, edges }
  })

  const GLYPH: Record<GraphNodeKind, string> = {
    metric: '∿',
    series: '≋',
    alert: '▲',
    slo: '◎',
  }

  /**
   * El `status` de la alerta manda el color, porque los seis estados significan
   * cosas muy distintas. `broken` gana igual: una alerta muerta o un silencio
   * vencido son rojos sin importar qué diga el status.
   */
  function nodeColor(node: GraphNode): string {
    if (node.broken) return 'var(--red)'
    if (node.kind === 'alert') {
      switch (node.status) {
        case 'pending':
          return 'var(--yellow)'
        case 'acked':
          return 'var(--orange)'
        case 'resolved':
          return 'var(--green)'
        case 'silenced':
          return 'var(--text-muted)'
        default:
          return 'var(--blue)'
      }
    }
    if (node.kind === 'slo') return 'var(--green)'
    if (node.kind === 'series') return 'var(--purple)'
    return 'var(--blue)'
  }

  const RELATION_COLOR = {
    watches: 'var(--blue)',
    gates: 'var(--orange)',
    targets: 'var(--purple)',
  } as const

  /** Curva horizontal suave: el grafo fluye de la fuente hacia la regla. */
  function edgePath(x1: number, y1: number, x2: number, y2: number): string {
    const dx = (x2 - x1) * 0.55
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
  }

  const MAX_LABEL = 30
  const MAX_DETAIL = 36

  function short(text: string, max: number): string {
    return text.length <= max ? text : `${text.slice(0, max - 1)}…`
  }

  const KIND_WORD: Record<GraphNodeKind, string> = {
    metric: 'métrica',
    series: 'serie',
    alert: 'alerta',
    slo: 'SLO',
  }

  function describe(node: GraphNode): string {
    return `${KIND_WORD[node.kind]} ${node.label} — ${node.detail} — ${node.note}`
  }
</script>

<div class="graph">
  {#if graph.nodes.length === 0}
    <p class="empty">
      Todavía no hay nada que observar.<br />
      <span>
        Las métricas del nivel y las reglas que crees con <code>mon alert create</code>
        aparecen acá.
      </span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={graph.viewBox}
        width={graph.width}
        height={graph.height}
        role="group"
        aria-label="Grafo de dependencias: qué métrica alimenta a qué regla"
      >
        <defs>
          {#each ['watches', 'gates', 'targets'] as const as relation}
            <marker
              id="arrow-{relation}"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 8 4 L 0 7 z" fill={RELATION_COLOR[relation]} />
            </marker>
          {/each}
        </defs>

        <!-- Aristas debajo de los nodos para que no los tapen -->
        <g class="edges">
          {#each graph.edges as edge (edge.id)}
            <path
              d={edgePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              stroke={RELATION_COLOR[edge.relation]}
              stroke-dasharray={edge.holds ? 'none' : '4 4'}
              marker-end="url(#arrow-{edge.relation})"
              class="edge"
              class:holds={edge.holds}
              class:dim={related !== null && !related.edges.has(edge.id)}
            />
          {/each}
        </g>

        <g class="nodes">
          {#each graph.nodes as node (node.id)}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <g
              class="node"
              class:broken={node.broken}
              class:dim={related !== null && !related.nodes.has(node.id)}
              tabindex="0"
              role="group"
              aria-label={describe(node)}
              onmouseenter={() => (focused = node.id)}
              onmouseleave={() => (focused = null)}
              onfocus={() => (focused = node.id)}
              onblur={() => (focused = null)}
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
              <text class="glyph" x={node.x + 12} y={node.y + 19} fill={nodeColor(node)}>
                {GLYPH[node.kind]}
              </text>
              <text class="label" x={node.x + 30} y={node.y + 19}>
                {short(node.label, MAX_LABEL)}
              </text>
              <text class="detail" x={node.x + 12} y={node.y + 34} fill={nodeColor(node)}>
                {short(node.detail, MAX_DETAIL)}
              </text>
              <text class="note" x={node.x + 12} y={node.y + 48}>
                {short(node.note, MAX_DETAIL)}
              </text>
            </g>
          {/each}
        </g>
      </svg>
    </div>

    <div class="legend">
      <p class="swatches">
        <span><i style="background: var(--blue)"></i>condición principal</span>
        <span><i style="background: var(--orange)"></i>condición extra (AND)</span>
        <span><i style="background: var(--purple)"></i>SLO</span>
        <span><i class="dashed"></i>no se cumple ahora</span>
      </p>
      <p class="rule">
        Una regla <strong>sin flecha</strong> apunta a una métrica que el motor no ve:
        nunca va a disparar.
      </p>
    </div>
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
    font-size: 12px;
  }

  .empty span {
    font-size: 12px;
    opacity: 0.7;
  }

  rect {
    fill: var(--bg-surface);
    stroke-width: 1.5;
  }

  .node.broken rect {
    fill: color-mix(in oklab, var(--red) 12%, var(--bg-surface));
  }

  .node {
    /* Sólo opacity: nada que fuerce layout ni repintado del árbol. */
    opacity: 1;
    transition: opacity 160ms ease-out;
  }

  .node.dim {
    opacity: 0.28;
  }

  .node:hover rect,
  .node:focus-visible rect {
    fill: var(--bg-overlay);
    stroke-width: 2.5;
  }

  .node:focus-visible {
    outline: none;
  }

  text {
    pointer-events: none;
  }

  .glyph {
    font-size: 13px;
  }

  .label {
    font-size: 11.5px;
    fill: var(--text);
  }

  .detail {
    font-size: 10px;
    opacity: 0.9;
  }

  .note {
    font-size: 9.5px;
    fill: var(--text-muted);
  }

  .edge {
    fill: none;
    stroke-width: 1.5;
    opacity: 0.4;
    transition: opacity 160ms ease-out;
  }

  .edge.holds {
    stroke-width: 2;
    opacity: 0.9;
  }

  .edge.dim {
    opacity: 0.1;
  }

  .legend {
    border-top: 1px solid var(--border);
    background: var(--bg-surface);
    padding: 6px 10px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 14px;
    font-size: 10px;
    color: var(--text-muted);
  }

  .swatches span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .swatches i {
    width: 14px;
    height: 2px;
    border-radius: 1px;
  }

  .swatches i.dashed {
    background: repeating-linear-gradient(
      to right,
      var(--text-muted) 0 4px,
      transparent 4px 7px
    );
  }

  .rule {
    font-size: 10px;
    color: var(--text-muted);
  }

  .rule strong {
    color: var(--red);
    font-weight: 600;
  }
</style>
