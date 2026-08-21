<script lang="ts">
  import { clusterState, currentNamespace } from '../lib/stores/cluster'
  import { buildTopology, type TopologyKind, type TopologyNode } from '../lib/view/topology'

  const topo = $derived(buildTopology($clusterState.namespaces[$currentNamespace]))

  const GLYPH: Record<TopologyKind, string> = {
    hpa: '⤢',
    deployment: '◆',
    statefulset: '▣',
    daemonset: '▤',
    job: '▶',
    cronjob: '◷',
    pod: '●',
    service: '⬢',
    ingress: '⬡',
    configmap: '▢',
    secret: '▨',
    networkpolicy: '⛨',
  }

  /** Prefijo corto al estilo kubectl, para que el nombre del nodo se lea igual
   *  que en la salida de la terminal. */
  const PREFIX: Record<TopologyKind, string> = {
    hpa: 'hpa/',
    deployment: 'deploy/',
    statefulset: 'sts/',
    daemonset: 'ds/',
    job: 'job/',
    cronjob: 'cj/',
    pod: '',
    service: 'svc/',
    ingress: 'ing/',
    configmap: 'cm/',
    secret: 'secret/',
    networkpolicy: 'netpol/',
  }

  function nodeColor(n: TopologyNode): string {
    if (n.broken) return 'var(--red)'
    switch (n.kind) {
      case 'pod':
        return n.status === 'Pending' || n.status === 'ContainerCreating'
          ? 'var(--yellow)'
          : n.status === 'Terminating'
            ? 'var(--orange)'
            : 'var(--green)'
      case 'service':
        return 'var(--green)'
      case 'ingress':
        return 'var(--purple)'
      case 'hpa':
        return 'var(--orange)'
      case 'configmap':
        return 'var(--yellow)'
      case 'secret':
        return 'var(--purple)'
      case 'networkpolicy':
        return 'var(--red)'
      default:
        return 'var(--blue)'
    }
  }

  /** Curva vertical suave entre dos puntos. Sirve igual hacia abajo (owns) que
   *  hacia arriba (selects/routes), porque el signo de dy invierte los tirantes. */
  function edgePath(x1: number, y1: number, x2: number, y2: number): string {
    const dy = (y2 - y1) * 0.45
    return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`
  }

  function relationColor(relation: string, broken: boolean): string {
    if (broken) return 'var(--red)'
    return relation === 'selects'
      ? 'var(--green)'
      : relation === 'routes'
        ? 'var(--purple)'
        : relation === 'scales'
          ? 'var(--orange)'
          : relation === 'covers'
            ? 'var(--red)'
            : 'var(--blue)'
  }

  /** Una NetworkPolicy "cubre" pods: no es tráfico, es alcance de una regla.
   *  Se dibuja punteada y tenue para que no compita con las rutas reales. */
  function edgeDash(relation: string, broken: boolean): string {
    if (broken) return '4 4'
    return relation === 'covers' ? '2 5' : 'none'
  }

  function describe(n: TopologyNode): string {
    return `${PREFIX[n.kind]}${n.name} — ${n.detail}${n.broken ? ' (requiere atención)' : ''}`
  }
</script>

<div class="topology">
  {#if topo.nodes.length === 0}
    <p class="empty">
      El namespace <code>{$currentNamespace}</code> está vacío.<br />
      <span>Creá algo y aparece acá.</span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={topo.viewBox}
        width={topo.width}
        height={topo.height}
        role="group"
        aria-label="Topología del namespace {$currentNamespace}"
      >
        <!-- Aristas debajo de los nodos para que no los tapen -->
        <g class="edges">
          {#each topo.edges as edge (edge.id)}
            <path
              d={edgePath(edge.x1, edge.y1, edge.x2, edge.y2)}
              stroke={relationColor(edge.relation, edge.broken)}
              stroke-dasharray={edgeDash(edge.relation, edge.broken)}
              class="edge"
              class:broken={edge.broken}
              class:covers={edge.relation === 'covers'}
            />
          {/each}
        </g>

        <g class="nodes">
          {#each topo.nodes as node (node.id)}
            <g class="node" class:broken={node.broken}>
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
              <text class="name" x={node.x + 28} y={node.y + 19}>
                {PREFIX[node.kind]}{node.name}
              </text>
              <text class="detail" x={node.x + 12} y={node.y + 34} fill={nodeColor(node)}>
                {node.detail}
              </text>
            </g>
          {/each}
        </g>
      </svg>
    </div>

    <p class="legend">
      <span><i style="background: var(--blue)"></i>dueño (selector)</span>
      <span><i style="background: var(--green)"></i>endpoints</span>
      <span><i style="background: var(--purple)"></i>ruteo</span>
      <span><i class="dashed"></i>relación rota</span>
      <span><i class="covers"></i>alcance de policy</span>
    </p>
  {/if}
</div>

<style>
  .topology {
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
  }

  .empty code {
    color: var(--blue);
  }

  .empty span {
    font-size: 12px;
    opacity: 0.7;
  }

  rect {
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

  .edge {
    fill: none;
    stroke-width: 1.5;
    opacity: 0.75;
  }

  .edge.broken {
    opacity: 1;
  }

  .edge.covers {
    opacity: 0.4;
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
    font-size: 10px;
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
  }

  .legend i.covers {
    background: repeating-linear-gradient(
      to right,
      var(--red) 0 2px,
      transparent 2px 5px
    );
    opacity: 0.5;
  }

  .legend i.dashed {
    background: repeating-linear-gradient(
      to right,
      var(--red) 0 4px,
      transparent 4px 7px
    );
  }
</style>
