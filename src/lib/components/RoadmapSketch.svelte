<!-- src/lib/components/RoadmapSketch.svelte -->
<script lang="ts">
  import { getSortedNodes } from '$lib/content/roadmap'

  const nodes = getSortedNodes()

  const CARD_W = 320
  const CARD_H = 88
  const GAP_Y = 40
  const STEP = CARD_H + GAP_Y

  const viewW = CARD_W
  const viewH = nodes.length * STEP - GAP_Y

  function hashStr(s: string): number {
    let h = 0
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
    return Math.abs(h)
  }

  function wobblyRect(y: number, seed: number): string {
    const jitter = (s: number) => Math.sin(s * 9.1 + seed) * 1.5
    const r = 10
    const w = CARD_W
    const h = CARD_H
    return `M ${r + jitter(0)},${y + jitter(1)}
      L ${w - r + jitter(2)},${y + jitter(3)}
      Q ${w + jitter(4)},${y + jitter(5)} ${w + jitter(6)},${y + r + jitter(7)}
      L ${w + jitter(8)},${y + h - r + jitter(9)}
      Q ${w + jitter(10)},${y + h + jitter(11)} ${w - r + jitter(12)},${y + h + jitter(13)}
      L ${r + jitter(14)},${y + h + jitter(15)}
      Q ${jitter(16)},${y + h + jitter(17)} ${jitter(18)},${y + h - r + jitter(19)}
      L ${jitter(20)},${y + r + jitter(21)}
      Q ${jitter(22)},${y + jitter(23)} ${r + jitter(24)},${y + jitter(25)} Z`
  }
</script>

<div class="roadmap" style="--view-w: {viewW}px; --view-h: {viewH}px;">
  <svg
    class="roadmap-bg"
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 {viewW} {viewH}"
    preserveAspectRatio="none"
  >
    {#each nodes as node, i (node.id)}
      {#if i > 0}
        <line
          x1={viewW / 2}
          y1={(i - 1) * STEP + CARD_H}
          x2={viewW / 2}
          y2={i * STEP}
          stroke="#585b70"
          stroke-width="2"
          stroke-dasharray="6 4"
        />
      {/if}
      <path
        d={wobblyRect(i * STEP, hashStr(node.id))}
        fill={node.gameStatus === 'available' ? 'rgba(166,227,161,0.08)' : 'rgba(69,71,90,0.25)'}
        stroke={node.gameStatus === 'available' ? '#a6e3a1' : '#45475a'}
        stroke-width="2"
      />
    {/each}
  </svg>

  <nav aria-label="Roadmap de aprendizaje DevOps" class="roadmap-nodes">
    <ol>
      {#each nodes as node, i (node.id)}
        <li style="--y: {i * STEP}px;">
          <a href="/roadmap/{node.id}" class="node-link">
            <span class="node-order">{String(node.order).padStart(2, '0')}</span>
            <span class="node-title">{node.title}</span>
            <span class="node-status">
              {node.gameStatus === 'available' ? '🎮 Jugar' : '🔒 Próximamente'}
            </span>
          </a>
        </li>
      {/each}
    </ol>
  </nav>
</div>

<style>
  .roadmap {
    position: relative;
    width: min(var(--view-w), 100%);
    height: var(--view-h);
    margin: 0 auto;
  }

  .roadmap-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .roadmap-nodes {
    position: relative;
  }

  .roadmap-nodes ol {
    list-style: none;
  }

  .roadmap-nodes li {
    position: absolute;
    top: var(--y);
    left: 0;
    width: 100%;
    height: 88px;
  }

  .node-link {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    width: 100%;
    height: 100%;
    padding: 0 24px;
    text-decoration: none;
    color: var(--text);
    box-sizing: border-box;
  }

  .node-order {
    font-family: 'JetBrains Mono', 'Fira Code', monospace;
    font-size: 11px;
    color: var(--text-muted);
    letter-spacing: 0.1em;
  }

  .node-title {
    font-family: var(--font-hand);
    font-size: 18px;
    font-weight: 700;
  }

  .node-status {
    font-size: 13px;
    color: var(--text-muted);
  }

  .node-link:hover .node-title {
    color: var(--blue);
  }
</style>
