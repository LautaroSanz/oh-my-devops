<script lang="ts">
  import { pipelineState } from '../lib/stores/pipeline'
  import { buildPipelineDag, type DagEdge, type DagNode } from '../lib/view/dag'
  import type { StageStatus } from '../lib/engine/resources'

  const dag = $derived(buildPipelineDag($pipelineState))

  /** Nodo resaltado: apaga todo lo que no toca, para poder seguir una rama. */
  let focused: string | null = $state(null)

  const STATUS_GLYPH: Record<StageStatus, string> = {
    pending: '○',
    running: '◐',
    success: '✓',
    failed: '✗',
    'waiting-approval': '⏸',
    cancelled: '⊘',
  }

  const STATUS_COLOR: Record<StageStatus, string> = {
    pending: 'var(--text-muted)',
    running: 'var(--blue)',
    success: 'var(--green)',
    failed: 'var(--red)',
    'waiting-approval': 'var(--yellow)',
    cancelled: 'var(--border)',
  }

  function nodeColor(n: DagNode): string {
    if (n.broken) return 'var(--red)'
    // Un stage que se saltó por cache no corrió: distinguirlo de un success
    // real es el punto de advanced-07.
    if (n.cached && n.status === 'success') return 'var(--orange)'
    return STATUS_COLOR[n.status]
  }

  function nodeGlyph(n: DagNode): string {
    if (n.broken) return '⚠'
    if (n.cached && n.status === 'success') return '⚡'
    return STATUS_GLYPH[n.status]
  }

  function edgeColor(e: DagEdge): string {
    if (e.unordered) return 'var(--red)'
    return e.kind === 'artifact' ? 'var(--purple)' : 'var(--blue)'
  }

  function edgeDash(e: DagEdge): string {
    if (e.kind === 'artifact') return e.unordered ? '4 4' : '6 4'
    // El orden implícito (nadie escribió dependsOn) se dibuja punteado fino:
    // la relación es real, pero nadie la declaró.
    return e.origin === 'implicit' ? '1 4' : 'none'
  }

  /** Las aristas de artefacto se arquean para no taparse con la de dependencia
   *  cuando unen el mismo par de stages. */
  const BOW = 24

  function bowOf(e: DagEdge): number {
    return e.kind === 'artifact' ? BOW : 0
  }

  function edgePath(e: DagEdge): string {
    const dx = Math.max(24, Math.abs(e.x2 - e.x1) * 0.45)
    const bow = bowOf(e)
    return `M ${e.x1} ${e.y1} C ${e.x1 + dx} ${e.y1 + bow}, ${e.x2 - dx} ${e.y2 + bow}, ${e.x2} ${e.y2}`
  }

  /** Punta de flecha en el borde de entrada. Todas las aristas entran por la
   *  izquierda del nodo, así que siempre apunta hacia la derecha. */
  function arrowPath(e: DagEdge): string {
    return `M ${e.x2 - 8} ${e.y2 - 4.5} L ${e.x2} ${e.y2} L ${e.x2 - 8} ${e.y2 + 4.5} Z`
  }

  function labelPos(e: DagEdge): { x: number; y: number } {
    // Punto medio exacto de la cúbica: (P0 + 3P1 + 3P2 + P3) / 8.
    return { x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 + 0.75 * bowOf(e) }
  }

  function isDim(id: string, incident: (id: string) => boolean): boolean {
    return focused !== null && !incident(id)
  }

  function nodeDim(n: DagNode): boolean {
    return isDim(n.id, () => n.id === focused || dag.edges.some((e) => touches(e, focused!) && touches(e, n.id)))
  }

  function touches(e: DagEdge, id: string): boolean {
    return e.from === id || e.to === id
  }

  function describe(n: DagNode): string {
    const head = `${n.name} — ${n.detail} · ${n.durationLabel}`
    if (n.issues.length === 0) return head
    return `${head}\n${n.issues.map((i) => `• ${i.text}`).join('\n')}`
  }
</script>

