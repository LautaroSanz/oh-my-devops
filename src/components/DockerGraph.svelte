<script lang="ts">
  import { dockerState } from '../lib/stores/docker'
  import { gameState } from '../lib/stores/game'
  import { buildGraph, type GraphEdge, type GraphKind, type GraphNode } from '../lib/view/graph'

  const graph = $derived(buildGraph($dockerState, $gameState.currentLevel?.composeServices ?? []))

  /** Nodo bajo el puntero: sus aristas se resaltan y el resto se apaga, para
   *  poder leer "con quién habla esto" de un vistazo. */
  let hovered: string | null = $state(null)

  const GLYPH: Record<GraphKind, string> = {
    host: '⇢',
    image: '≣',
    container: '▣',
    network: '⬡',
    volume: '⛁',
  }

  const KIND_LABEL: Record<GraphKind, string> = {
    host: 'puerto del host',
    image: 'imagen',
    container: 'contenedor',
    network: 'red',
    volume: 'volumen',
  }

  /** Un contenedor apagado se dibuja gris, no rojo: no está roto, está muerto. */
  function nodeColor(n: GraphNode): string {
    if (n.broken) return 'var(--red)'
    switch (n.kind) {
      case 'host':
        return 'var(--yellow)'
      case 'image':
        return 'var(--blue)'
      case 'container':
        return n.status === 'exited'
          ? 'var(--text-muted)'
          : n.isolated
            ? 'var(--yellow)'
            : 'var(--green)'
      case 'network':
        return 'var(--purple)'
      case 'volume':
        return 'var(--orange)'
    }
  }

  /** La arista toma el color del objeto del que habla: la imagen, el host, la
   *  red o el volumen. Así el color significa lo mismo en nodo y en arista. */
  function edgeColor(e: GraphEdge): string {
    if (e.broken) return 'var(--red)'
    switch (e.relation) {
      case 'from':
        return 'var(--blue)'
      case 'publish':
        return 'var(--yellow)'
      case 'attached':
        return 'var(--purple)'
      case 'mount':
        return 'var(--orange)'
      case 'depends':
        return 'var(--green)'
    }
  }

  const MARKER: Record<GraphEdge['relation'], string> = {
    from: 'arrow-from',
    publish: 'arrow-publish',
    attached: 'arrow-attached',
    mount: 'arrow-mount',
    depends: 'arrow-depends',
  }

  function edgeMarker(e: GraphEdge): string {
    return `url(#${e.broken ? 'arrow-broken' : MARKER[e.relation]})`
  }

  /** Curva vertical entre bandas; salto por arriba cuando los dos nodos están
   *  en la misma banda (el `dependsOn` de compose, contenedor a contenedor). */
  function edgePath(e: GraphEdge): string {
    if (e.y1 === e.y2) {
      const lift = Math.min(34, Math.max(10, e.y1 - 6))
      return `M ${e.x1} ${e.y1} C ${e.x1} ${e.y1 - lift}, ${e.x2} ${e.y2 - lift}, ${e.x2} ${e.y2}`
    }
    const dy = (e.y2 - e.y1) * 0.45
    return `M ${e.x1} ${e.y1} C ${e.x1} ${e.y1 + dy}, ${e.x2} ${e.y2 - dy}, ${e.x2} ${e.y2}`
  }

  const MAX_LABEL = 19

  function short(text: string): string {
    return text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1)}…` : text
  }

  function describe(n: GraphNode): string {
    const flags = [n.broken ? 'requiere atención' : '', n.isolated ? 'sin red compartida' : '']
      .filter(Boolean)
      .join(', ')
    return `${KIND_LABEL[n.kind]} ${n.name} — ${n.detail}${flags ? ` (${flags})` : ''}`
  }

  function touches(e: GraphEdge, id: string): boolean {
    return e.from === id || e.to === id
  }

  const counts = $derived.by(() => {
    const containers = graph.nodes.filter((n) => n.kind === 'container')
    return {
      running: containers.filter((n) => n.status === 'running').length,
      exited: containers.filter((n) => n.status === 'exited').length,
      networks: graph.nodes.filter((n) => n.kind === 'network').length,
      volumes: graph.nodes.filter((n) => n.kind === 'volume').length,
      broken: graph.nodes.filter((n) => n.broken).length,
    }
  })

  const summary = $derived(
    [
      `${counts.running} corriendo`,
      counts.exited > 0 ? `${counts.exited} detenido${counts.exited === 1 ? '' : 's'}` : '',
      counts.networks > 0 ? `${counts.networks} red${counts.networks === 1 ? '' : 'es'}` : '',
      counts.volumes > 0 ? `${counts.volumes} volumen${counts.volumes === 1 ? '' : 'es'}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  )
</script>

