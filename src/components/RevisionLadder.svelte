<script lang="ts">
  import { helmState } from '../lib/stores/helm'
  import { buildHistory, type ReleaseHistory, type RevisionStep, type ValueChange } from '../lib/view/history'

  const history = $derived(buildHistory($helmState))

  const MAX_CHANGE_LINES = 2

  const CHANGE_SIGN: Record<ValueChange['kind'], string> = {
    added: '+',
    removed: '−',
    changed: '~',
  }

  const CHANGE_COLOR: Record<ValueChange['kind'], string> = {
    added: 'var(--green)',
    removed: 'var(--red)',
    changed: 'var(--yellow)',
  }

  function changeText(change: ValueChange): string {
    if (change.kind === 'added') return `${change.key} = ${change.to}`
    if (change.kind === 'removed') return `${change.key} (quitado, era ${change.from})`
    return `${change.key}: ${change.from} → ${change.to}`
  }

  function stepColor(step: RevisionStep, release: ReleaseHistory): string {
    if (step.active) return 'var(--green)'
    if (release.status === 'uninstalled' && step.status === 'deployed') return 'var(--orange)'
    return 'var(--border)'
  }

  function headerColor(release: ReleaseHistory): string {
    if (release.broken) return 'var(--red)'
    return release.status === 'uninstalled' ? 'var(--orange)' : 'var(--green)'
  }

  function headerDetail(release: ReleaseHistory): string {
    if (release.issue) return release.issue
    const count = release.steps.length
    const revisions = `${count} revisi${count === 1 ? 'ón' : 'ones'}`
    return release.status === 'uninstalled'
      ? `uninstalled · ${revisions} en el historial`
      : `ns/${release.namespace} · ${revisions}`
  }

  function describe(step: RevisionStep, release: ReleaseHistory): string {
    const parts = [`Revisión ${step.number} — ${step.description}`, step.chart]
    if (step.active) parts.push('corriendo ahora')
    if (step.identicalTo !== undefined) {
      parts.push(`contenido idéntico a la revisión ${step.identicalTo}`)
    }
    if (release.status === 'uninstalled' && step.status === 'deployed') {
      parts.push('era la última, pero el release está desinstalado')
    }
    if (step.hooks.length > 0) parts.push(`hooks: ${step.hooks.join(', ')}`)
    if (step.age) parts.push(`hace ${step.age}`)
    if (step.changes.length > 0) {
      parts.push(step.changes.map(changeText).join('; '))
    } else if (step.values.length > 0) {
      parts.push(`values: ${step.values.map(([k, v]) => `${k}=${v}`).join(', ')}`)
    }
    return parts.join(' · ')
  }

  /** Values de base de la primera revisión: no hay diff contra nada, así que se listan. */
  function baselineLines(step: RevisionStep): string[] {
    return step.values.map(([k, v]) => `${k} = ${v}`)
  }
</script>

