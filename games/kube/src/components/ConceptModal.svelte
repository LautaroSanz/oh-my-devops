<script lang="ts">
  import type { ConceptEntry } from '../lib/content/concepts'

  interface Props {
    concepts: ConceptEntry[]
    onDismiss: (ids: string[]) => void
  }

  let { concepts, onDismiss }: Props = $props()
  let index = $state(0)

  function next() {
    if (index < concepts.length - 1) {
      index += 1
    } else {
      onDismiss(concepts.map((c) => c.id))
    }
  }
</script>

<div class="overlay">
  <div class="modal">
    <div class="concept-title">{concepts[index].title}</div>
    <p class="concept-text">{concepts[index].explanation}</p>
    <button class="dismiss-btn" onclick={next}>
      {index < concepts.length - 1 ? 'Siguiente →' : 'Entendido'}
    </button>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 100;
  }

  .modal {
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 24px;
    max-width: 420px;
    text-align: center;
  }

  .concept-title {
    font-size: 20px;
    font-weight: 700;
    color: var(--blue);
    margin-bottom: 12px;
  }

  .concept-text {
    color: var(--text);
    line-height: 1.6;
    margin: 0 0 20px;
  }

  .dismiss-btn {
    padding: 10px 24px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-overlay);
    color: var(--text);
    cursor: pointer;
    font-size: 14px;
  }

  .dismiss-btn:hover {
    background: var(--border);
  }
</style>
