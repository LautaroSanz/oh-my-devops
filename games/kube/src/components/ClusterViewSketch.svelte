<script lang="ts">
  import {
    currentPods,
    currentDeployments,
    currentServices,
    currentConfigMaps,
    currentSecrets,
    currentNamespace,
  } from '../lib/stores/cluster'
  import type { Pod, Deployment, Service, ConfigMap, Secret } from '../lib/engine/resources'

  function wobblyRect(x: number, y: number, w: number, h: number, seed: number): string {
    const jitter = (s: number) => (Math.sin(s * 9.1 + seed) * 1.5)
    const r = 8
    return `M ${x + r + jitter(0)},${y + jitter(1)}
      L ${x + w - r + jitter(2)},${y + jitter(3)}
      Q ${x + w + jitter(4)},${y + jitter(5)} ${x + w + jitter(6)},${y + r + jitter(7)}
      L ${x + w + jitter(8)},${y + h - r + jitter(9)}
      Q ${x + w + jitter(10)},${y + h + jitter(11)} ${x + w - r + jitter(12)},${y + h + jitter(13)}
      L ${x + r + jitter(14)},${y + h + jitter(15)}
      Q ${x + jitter(16)},${y + h + jitter(17)} ${x + jitter(18)},${y + h - r + jitter(19)}
      L ${x + jitter(20)},${y + r + jitter(21)}
      Q ${x + jitter(22)},${y + jitter(23)} ${x + r + jitter(24)},${y + jitter(25)} Z`
  }

  function statusColor(status: string): string {
    switch (status) {
      case 'Running': return '#a6e3a1'
      case 'CrashLoopBackOff': case 'ImagePullBackOff': case 'OOMKilled': case 'Error': case 'Failed': return '#f38ba8'
      case 'Pending': case 'ContainerCreating': return '#f9e2af'
      case 'Terminating': return '#fab387'
      default: return '#cdd6f4'
    }
  }

  function statusEmoji(status: string): string {
    switch (status) {
      case 'Running': return '✓'
      case 'CrashLoopBackOff': case 'Error': case 'Failed': return '✗'
      case 'Pending': case 'ContainerCreating': return '...'
      case 'Terminating': return '~'
      default: return '?'
    }
  }

  interface LayoutItem {
    type: 'deployment' | 'pod' | 'service' | 'configmap' | 'secret'
    name: string
    x: number
    y: number
    w: number
    h: number
    color: string
    data: Deployment | Pod | Service | ConfigMap | Secret
    seed: number
  }

  const layout = $derived(computeLayout(
    $currentDeployments,
    $currentPods,
    $currentServices,
    $currentConfigMaps,
    $currentSecrets,
  ))

  function computeLayout(
    deployments: Deployment[],
    pods: Pod[],
    services: Service[],
    configmaps: ConfigMap[],
    secrets: Secret[],
  ): { items: LayoutItem[]; arrows: { x1: number; y1: number; x2: number; y2: number; color: string }[]; viewBox: string } {
    const items: LayoutItem[] = []
    const arrows: { x1: number; y1: number; x2: number; y2: number; color: string }[] = []
    const COL_SVC = 30
    const COL_DEPLOY = 200
    const COL_POD = 420
    const COL_CONFIG = 620
    let svcY = 60
    let deployY = 60
    let podY = 60
    let configY = 60
    const podPositions: Record<string, { x: number; y: number; w: number; h: number }> = {}
    const deployPositions: Record<string, { x: number; y: number; w: number; h: number }> = {}
    const svcPositions: Record<string, { x: number; y: number; w: number; h: number }> = {}

    for (const deploy of deployments) {
      const item: LayoutItem = {
        type: 'deployment',
        name: deploy.name,
        x: COL_DEPLOY,
        y: deployY,
        w: 160,
        h: 56,
        color: '#89b4fa',
        data: deploy,
        seed: hashStr(deploy.name),
      }
      items.push(item)
      deployPositions[deploy.name] = { x: item.x, y: item.y, w: item.w, h: item.h }
      deployY += 74
    }

    const deploymentPodNames = new Set<string>()
    for (const deploy of deployments) {
      for (const pod of pods) {
        if (pod.name.startsWith(deploy.name + '-')) {
          deploymentPodNames.add(pod.name)
        }
      }
    }

    for (const pod of pods) {
      const item: LayoutItem = {
        type: 'pod',
        name: pod.name,
        x: COL_POD,
        y: podY,
        w: 150,
        h: 48,
        color: statusColor(pod.status),
        data: pod,
        seed: hashStr(pod.name),
      }
      items.push(item)
      podPositions[pod.name] = { x: item.x, y: item.y, w: item.w, h: item.h }
      podY += 64
    }

    for (const deploy of deployments) {
      for (const pod of pods) {
        if (pod.name.startsWith(deploy.name + '-')) {
          const dp = deployPositions[deploy.name]
          const pp = podPositions[pod.name]
          if (dp && pp) {
            arrows.push({
              x1: dp.x + dp.w,
              y1: dp.y + dp.h / 2,
              x2: pp.x,
              y2: pp.y + pp.h / 2,
              color: '#89b4fa',
            })
          }
        }
      }
    }

    for (const svc of services) {
      const item: LayoutItem = {
        type: 'service',
        name: svc.name,
        x: COL_SVC,
        y: svcY,
        w: 130,
        h: 50,
        color: '#a6e3a1',
        data: svc,
        seed: hashStr(svc.name),
      }
      items.push(item)
      svcPositions[svc.name] = { x: item.x, y: item.y, w: item.w, h: item.h }
      svcY += 68
    }

    for (const svc of services) {
      const sp = svcPositions[svc.name]
      if (!sp) continue
      for (const pod of pods) {
        const sel = (svc as Service).selector
        const match = sel && Object.entries(sel).every(([k, v]) => pod.labels[k] === v)
        if (match) {
          const dp = deployPositions[Object.keys(deployPositions).find(d => pod.name.startsWith(d + '-')) ?? '']
          const target = dp ?? podPositions[pod.name]
          if (target) {
            arrows.push({
              x1: sp.x + sp.w,
              y1: sp.y + sp.h / 2,
              x2: target.x,
              y2: target.y + target.h / 2,
              color: '#a6e3a1',
            })
          }
        }
      }
    }

    for (const cm of configmaps) {
      items.push({
        type: 'configmap',
        name: cm.name,
        x: COL_CONFIG,
        y: configY,
        w: 130,
        h: 44,
        color: '#f9e2af',
        data: cm,
        seed: hashStr(cm.name),
      })
      configY += 60
    }

    for (const sec of secrets) {
      items.push({
        type: 'secret',
        name: sec.name,
        x: COL_CONFIG,
        y: configY,
        w: 130,
        h: 44,
        color: '#cba6f7',
        data: sec,
        seed: hashStr(sec.name),
      })
      configY += 60
    }

    const maxY = Math.max(svcY, deployY, podY, configY, 200)
    const maxX = items.length > 0 ? Math.max(...items.map(i => i.x + i.w)) + 40 : 800
    return { items, arrows, viewBox: `0 0 ${maxX} ${maxY}` }
  }

  function hashStr(s: string): number {
    let h = 0
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
    return Math.abs(h)
  }

  function typeIcon(type: string): string {
    switch (type) {
      case 'deployment': return '⟐'
      case 'pod': return '⬡'
      case 'service': return '◈'
      case 'configmap': return '☰'
      case 'secret': return '🔒'
      default: return '□'
    }
  }

  function typeLabel(type: string): string {
    switch (type) {
      case 'deployment': return 'deploy'
      case 'pod': return 'pod'
      case 'service': return 'svc'
      case 'configmap': return 'cm'
      case 'secret': return 'secret'
      default: return type
    }
  }

  function subtitle(item: LayoutItem): string {
    switch (item.type) {
      case 'deployment': return `${(item.data as Deployment).replicas} replicas`
      case 'pod': return (item.data as Pod).status
      case 'service': {
        const s = item.data as Service
        return `:${s.port} → :${s.targetPort}`
      }
      case 'configmap': return `${Object.keys((item.data as ConfigMap).data).length} keys`
      case 'secret': return `${Object.keys((item.data as Secret).data).length} keys`
      default: return ''
    }
  }

  const isEmpty = $derived(layout.items.length === 0)
