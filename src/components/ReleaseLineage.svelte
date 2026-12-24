<script lang="ts">
  import { helmState } from '../lib/stores/helm'
  import { buildLineage, type LineageKind, type LineageNode } from '../lib/view/lineage'

  const lineage = $derived(buildLineage($helmState))

  const GLYPH: Record<LineageKind, string> = {
    repo: '☁',
    chart: '▣',
    dangling: '⊘',
    release: '●',
  }

  /** Prefijo corto para que el nodo se lea igual que la salida de la terminal. */
  const PREFIX: Record<LineageKind, string> = {
    repo: 'repo/',
    chart: 'chart/',
    dangling: '',
    release: '',
  }

  function nodeColor(node: LineageNode): string {
    if (node.broken) return 'var(--red)'
    if (node.retired) return 'var(--orange)'
    switch (node.kind) {
      case 'repo':
        return 'var(--purple)'
      case 'chart':
        return 'var(--blue)'
      default:
        return 'var(--green)'
    }
  }

  function relationColor(relation: string, broken: boolean): string {
    if (broken) return 'var(--red)'
    return relation === 'publishes'
      ? 'var(--purple)'
      : relation === 'requires'
        ? 'var(--yellow)'
        : 'var(--green)'
  }

  /** Curva vertical suave: repo → chart → release. */
  function edgePath(x1: number, y1: number, x2: number, y2: number): string {
    if (y1 === y2) {
      // Dependencia entre charts: arco por encima de la fila, para no cruzar los nodos.
      const lift = 26
      const mx = (x1 + x2) / 2
      return `M ${x1} ${y1} C ${mx} ${y1 - lift}, ${mx} ${y2 - lift}, ${x2} ${y2}`
    }
    const dy = (y2 - y1) * 0.45
    return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`
  }

  function describe(node: LineageNode): string {
    const suffix = node.broken
      ? ' (requiere atención)'
      : node.retired
        ? ' (desinstalado — el historial queda)'
        : ''
    const ns = node.kind === 'release' && node.namespace ? ` [ns ${node.namespace}]` : ''
    return `${PREFIX[node.kind]}${node.name}${ns} — ${node.detail}${suffix}`
  }
</script>

<div class="lineage">
  {#if lineage.nodes.length === 0}
    <p class="empty">
      Todavía no hay ni charts ni releases.<br />
      <span>Instalá algo y aparece la cadena: repositorio → chart → release.</span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={lineage.viewBox}
        width={lineage.width}
        height={lineage.height}
        role="group"
        aria-label="Procedencia de los releases: repositorio, chart y release"
      >
        <!-- Cajas de namespace primero: son fondo, no contenido -->
        <g class="groups">
          {#each lineage.groups as group (group.namespace)}
            <rect
              class="group"
              x={group.x}
              y={group.y}
              width={group.w}
              height={group.h}
              rx="8"
            />
            <text class="group-label" x={group.x + 10} y={group.y + 13}>
              ns/{group.namespace}
            </text>
          {/each}
        </g>

        <!-- Aristas debajo de los nodos para que no los tapen -->
        <g class="edges">
          {#each lineage.edges as edge (edge.id)}
            <path
              d={edgePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              stroke={relationColor(edge.relation, edge.broken)}
              stroke-dasharray={edge.relation === 'requires' ? '3 4' : 'none'}
              class="edge"
              class:broken={edge.broken}
            />
          {/each}
        </g>

        <g class="nodes">
          {#each lineage.nodes as node (node.id)}
            <g class="node" class:broken={node.broken} class:retired={node.retired}>
              <title>{describe(node)}</title>
              <rect
                x={node.x}
                y={node.y}
                width={node.w}
                height={node.h}
                rx="6"
                stroke={nodeColor(node)}
                stroke-dasharray={node.retired ? '5 3' : 'none'}
              />
              <text class="glyph" x={node.x + 11} y={node.y + 20} fill={nodeColor(node)}>
                {GLYPH[node.kind]}
              </text>
              <text class="name" x={node.x + 28} y={node.y + 20}>
                {PREFIX[node.kind]}{node.name}
              </text>
              <text class="detail" x={node.x + 11} y={node.y + 37} fill={nodeColor(node)}>
                {node.detail}
              </text>
            </g>
          {/each}
        </g>
      </svg>
    </div>

    <p class="legend">
      <span><i style="background: var(--purple)"></i>el repo publica el chart</span>
      <span><i class="requires"></i>el chart depende de otro chart</span>
      <span><i style="background: var(--green)"></i>la revisión activa usa ese chart</span>
      <span><i class="dashed"></i>referencia que el motor no resuelve</span>
      <span><i class="retired"></i>uninstalled</span>
    </p>
  {/if}
</div>

<style>
  .lineage {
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

  .empty {
    margin: auto;
    text-align: center;
    color: var(--text-muted);
    font-size: 13px;
    line-height: 1.7;
    padding: 0 16px;
  }

  .empty span {
    font-size: 12px;
    opacity: 0.7;
  }

  .nodes rect {
    fill: var(--bg-surface);
    stroke-width: 1.5;
    transition: fill 180ms ease-out;
  }

  .node:hover rect {
    fill: var(--bg-overlay);
  }

  .node.broken rect {
    fill: color-mix(in oklab, var(--red) 12%, var(--bg-surface));
  }

  .node.retired rect {
    fill: color-mix(in oklab, var(--orange) 8%, var(--bg-surface));
  }

  rect.group {
    fill: color-mix(in oklab, var(--blue) 6%, transparent);
    stroke: var(--border);
    stroke-width: 1;
    stroke-dasharray: 4 4;
  }

  .group-label {
    font-size: 10px;
    fill: var(--text-muted);
    letter-spacing: 0.4px;
  }

  .edge {
    fill: none;
    stroke-width: 1.5;
    opacity: 0.75;
  }

  .edge.broken {
    opacity: 1;
    stroke-dasharray: 4 4;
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

  .detail {
    font-size: 9.5px;
    opacity: 0.85;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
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

  .legend i.requires {
    background: repeating-linear-gradient(to right, var(--yellow) 0 3px, transparent 3px 7px);
  }

  .legend i.dashed {
    background: repeating-linear-gradient(to right, var(--red) 0 4px, transparent 4px 7px);
  }

  .legend i.retired {
    height: 8px;
    border: 1px dashed var(--orange);
    background: none;
    border-radius: 2px;
  }
</style>
