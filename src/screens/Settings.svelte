<script lang="ts">
  import { setScreen } from '../lib/stores/game'
  import { playerSave, setLearningMode } from '../lib/stores/player'

  function onToggleLearningMode(e: Event) {
    setLearningMode((e.target as HTMLInputElement).checked)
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
    max-width: 400px;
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
