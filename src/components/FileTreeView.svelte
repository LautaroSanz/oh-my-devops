<script lang="ts">
  import { linuxState } from '../lib/stores/linux'
  import { buildFileTree, LAYOUT, type TreeEdge, type TreeNode } from '../lib/view/filetree'

  const tree = $derived(buildFileTree($linuxState))

  let hovered: string | null = $state(null)

  /** Colores al estilo `ls --color`: el tipo se lee por color antes que por texto. */
  function nodeColor(n: TreeNode): string {
    if (n.broken) return 'var(--red)'
    if (n.denied) return 'var(--yellow)'
    if (n.type === 'dir') return 'var(--blue)'
    if (n.type === 'symlink') return 'var(--purple)'
    return n.executable ? 'var(--green)' : 'var(--text)'
  }

  /** Sufijos de `ls -F`: `/` directorio, `*` ejecutable, `@` symlink. */
  function label(n: TreeNode): string {
    if (n.path === '/') return '/'
    if (n.type === 'dir') return `${n.name}/`
    if (n.type === 'symlink') return `${n.name}@`
    return n.executable ? `${n.name}*` : n.name
  }

  interface PermChar {
    char: string
    set: boolean
  }

  function permChars(n: TreeNode): PermChar[] {
    return [...`${n.typeChar}${n.permissions}`].map((char, i) => ({
      char,
      set: i === 0 || char !== '-',
    }))
  }

  /** Codo con esquina redondeada: baja por el bastón del padre y entra al hijo. */
  function containsPath(e: TreeEdge): string {
    const r = Math.min(6, Math.max(0, e.y2 - e.y1))
    return `M ${e.x1} ${e.y1} V ${e.y2 - r} Q ${e.x1} ${e.y2} ${e.x1 + r} ${e.y2} H ${e.x2}`
  }

  /** Arco por el carril derecho. Un link a sí mismo necesita un bucle, no una recta. */
  function symlinkPath(e: TreeEdge): string {
    const gx = e.gutterX ?? e.x1 + 20
    if (e.y1 === e.y2) return `M ${e.x1} ${e.y1} C ${gx} ${e.y1 - 15}, ${gx} ${e.y1 + 15}, ${e.x2} ${e.y2}`
    return `M ${e.x1} ${e.y1} C ${gx} ${e.y1}, ${gx} ${e.y2}, ${e.x2} ${e.y2}`
  }

  const nodeById = $derived(new Map(tree.nodes.map((n) => [n.id, n])))

  /** La guía forma parte del camino desde la raíz hasta el cwd. */
  function onCwdTrail(e: TreeEdge): boolean {
    const to = nodeById.get(e.to)
    return !!to && (to.isCwd || to.onCwdPath)
  }

  function touches(e: TreeEdge, id: string | null): boolean {
    return id !== null && (e.from === id || e.to === id)
  }

  /** El nodo del otro extremo del symlink que se está hovereando. */
  const linkedToHover = $derived(
    new Set(
      tree.edges
        .filter((e) => e.relation === 'symlink' && touches(e, hovered))
        .flatMap((e) => [e.from, e.to])
        .filter((id) => id !== hovered),
    ),
  )

  function describe(n: TreeNode): string {
    const parts = [`${n.typeChar}${n.permissions}`, n.path, n.detail]
    if (n.isCwd) parts.push('estás acá')
    if (n.denied) parts.push('sin permiso de lectura: cat y grep van a rebotar')
    if (n.resolvedPath) parts.push(`resuelve a ${n.resolvedPath}`)
    return parts.filter(Boolean).join(' · ')
  }
</script>

