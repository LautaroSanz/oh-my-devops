<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { playerSave, setLearningMode, setClusterView } from '../lib/stores/player'
  import type { ClusterViewMode } from '../lib/stores/player'

  function onToggleLearningMode(e: Event) {
    setLearningMode((e.target as HTMLInputElement).checked)
  }

  function onChangeClusterView(e: Event) {
    setClusterView((e.target as HTMLSelectElement).value as ClusterViewMode)
  }
</script>

<div class="settings">
  <h1>Configuración</h1>

  <label class="row">
    <input
      type="checkbox"
      checked={$playerSave.settings.learningMode}
      onchange={onToggleLearningMode}
    />
    <span>Modo Aprendizaje (oculta tiempo, cantidad de comandos y puntaje)</span>
  </label>

  <label class="row">
    <span>Vista del Cluster</span>
    <select value={$playerSave.settings.clusterView} onchange={onChangeClusterView}>
      <option value="topology">🕸️ Topología (grafo de relaciones)</option>
      <option value="sketch">✏️ Sketch (visual, animada)</option>
      <option value="formal">📋 Formal (lista técnica)</option>
    </select>
  </label>

  <button class="onboarding-btn" onclick={() => setScreen('onboarding')}>
    ¿Cómo funciona esto?
  </button>

  <button class="back-btn" onclick={() => setScreen('menu')}>
    ← Volver
  </button>
</div>

<style>
  .settings {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    padding: 48px 24px;
    height: 100vh;
  }

  h1 {
    font-size: 32px;
    color: var(--text);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--text);
    font-size: 14px;
    max-width: 500px;
  }

  select {
    padding: 6px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg-surface);
    color: var(--text);
    font-size: 14px;
    cursor: pointer;
  }

  select:hover {
    border-color: var(--text-muted);
  }

  .onboarding-btn,
  .back-btn {
    padding: 10px 20px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-surface);
    color: var(--text);
    font-size: 14px;
    cursor: pointer;
  }

  .onboarding-btn:hover,
  .back-btn:hover {
    background: var(--bg-overlay);
  }
</style>