<div class="dag">
  {#if dag.nodes.length === 0}
    <p class="empty">
      Este pipeline no tiene stages.<br />
      <span>Elegí un nivel y disparalo con <code>pipeline trigger</code>.</span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={dag.viewBox}
        width={dag.width}
        height={dag.height}
        role="group"
        aria-label="Grafo de dependencias del pipeline"
      >
        <g class="columns">
          {#each dag.columns as column (column.index)}
            <text class="column-label" class:unreachable={column.unreachable} x={column.x} y="14">
              {column.label}{column.count > 1 ? ` · ${column.count} en paralelo` : ''}
            </text>
          {/each}
        </g>

        <!-- Aristas debajo de los nodos para que no los tapen -->
        <g class="edges">
          {#each dag.edges as edge (edge.id)}
            {@const dim = isDim(edge.id, () => touches(edge, focused!))}
            {@const color = edgeColor(edge)}
            <g class="edge" class:dim class:implicit={edge.origin === 'implicit'}>
              <path d={edgePath(edge)} stroke={color} stroke-dasharray={edgeDash(edge)} class="line" />
              <path d={arrowPath(edge)} fill={color} class="arrow" />
              {#if edge.artifact}
                {@const pos = labelPos(edge)}
                <rect
                  class="edge-label-bg"
                  x={pos.x - (edge.artifact.length * 5.4 + 10) / 2}
                  y={pos.y - 8}
                  width={edge.artifact.length * 5.4 + 10}
                  height="14"
                  rx="3"
                />
                <text class="edge-label" x={pos.x} y={pos.y + 3} fill={color}>{edge.artifact}</text>
              {/if}
            </g>
          {/each}
        </g>

        <g class="nodes">
          {#each dag.nodes as node (node.id)}
            {@const color = nodeColor(node)}
            <g
              class="node"
              class:broken={node.broken}
              class:optional={node.optional}
              class:dim={nodeDim(node)}
              role="button"
              tabindex="0"
              aria-label={describe(node)}
              onmouseenter={() => (focused = node.id)}
              onmouseleave={() => (focused = null)}
              onfocus={() => (focused = node.id)}
              onblur={() => (focused = null)}
            >
              <title>{describe(node)}</title>
              <rect x={node.x} y={node.y} width={node.w} height={node.h} rx="7" stroke={color} />
              <text class="glyph" x={node.x + 11} y={node.y + 20} fill={color}>{nodeGlyph(node)}</text>
              <text class="name" x={node.x + 28} y={node.y + 20}>{node.name}</text>
              <text class="detail" x={node.x + 11} y={node.y + 35} fill={color}>{node.detail}</text>
              <text class="duration" x={node.x + node.w - 11} y={node.y + 35}>{node.durationLabel}</text>
            </g>
          {/each}
        </g>
      </svg>
    </div>

    {#if dag.problems.length > 0}
      <ul class="diagnostics">
        {#each dag.problems as problem (problem.nodeId + problem.kind)}
          <li class:structural={problem.structural}>
            <button
              type="button"
              onmouseenter={() => (focused = problem.nodeId)}
              onmouseleave={() => (focused = null)}
              onfocus={() => (focused = problem.nodeId)}
              onblur={() => (focused = null)}
            >
              <span class="mark">{problem.structural ? '⚠' : '•'}</span>
              <strong>{problem.stage}</strong> {problem.text}
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <p class="legend">
      <span><i style="background: var(--blue)"></i>dependsOn declarado</span>
      <span><i class="dotted"></i>orden implícito (sin dependsOn)</span>
      <span><i class="dashed-purple"></i>artefacto</span>
      <span><i class="dashed-red"></i>artefacto sin orden garantizado</span>
      <span><i class="swatch orange"></i>cache hit</span>
      <span><i class="swatch yellow"></i>aprobaciones otorgadas/requeridas</span>
      <span><i class="swatch red"></i>no puede correr</span>
    </p>
  {/if}
</div>

<style>
  .dag {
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
    font-family: ui-monospace, 'JetBrains Mono', Menlo, monospace;
  }

  .empty {
    margin: auto;
    text-align: center;
    color: var(--text-muted);
    font-size: 13px;
    line-height: 1.7;
  }

  .empty code {
    color: var(--blue);
  }

  .empty span {
    font-size: 12px;
    opacity: 0.7;
  }

  .column-label {
    font-size: 10px;
    fill: var(--text-muted);
    opacity: 0.7;
    pointer-events: none;
  }

  .column-label.unreachable {
    fill: var(--red);
  }

  rect {
    fill: var(--bg-surface);
    stroke-width: 1.5;
    transition: filter 180ms ease-out;
  }

  .node {
    cursor: default;
    transition: opacity 180ms ease-out;
  }

  .node:hover rect,
  .node:focus-visible rect {
    filter: brightness(1.35);
  }

  .node.broken rect {
    fill: color-mix(in oklab, var(--red) 12%, var(--bg-surface));
  }

  .node.optional rect {
    stroke-dasharray: 5 3;
  }

  .node.dim,
  .edge.dim {
    opacity: 0.18;
  }

  .node text,
  .edge text {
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
    font-size: 10px;
    opacity: 0.9;
  }

  .duration {
    font-size: 10px;
    fill: var(--text-muted);
    text-anchor: end;
  }

  .edge {
    transition: opacity 180ms ease-out;
  }

  .edge .line {
    fill: none;
    stroke-width: 1.6;
  }

  .edge.implicit .line,
  .edge.implicit .arrow {
    opacity: 0.55;
  }

  .edge-label-bg {
    fill: var(--bg);
    stroke: none;
  }

  .edge-label {
    font-size: 9.5px;
    text-anchor: middle;
  }

  .diagnostics {
    list-style: none;
    flex-shrink: 0;
    max-height: 96px;
    overflow-y: auto;
    padding: 6px 10px;
    border-top: 1px solid var(--border);
    background: var(--bg-surface);
    font-size: 11px;
  }

  .diagnostics button {
    display: block;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    padding: 1px 0;
    font: inherit;
    color: var(--yellow);
    cursor: default;
  }

  .diagnostics li.structural button {
    color: var(--red);
  }

  .diagnostics strong {
    font-family: ui-monospace, 'JetBrains Mono', Menlo, monospace;
  }

  .diagnostics .mark {
    display: inline-block;
    width: 12px;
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
    width: 16px;
    height: 2px;
    border-radius: 1px;
    flex-shrink: 0;
  }

  .legend i.swatch {
    width: 9px;
    height: 9px;
    border-radius: 2px;
  }

  .legend i.orange { background: var(--orange); }
  .legend i.yellow { background: var(--yellow); }
  .legend i.red { background: var(--red); }

  .legend i.dotted {
    background: repeating-linear-gradient(to right, var(--blue) 0 1px, transparent 1px 5px);
    opacity: 0.6;
  }

  .legend i.dashed-purple {
    background: repeating-linear-gradient(to right, var(--purple) 0 6px, transparent 6px 10px);
  }

  .legend i.dashed-red {
    background: repeating-linear-gradient(to right, var(--red) 0 4px, transparent 4px 8px);
  }
</style>