<div class="filetree">
  <header>
    <span class="label">cwd</span>
    <code class:missing={!tree.cwdExists}>{tree.cwd}</code>
    {#if !tree.cwdExists && tree.nodes.length > 0}
      <span class="warn">no existe en el filesystem</span>
    {/if}
  </header>

  {#if tree.nodes.length === 0}
    <p class="empty">
      El filesystem está vacío.<br />
      <span>Arrancá un nivel y el árbol aparece acá.</span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={tree.viewBox}
        width={tree.width}
        height={tree.height}
        role="group"
        aria-label="Árbol del filesystem, cwd {tree.cwd}"
      >
        <defs>
          <marker id="arrow-link" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 0 L 8 4 L 0 8 z" fill="var(--purple)" />
          </marker>
          <marker id="arrow-broken" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 0 L 8 4 L 0 8 z" fill="var(--red)" />
          </marker>
        </defs>

        <!-- Filas de fondo: resaltan el cwd y lo que el puntero está tocando -->
        <g class="rows">
          {#each tree.nodes as n (n.id)}
            <rect
              class="row"
              class:cwd={n.isCwd}
              class:hovered={hovered === n.id}
              class:linked={linkedToHover.has(n.id)}
              x="0"
              y={n.y}
              width={tree.width}
              height={n.h}
            />
            {#if n.isCwd}
              <rect class="cwd-bar" x="0" y={n.y} width="3" height={n.h} />
            {/if}
          {/each}
        </g>

        <!-- Guías de contención debajo de todo, para que no tapen el texto -->
        <g class="guides">
          {#each tree.edges.filter((e) => e.relation === 'contains') as e (e.id)}
            <path d={containsPath(e)} class="guide" class:cwd-trail={onCwdTrail(e)} />
          {/each}
        </g>

        <g class="arcs">
          {#each tree.edges.filter((e) => e.relation === 'symlink') as e (e.id)}
            <path
              d={symlinkPath(e)}
              class="arc"
              class:broken={e.broken}
              class:focused={touches(e, hovered)}
              class:dimmed={hovered !== null && !touches(e, hovered)}
              marker-end={e.broken ? 'url(#arrow-broken)' : 'url(#arrow-link)'}
            />
          {/each}
        </g>

        <g class="entries">
          {#each tree.nodes as n (n.id)}
            <g
              class="entry"
              role="presentation"
              onpointerenter={() => (hovered = n.id)}
              onpointerleave={() => (hovered = null)}
            >
              <title>{describe(n)}</title>
              <!-- Zona de hover del ancho de la fila, no sólo del texto -->
              <rect class="hit" x="0" y={n.y} width={tree.width} height={n.h} />

              <text class="perms" x={LAYOUT.PAD} y={n.y + 15}>
                {#each permChars(n) as p, i (i)}<tspan class:unset={!p.set}>{p.char}</tspan>{/each}
              </text>

              <text class="name" x={n.x} y={n.y + 15} fill={nodeColor(n)} font-weight={n.isCwd ? '700' : '400'}>
                {label(n)}
              </text>
              <text
                class="detail"
                class:warn={n.broken || n.denied}
                x={n.x + (label(n).length + 1) * LAYOUT.CHAR_W}
                y={n.y + 15}
                fill={n.broken || n.denied ? nodeColor(n) : undefined}
              >
                {n.detail}
              </text>
            </g>
          {/each}
        </g>
      </svg>
    </div>

    <p class="legend">
      <span><i class="guide-swatch"></i>contiene (path)</span>
      <span><i class="arc-swatch"></i>symlink → target</span>
      <span><i class="broken-swatch"></i>link roto / ciclo</span>
      <span><i class="dot yellow"></i>sin permiso de lectura</span>
      <span><i class="dot green"></i>ejecutable (<code>*</code>)</span>
      <span><i class="dot blue"></i>directorio (<code>/</code>)</span>
      <span><i class="cwd-swatch"></i>cwd</span>
    </p>
  {/if}
</div>

<style>
  .filetree {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg);
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 5px 10px;
    border-bottom: 1px solid var(--border);
    background: var(--bg-surface);
    flex-shrink: 0;
    font-size: 11px;
  }

  header .label {
    color: var(--text-muted);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-size: 9px;
  }

  header code {
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
    color: var(--green);
    font-size: 12px;
  }

  header code.missing {
    color: var(--red);
    text-decoration: line-through;
  }

  header .warn {
    color: var(--red);
    font-size: 10px;
  }

  .canvas {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 2px 0;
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

  .empty span {
    font-size: 12px;
    opacity: 0.7;
  }

  .row {
    fill: var(--text);
    opacity: 0;
    transition: opacity 140ms ease-out;
  }

  .row.cwd {
    fill: var(--green);
    opacity: 0.08;
  }

  .row.hovered {
    opacity: 0.07;
  }

  .row.linked {
    fill: var(--purple);
    opacity: 0.12;
  }

  .cwd-bar {
    fill: var(--green);
  }

  .guide {
    fill: none;
    stroke: var(--border);
    stroke-width: 1;
  }

  /* El camino desde la raíz hasta donde estás parado, en verde tenue. */
  .guide.cwd-trail {
    stroke: var(--green);
    opacity: 0.45;
  }

  .arc {
    fill: none;
    stroke: var(--purple);
    stroke-width: 1.4;
    opacity: 0.7;
    transition: opacity 140ms ease-out;
  }

  .arc.broken {
    stroke: var(--red);
    stroke-dasharray: 4 4;
    opacity: 1;
  }

  .arc.focused {
    opacity: 1;
    stroke-width: 2;
  }

  .arc.dimmed {
    opacity: 0.18;
  }

  .hit {
    fill: transparent;
  }

  text {
    pointer-events: none;
    font-size: 11px;
  }

  .perms {
    fill: var(--text-muted);
    letter-spacing: 0.5px;
  }

  .perms tspan.unset {
    fill: var(--border);
  }

  .detail {
    fill: var(--text-muted);
    font-size: 10px;
    opacity: 0.85;
  }

  /* Un aviso ("sin lectura", "target inexistente") no puede leerse como texto
     secundario: hereda el color del estado del nodo. */
  .detail.warn {
    opacity: 1;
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

  .legend code {
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
    color: var(--text);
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

  .legend i.dot.yellow { background: var(--yellow); }
  .legend i.dot.green { background: var(--green); }
  .legend i.dot.blue { background: var(--blue); }
  .legend i.guide-swatch { background: var(--border); }
  .legend i.arc-swatch { background: var(--purple); }

  .legend i.broken-swatch {
    background: repeating-linear-gradient(to right, var(--red) 0 4px, transparent 4px 7px);
  }

  .legend i.cwd-swatch {
    width: 3px;
    height: 10px;
    background: var(--green);
    border-radius: 1px;
  }
</style>