<div class="graph">
  <div class="bar">
    <span class="bar-title">Objetos del daemon</span>
    {#if graph.nodes.length > 0}
      <span class="bar-summary">{summary}</span>
      {#if counts.broken > 0}
        <span class="bar-alert"
          >{counts.broken} referencia{counts.broken === 1 ? '' : 's'} rota{counts.broken === 1
            ? ''
            : 's'}</span
        >
      {/if}
    {/if}
  </div>

  {#if graph.nodes.length === 0}
    <p class="empty">
      El daemon no tiene nada todavía.<br />
      <span>Corré <code>docker run</code> y aparece acá.</span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={graph.viewBox}
        width={graph.width}
        height={graph.height}
        role="img"
        aria-label="Grafo de objetos de Docker: {summary}"
      >
        <defs>
          {#each [['arrow-from', 'var(--blue)'], ['arrow-publish', 'var(--yellow)'], ['arrow-attached', 'var(--purple)'], ['arrow-mount', 'var(--orange)'], ['arrow-depends', 'var(--green)'], ['arrow-broken', 'var(--red)']] as [id, color] (id)}
            <marker
              {id}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill={color} />
            </marker>
          {/each}
        </defs>

        <!-- Aristas debajo de los nodos para que no los tapen -->
        <g class="edges">
          {#each graph.edges as edge (edge.id)}
            <g
              class="edge"
              class:broken={edge.broken}
              class:dim={edge.dim}
              class:depends={edge.relation === 'depends'}
              class:faded={hovered !== null && !touches(edge, hovered)}
              class:lit={hovered !== null && touches(edge, hovered)}
            >
              <path
                d={edgePath(edge)}
                stroke={edgeColor(edge)}
                marker-end={edgeMarker(edge)}
                fill="none"
              />
              {#if edge.label}
                <text
                  class="edge-label"
                  x={(edge.x1 + edge.x2) / 2}
                  y={(edge.y1 + edge.y2) / 2 + 3}
                  fill={edgeColor(edge)}>{short(edge.label)}</text
                >
              {/if}
            </g>
          {/each}
        </g>

        <g class="nodes">
          {#each graph.nodes as node (node.id)}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <g
              class="node"
              class:broken={node.broken}
              class:isolated={node.isolated}
              class:exited={node.status === 'exited'}
              class:faded={hovered !== null && hovered !== node.id && !graph.edges.some((e) => touches(e, hovered!) && touches(e, node.id))}
              onpointerenter={() => (hovered = node.id)}
              onpointerleave={() => (hovered = null)}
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
              <text class="glyph" x={node.x + 11} y={node.y + 20} fill={nodeColor(node)}>
                {GLYPH[node.kind]}
              </text>
              <text class="name" x={node.x + 29} y={node.y + 20}>{short(node.name)}</text>
              <text class="detail" x={node.x + 11} y={node.y + 36} fill={nodeColor(node)}>
                {short(node.detail)}
              </text>
            </g>
          {/each}
        </g>
      </svg>
    </div>

    <div class="legend">
      <span><i style="background: var(--blue)"></i>sale de esta imagen</span>
      <span><i style="background: var(--yellow)"></i>puerto del host entra acá</span>
      <span><i style="background: var(--purple)"></i>está en esta red</span>
      <span><i style="background: var(--orange)"></i>monta este volumen</span>
      <span><i class="dashed-green"></i>arranca después de</span>
      <span><i class="dashed-red"></i>referencia rota o puerto ocupado</span>
      <span><i class="swatch-isolated"></i>aislado: no comparte red con nadie</span>
    </div>
  {/if}
</div>

<style>
  .graph {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--bg);
  }

  .bar {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 5px 10px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
    font-size: 11px;
    overflow: hidden;
  }

  .bar-title {
    color: var(--text);
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  .bar-summary {
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bar-alert {
    margin-left: auto;
    color: var(--red);
    white-space: nowrap;
  }

  .canvas {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 6px;
  }

  svg {
    display: block;
    font-family: ui-monospace, 'JetBrains Mono', Menlo, monospace;
  }

  .empty {
    margin: auto;
    text-align: center;
    color: var(--text-muted);
    font-size: 13px;
    line-height: 1.8;
  }

  .empty code {
    color: var(--blue);
  }

  .empty span {
    font-size: 12px;
    opacity: 0.75;
  }

  rect {
    fill: var(--bg-surface);
    stroke-width: 1.5;
    transition: filter 180ms ease-out;
  }

  .node.broken rect {
    fill: color-mix(in oklab, var(--red) 14%, var(--bg-surface));
  }

  .node.isolated rect {
    stroke-dasharray: 5 3;
  }

  .node.exited rect {
    fill: color-mix(in oklab, var(--bg) 60%, var(--bg-surface));
  }

  .node:hover rect {
    filter: brightness(1.45);
  }

  .node,
  .edge {
    transition: opacity 160ms ease-out;
  }

  .node.faded,
  .edge.faded {
    opacity: 0.22;
  }

  .edge path {
    stroke-width: 1.5;
    opacity: 0.8;
  }

  .edge.dim path {
    opacity: 0.35;
    stroke-dasharray: 1 3;
  }

  .edge.depends path {
    stroke-dasharray: 6 4;
    opacity: 0.6;
  }

  .edge.broken path {
    stroke-dasharray: 4 4;
    opacity: 1;
  }

  .edge.lit path {
    stroke-width: 2.5;
    opacity: 1;
  }

  text {
    pointer-events: none;
  }

  .glyph {
    font-size: 14px;
  }

  .name {
    font-size: 11.5px;
    fill: var(--text);
  }

  .detail {
    font-size: 10px;
    opacity: 0.9;
  }

  /* Halo del color del fondo para que la ruta de montaje se lea sobre la arista. */
  .edge-label {
    font-size: 9.5px;
    text-anchor: middle;
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 3px;
    stroke-linejoin: round;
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

  .legend i.dashed-green {
    background: repeating-linear-gradient(to right, var(--green) 0 5px, transparent 5px 8px);
  }

  .legend i.dashed-red {
    background: repeating-linear-gradient(to right, var(--red) 0 4px, transparent 4px 7px);
  }

  .legend i.swatch-isolated {
    height: 10px;
    border-radius: 2px;
    border: 1.5px dashed var(--yellow);
    background: none;
  }
</style>
