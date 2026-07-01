<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
  import ClusterView from '../components/ClusterView.svelte'
  import LevelInfo from '../components/LevelInfo.svelte'
  import ConceptModal from '../components/ConceptModal.svelte'
  import { gameState, setScreen } from '../lib/stores/game'
  import { playerSave, markConceptsSeen } from '../lib/stores/player'
  import { CONCEPTS, FIRST_LEVEL_FOR_CONCEPT, type ConceptEntry } from '../lib/content/concepts'

  let pendingConcepts: ConceptEntry[] = $state([])
  let lastCheckedLevelId: string | null = null

  $effect(() => {
    const level = $gameState.currentLevel
    if (!level || level.id === lastCheckedLevelId) return
    lastCheckedLevelId = level.id

    const seen = $playerSave.seenConcepts
    pendingConcepts = Object.values(CONCEPTS).filter(
      (c) => FIRST_LEVEL_FOR_CONCEPT[c.id] === level.id && !seen.includes(c.id),
    )
  })

  function onDismissConcepts(ids: string[]) {
    markConceptsSeen(ids)
    pendingConcepts = []
  }
</script>

<div class="game-layout">
  <header>
    <button class="back" onclick={() => setScreen('menu')}>← Back</button>
    <span class="title">oh-my-kube</span>
  </header>

  <div class="main-area">
    <div class="panel cluster-panel">
      <ClusterView />
    </div>
    <div class="panel level-panel">
      {#if $gameState.screen === 'game'}
        <LevelInfo />
      {/if}
    </div>
  </div>

  <div class="terminal-area">
    <Terminal />
  </div>
</div>

{#if pendingConcepts.length > 0}
  <ConceptModal concepts={pendingConcepts} onDismiss={onDismissConcepts} />
{/if}

<style>
  .game-layout {
    display: grid;
    grid-template-rows: 40px 1fr 250px;
    height: 100vh;
    width: 100vw;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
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
  }

  .panel {
    border: 1px solid var(--border);
    overflow-y: auto;
  }

  .cluster-panel { border-right: none; }

  .terminal-area {
    border-top: 1px solid var(--border);
  }
</style>