<div class="ladder">
  {#if history.releases.length === 0}
    <p class="empty">
      Ningún release todavía.<br />
      <span>
        Cada <code>install</code>, <code>upgrade</code> y <code>rollback</code> agrega un
        escalón acá. El tiempo corre hacia arriba.
      </span>
    </p>
  {:else}
    <div class="canvas">
      <svg
        viewBox={history.viewBox}
        width={history.width}
        height={history.height}
        role="group"
        aria-label="Historial de revisiones por release"
      >
        {#each history.releases as release (release.key)}
          <g class="release" class:broken={release.broken} class:retired={release.status === 'uninstalled'}>
            <text class="release-name" x={release.x} y={release.y + 12} fill={headerColor(release)}>
              {release.name}
            </text>
            <text class="release-detail" x={release.x} y={release.y + 26}>
              {headerDetail(release)}
            </text>

            <!-- Espina temporal: une revisiones consecutivas. Apunta hacia arriba porque
                 una revisión nueva se apila sobre las viejas, no las reemplaza. -->
            {#each release.steps.slice(1) as step, i (step.id)}
              {@const above = release.steps[i]}
              <path
                class="spine"
                d="M {step.x + 20} {step.y} L {step.x + 20} {above.y + above.h}"
              />
              <path
                class="spine-head"
                d="M {step.x + 16} {above.y + above.h + 6} L {step.x + 20} {above.y + above.h} L {step.x + 24} {above.y + above.h + 6}"
              />
            {/each}

            {#each release.steps as step (step.id)}
              <g class="step" class:active={step.active}>
                <title>{describe(step, release)}</title>
                <rect
                  x={step.x}
                  y={step.y}
                  width={step.w}
                  height={step.h}
                  rx="6"
                  stroke={stepColor(step, release)}
                  stroke-width={step.active ? 2 : 1.2}
                />

                <text class="rev" x={step.x + 11} y={step.y + 17} fill={stepColor(step, release)}>
                  rev {step.number}
                </text>

                {#if step.active}
                  <text class="badge now" x={step.x + 62} y={step.y + 17}>▶ CORRIENDO AHORA</text>
                {:else if release.status === 'uninstalled' && step.status === 'deployed'}
                  <text class="badge retired-badge" x={step.x + 62} y={step.y + 17}>
                    última · ya no corre
                  </text>
                {:else}
                  <text class="badge superseded" x={step.x + 62} y={step.y + 17}>{step.status}</text>
                {/if}

                {#if step.age}
                  <text class="age" x={step.x + step.w - 11} y={step.y + 17}>hace {step.age}</text>
                {/if}

                <text class="chart" x={step.x + 11} y={step.y + 32}>{step.chart}</text>

                {#if step.identicalTo !== undefined}
                  <text class="twin" x={step.x + 11} y={step.y + 47}>
                    ≡ mismo contenido que rev {step.identicalTo} · la {step.identicalTo} sigue ahí
                  </text>
                {:else if step.changes.length > 0}
                  {#each step.changes.slice(0, MAX_CHANGE_LINES) as change, i (change.key)}
                    <text
                      class="change"
                      x={step.x + 11}
                      y={step.y + 47 + i * 14}
                      fill={CHANGE_COLOR[change.kind]}
                    >
                      {CHANGE_SIGN[change.kind]} {changeText(change)}
                    </text>
                  {/each}
                  {#if step.changes.length > MAX_CHANGE_LINES}
                    <text class="more" x={step.x + 11} y={step.y + 47 + MAX_CHANGE_LINES * 14}>
                      +{step.changes.length - MAX_CHANGE_LINES} más
                    </text>
                  {/if}
                {:else}
                  {#each baselineLines(step).slice(0, MAX_CHANGE_LINES) as line, i (line)}
                    <text class="baseline" x={step.x + 11} y={step.y + 47 + i * 14}>
                      {line}
                    </text>
                  {/each}
                  {#if baselineLines(step).length === 0}
                    <text class="baseline" x={step.x + 11} y={step.y + 47}>
                      sin cambios de values
                    </text>
                  {/if}
                {/if}

                {#if step.hooks.length > 0}
                  <text class="hooks" x={step.x + step.w - 11} y={step.y + step.h - 8}>
                    ⚑ {step.hooks.join(' · ')}
                  </text>
                {/if}
              </g>
            {/each}

            {#if release.steps.length === 0}
              <text class="no-steps" x={release.x + 11} y={release.y + 56}>
                sin revisiones — no hay nada que mostrar
              </text>
            {/if}
          </g>
        {/each}
      </svg>
    </div>

    <p class="legend">
      <span><i class="active-swatch"></i>revisión corriendo ahora</span>
      <span><i class="twin-swatch"></i>≡ copia de una revisión previa (rollback)</span>
      <span><i style="background: var(--yellow)"></i>value modificado</span>
      <span><i style="background: var(--green)"></i>value agregado</span>
      <span>⚑ hook que corrió</span>
      <span>el tiempo va hacia arriba ↑</span>
    </p>
  {/if}
</div>

<style>
  .ladder {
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
    max-width: 46ch;
  }

  .empty span {
    font-size: 12px;
    opacity: 0.75;
  }

  .empty code {
    color: var(--blue);
  }

  text {
    pointer-events: none;
  }

  .step rect {
    fill: var(--bg-surface);
    transition:
      fill 180ms ease-out,
      filter 180ms ease-out;
  }

  .step:hover rect {
    fill: var(--bg-overlay);
  }

  .step.active rect {
    fill: color-mix(in oklab, var(--green) 12%, var(--bg-surface));
    filter: drop-shadow(0 0 6px color-mix(in oklab, var(--green) 35%, transparent));
  }

  .release.broken .release-name {
    font-weight: bold;
  }

  .release.retired .step:not(.active) rect {
    fill: color-mix(in oklab, var(--orange) 6%, var(--bg-surface));
  }

  .release-name {
    font-size: 13px;
    font-weight: bold;
  }

  .release-detail {
    font-size: 10px;
    fill: var(--text-muted);
  }

  .spine {
    fill: none;
    stroke: var(--border);
    stroke-width: 1.5;
  }

  .spine-head {
    fill: none;
    stroke: var(--border);
    stroke-width: 1.5;
  }

  .rev {
    font-size: 12px;
    font-weight: bold;
  }

  .badge {
    font-size: 8.5px;
    letter-spacing: 0.6px;
  }

  .badge.now {
    fill: var(--green);
    font-weight: bold;
  }

  .badge.retired-badge {
    fill: var(--orange);
  }

  .badge.superseded {
    fill: var(--text-muted);
    opacity: 0.7;
  }

  .age {
    font-size: 9px;
    fill: var(--text-muted);
    text-anchor: end;
  }

  .chart {
    font-size: 10.5px;
    fill: var(--text);
    opacity: 0.9;
  }

  .twin {
    font-size: 9.5px;
    fill: var(--purple);
  }

  .change {
    font-size: 10px;
  }

  .baseline,
  .more {
    font-size: 9.5px;
    fill: var(--text-muted);
    opacity: 0.8;
  }

  .hooks {
    font-size: 9px;
    fill: var(--blue);
    text-anchor: end;
  }

  .no-steps {
    font-size: 10.5px;
    fill: var(--red);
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

  .legend i.active-swatch {
    height: 9px;
    border: 1.5px solid var(--green);
    background: color-mix(in oklab, var(--green) 20%, transparent);
    border-radius: 2px;
  }

  .legend i.twin-swatch {
    background: var(--purple);
  }
</style>
