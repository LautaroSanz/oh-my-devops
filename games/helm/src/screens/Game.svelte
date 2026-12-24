<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import HelmPanel from '../components/HelmPanel.svelte'
  import LevelInfo from '../components/LevelInfo.svelte'
  import ResizeHandle from '../components/ResizeHandle.svelte'
  import { gameState, setScreen } from '../lib/stores/game'

  let terminalHeight = $state(250)
  const MIN_TERMINAL = 100
  const MAX_TERMINAL_RATIO = 0.7

  function onTerminalResize(delta: number) {
    const maxH = window.innerHeight * MAX_TERMINAL_RATIO
    terminalHeight = Math.max(MIN_TERMINAL, Math.min(maxH, terminalHeight + delta))
  }
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('select')}>← Niveles</button>
    <span class="title">{$gameState.currentLevel?.title ?? ''}</span>
  </header>

  <div class="main-area">
    <div class="panel helm-panel-slot">
      <HelmPanel />
    </div>
    <div class="panel level-panel">
      <LevelInfo />
    </div>
  </div>

  <ResizeHandle onResize={onTerminalResize} />
  <div class="terminal-area" style="height: {terminalHeight}px">
    <Terminal />
  </div>
</div>

<style>
  .game-layout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    height: 40px;
    flex-shrink: 0;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
  }

  .back {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 14px;
  }

  .back:hover { color: var(--text); }

  .title { font-weight: bold; font-size: 16px; }

  .main-area {
    display: grid;
    grid-template-columns: 1.35fr 1fr;
    overflow: hidden;
    flex: 1;
    min-height: 0;
  }

  .panel {
    border: 1px solid var(--border);
    min-width: 0;
    overflow: hidden;
  }

  /* El panel de topología maneja su propio scroll interno; el de nivel scrollea entero. */
  .helm-panel-slot { border-right: none; }

  .level-panel { overflow-y: auto; }

  .terminal-area {
    flex-shrink: 0;
  }

  /* En pantallas angostas los dos paneles no caben lado a lado: se apilan y el
     de topología conserva alto propio para que el SVG siga siendo legible. */
  @media (max-width: 900px) {
    .main-area {
      grid-template-columns: 1fr;
      grid-template-rows: minmax(240px, 1fr) auto;
      overflow-y: auto;
    }

    .helm-panel-slot { border-right: 1px solid var(--border); border-bottom: none; }
  }
</style>
