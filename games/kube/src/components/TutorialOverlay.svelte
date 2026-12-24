<script lang="ts">
  import type { TutorialStep } from '../lib/content/tutorials'
  import { gameState } from '../lib/stores/game'

  interface Props {
    steps: TutorialStep[]
    onComplete: () => void
    onTypeCommand?: (command: string) => void
  }

  let { steps, onComplete, onTypeCommand }: Props = $props()

  let currentIndex = $state(0)
  let step = $derived(steps[currentIndex])

  $effect(() => {
    if (!step) return
    if (step.waitFor === 'objective-0' && $gameState.objectiveResults[0]) advance()
    if (step.waitFor === 'objective-1' && $gameState.objectiveResults[1]) advance()
    if (step.waitFor === 'objective-all' && $gameState.objectiveResults.every(Boolean)) advance()
  })

  let commandCountBaseline = $state($gameState.commandCount)

  $effect(() => {
    if (
      step?.waitFor === 'command' &&
      $gameState.commandCount > commandCountBaseline
    ) {
      const timer = setTimeout(() => advance(), 800)
      return () => clearTimeout(timer)
    }
  })

  function advance() {
    commandCountBaseline = $gameState.commandCount
    if (currentIndex < steps.length - 1) {
      currentIndex++
    } else {
      onComplete()
    }
  }

  function handleDismiss() {
    if (step?.waitFor === 'dismiss') {
      advance()
    }
  }

  function handleTypeCommand() {
    if (step?.command && onTypeCommand) {
      onTypeCommand(step.command)
    }
  }

  function skipTutorial() {
    onComplete()
  }

  const positionClass = $derived(
    step?.target === 'terminal'
      ? 'position-above-terminal'
      : step?.target === 'cluster'
        ? 'position-left'
        : step?.target === 'objectives' || step?.target === 'hints' || step?.target === 'files'
          ? 'position-right'
          : 'position-center',
  )
</script>

{#if step}
  <div class="tutorial-backdrop" class:transparent={step.target !== 'general'}>
    <div class="tutorial-bubble {positionClass}">
      <div class="step-indicator">
        {currentIndex + 1} / {steps.length}
        <button class="skip" onclick={skipTutorial}>Saltar tutorial</button>
      </div>

      <h3>{step.title}</h3>
      <p>{step.body}</p>

      {#if step.command}
        <div class="command-box">
          <code>{step.command}</code>
          {#if onTypeCommand}
            <button class="type-btn" onclick={handleTypeCommand}>
              Escribirlo por mí ↵
            </button>
          {/if}
        </div>
      {/if}

      <div class="actions">
        {#if step.waitFor === 'dismiss'}
          <button class="continue-btn" onclick={handleDismiss}>
            Continuar →
          </button>
        {:else if step.waitFor === 'command' || step.waitFor?.startsWith('objective')}
          <span class="waiting">Esperando que ejecutes el comando...</span>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .tutorial-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.5);
    pointer-events: auto;
  }

  .tutorial-backdrop.transparent {
    background: rgba(0, 0, 0, 0.25);
    pointer-events: none;
  }

  .tutorial-bubble {
    position: absolute;
    max-width: 440px;
    padding: 20px;
    background: #1e1e2e;
    border: 2px solid #89b4fa;
    border-radius: 12px;
    color: #cdd6f4;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
    pointer-events: auto;
    animation: fadeIn 0.2s ease-out;
  }

  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .position-center {
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  .position-above-terminal {
    bottom: 270px;
    left: 50%;
    transform: translateX(-50%);
  }

  .position-left {
    top: 50%;
    left: 24px;
    transform: translateY(-50%);
    max-width: 380px;
  }

  .position-right {
    top: 50%;
    right: 24px;
    transform: translateY(-50%);
    max-width: 380px;
  }

  .step-indicator {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: #6c7086;
    margin-bottom: 8px;
    font-family: 'JetBrains Mono', monospace;
  }

  .skip {
    background: none;
    border: none;
    color: #6c7086;
    cursor: pointer;
    font-size: 11px;
    text-decoration: underline;
    padding: 0;
  }

  .skip:hover {
    color: #a6adc8;
  }

  h3 {
    margin: 0 0 8px;
    font-size: 16px;
    color: #89b4fa;
  }

  p {
    margin: 0 0 12px;
    font-size: 13px;
    line-height: 1.6;
    color: #a6adc8;
  }

  .command-box {
    background: #11111b;
    border: 1px solid #313244;
    border-radius: 8px;
    padding: 10px 12px;
    margin-bottom: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  code {
    font-family: 'JetBrains Mono', monospace;
    font-size: 13px;
    color: #a6e3a1;
  }

  .type-btn {
    background: #313244;
    border: 1px solid #45475a;
    color: #cdd6f4;
    padding: 4px 10px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 11px;
    white-space: nowrap;
    transition: background 0.15s;
  }

  .type-btn:hover {
    background: #45475a;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
  }

  .continue-btn {
    padding: 8px 20px;
    border-radius: 8px;
    border: 1px solid #89b4fa;
    background: rgba(137, 180, 250, 0.1);
    color: #89b4fa;
    cursor: pointer;
    font-size: 13px;
    transition: background 0.15s;
  }

  .continue-btn:hover {
    background: rgba(137, 180, 250, 0.2);
  }

  .waiting {
    font-size: 12px;
    color: #f9e2af;
    font-style: italic;
    animation: pulse 2s ease-in-out infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 0.6; }
    50% { opacity: 1; }
  }
</style>