</script>

<div class="sketch-view">
  <div class="ns-badge">{$currentNamespace}</div>

  {#if isEmpty}
    <div class="empty-state">
      <div class="empty-icon">☸</div>
      <p>Namespace vacío</p>
      <p class="empty-hint">Creá recursos con kubectl para verlos acá</p>
    </div>
  {:else}
    <svg viewBox={layout.viewBox} class="sketch-svg">
      <defs>
        <filter id="sketchy">
          <feTurbulence type="turbulence" baseFrequency="0.03" numOctaves="2" result="noise" seed="1" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.2" />
        </filter>
      </defs>

      {#each layout.arrows as arrow}
        <line
          x1={arrow.x1}
          y1={arrow.y1}
          x2={arrow.x2}
          y2={arrow.y2}
          stroke={arrow.color}
          stroke-width="1.5"
          stroke-dasharray="6 4"
          opacity="0.5"
          class="arrow-line"
        />
        <circle
          cx={arrow.x2}
          cy={arrow.y2}
          r="3"
          fill={arrow.color}
          opacity="0.6"
        />
      {/each}

      {#each layout.items as item (item.type + '-' + item.name)}
        <g class="sketch-node" class:error={item.type === 'pod' && ['CrashLoopBackOff', 'Error', 'Failed', 'ImagePullBackOff', 'OOMKilled'].includes((item.data as Pod).status)}
           class:pending={item.type === 'pod' && ['Pending', 'ContainerCreating'].includes((item.data as Pod).status)}>
          <path
            d={wobblyRect(item.x, item.y, item.w, item.h, item.seed)}
            fill="rgba(0,0,0,0.2)"
            stroke={item.color}
            stroke-width="2"
            filter="url(#sketchy)"
            class="node-bg"
          />
          <text
            x={item.x + 10}
            y={item.y + 18}
            fill={item.color}
            font-size="10"
            font-family="'Comic Neue', 'Segoe Print', 'Patrick Hand', system-ui, sans-serif"
            font-weight="bold"
          >
            {typeIcon(item.type)} {typeLabel(item.type)}
          </text>
          <text
            x={item.x + 10}
            y={item.y + 32}
            fill="#cdd6f4"
            font-size="12"
            font-family="'Comic Neue', 'Segoe Print', 'Patrick Hand', system-ui, sans-serif"
            font-weight="bold"
          >
            {item.name.length > 18 ? item.name.slice(0, 16) + '…' : item.name}
          </text>
          {#if item.h >= 44}
            <text
              x={item.x + 10}
              y={item.y + item.h - 8}
              fill={item.color}
              font-size="10"
              font-family="'Comic Neue', 'Segoe Print', 'Patrick Hand', system-ui, sans-serif"
              opacity="0.8"
            >
              {subtitle(item)}
            </text>
          {/if}
        </g>
      {/each}

      <text x="30" y="20" fill="#6c7086" font-size="9" font-family="'Comic Neue', system-ui, sans-serif" letter-spacing="0.05em">
        SERVICES
      </text>
      {#if $currentDeployments.length > 0}
        <text x="200" y="20" fill="#6c7086" font-size="9" font-family="'Comic Neue', system-ui, sans-serif" letter-spacing="0.05em">
          DEPLOYMENTS
        </text>
      {/if}
      {#if $currentPods.length > 0}
        <text x="420" y="20" fill="#6c7086" font-size="9" font-family="'Comic Neue', system-ui, sans-serif" letter-spacing="0.05em">
          PODS
        </text>
      {/if}
      {#if $currentConfigMaps.length > 0 || $currentSecrets.length > 0}
        <text x="620" y="20" fill="#6c7086" font-size="9" font-family="'Comic Neue', system-ui, sans-serif" letter-spacing="0.05em">
          CONFIG
        </text>
      {/if}

      <text x="30" y="40" fill="#45475a" font-size="8" font-family="'Comic Neue', system-ui, sans-serif">
        ← internet
      </text>
    </svg>
  {/if}
</div>

<style>
  .sketch-view {
    height: 100%;
    background: #1e1e2e;
    overflow: auto;
    position: relative;
    padding: 8px;
    box-sizing: border-box;
  }

  .ns-badge {
    position: absolute;
    top: 8px;
    right: 8px;
    background: rgba(137, 180, 250, 0.15);
    border: 1px dashed #89b4fa;
    border-radius: 12px;
    padding: 3px 10px;
    font-size: 11px;
    color: #89b4fa;
    font-family: 'Comic Neue', 'Segoe Print', system-ui, sans-serif;
    z-index: 1;
  }

  .sketch-svg {
    width: 100%;
    height: calc(100% - 16px);
    min-height: 180px;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    gap: 8px;
    color: #6c7086;
    font-family: 'Comic Neue', 'Segoe Print', system-ui, sans-serif;
  }

  .empty-icon {
    font-size: 48px;
    opacity: 0.3;
  }

  .empty-state p {
    margin: 0;
    font-size: 14px;
  }

  .empty-hint {
    font-size: 12px !important;
    opacity: 0.6;
  }

  .sketch-node {
    transition: opacity 0.3s;
  }

  .sketch-node .node-bg {
    transition: fill 0.3s, stroke 0.3s;
  }

  .sketch-node.error .node-bg {
    animation: errorPulse 1.5s ease-in-out infinite;
  }

  .sketch-node.pending .node-bg {
    animation: pendingPulse 2s ease-in-out infinite;
  }

  @keyframes errorPulse {
    0%, 100% { fill: rgba(243, 139, 168, 0.1); }
    50% { fill: rgba(243, 139, 168, 0.25); }
  }

  @keyframes pendingPulse {
    0%, 100% { stroke-dasharray: none; opacity: 1; }
    50% { opacity: 0.6; }
  }

  .arrow-line {
    animation: dashFlow 2s linear infinite;
  }

  @keyframes dashFlow {
    to { stroke-dashoffset: -20; }
  }

</style>
