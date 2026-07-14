<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import ClusterPanel from '../components/ClusterPanel.svelte'
  import LevelInfo from '../components/LevelInfo.svelte'
  import ConceptModal from '../components/ConceptModal.svelte'
  import TutorialOverlay from '../components/TutorialOverlay.svelte'
  import ResizeHandle from '../components/ResizeHandle.svelte'
  import { gameState, setScreen } from '../lib/stores/game'
  import { playerSave, markConceptsSeen, markTutorialSeen } from '../lib/stores/player'
  import { CONCEPTS, FIRST_LEVEL_FOR_CONCEPT, type ConceptEntry } from '../lib/content/concepts'
  import { LEVEL_TUTORIALS } from '../lib/content/tutorials'

  let pendingConcepts: ConceptEntry[] = $state([])
  let lastCheckedLevelId: string | null = null
  let showTutorial = $state(false)
  let tutorialSteps = $derived(
    $gameState.currentLevel ? LEVEL_TUTORIALS[$gameState.currentLevel.id] ?? [] : [],
  )

  let terminalRef: Terminal | undefined = $state()
  let terminalHeight = $state(250)
  const MIN_TERMINAL = 100
  const MAX_TERMINAL_RATIO = 0.7

  function onTerminalResize(delta: number) {
    const maxH = window.innerHeight * MAX_TERMINAL_RATIO
    terminalHeight = Math.max(MIN_TERMINAL, Math.min(maxH, terminalHeight + delta))
  }

  $effect(() => {
    const level = $gameState.currentLevel
    if (!level || level.id === lastCheckedLevelId) return
    lastCheckedLevelId = level.id

    const seen = $playerSave.seenConcepts
    pendingConcepts = Object.values(CONCEPTS).filter(
      (c) => FIRST_LEVEL_FOR_CONCEPT[c.id] === level.id && !seen.includes(c.id),
    )

    const hasTutorial = LEVEL_TUTORIALS[level.id] !== undefined
    const alreadySeen = $playerSave.seenTutorials.includes(level.id)
    showTutorial = hasTutorial && !alreadySeen
  })

  function onDismissConcepts(ids: string[]) {
    markConceptsSeen(ids)
    pendingConcepts = []
  }

  function onTutorialComplete() {
    const levelId = $gameState.currentLevel?.id
    if (levelId) markTutorialSeen(levelId)
    showTutorial = false
  }

  function onTypeCommand(command: string) {
    terminalRef?.typeCommand(command)
  }
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('menu')}>← Back</button>
    <span class="title">oh-my-kube</span>
  </header>

  <div class="main-area">
    <div class="panel cluster-panel">
      <ClusterPanel />
    </div>
    <div class="panel level-panel">
      {#if $gameState.screen === 'game'}
        <LevelInfo {onTypeCommand} />
      {/if}
    </div>
  </div>

  <ResizeHandle onResize={onTerminalResize} />
  <div class="terminal-area" style="height: {terminalHeight}px">
    <Terminal bind:this={terminalRef} />
  </div>
</div>

{#if pendingConcepts.length > 0}
  <ConceptModal concepts={pendingConcepts} onDismiss={onDismissConcepts} />
{:else if showTutorial && tutorialSteps.length > 0}
  <TutorialOverlay
    steps={tutorialSteps}
    onComplete={onTutorialComplete}
    {onTypeCommand}
  />
{/if}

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
    grid-template-columns: 1fr 1fr;
    overflow: hidden;
    flex: 1;
    min-height: 0;
  }

  .panel {
    border: 1px solid var(--border);
    overflow-y: auto;
  }

  .cluster-panel { border-right: none; }

  .terminal-area {
    flex-shrink: 0;
  }
</style>
