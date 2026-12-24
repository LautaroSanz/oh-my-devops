<script lang="ts">
  interface Props {
    onDismiss: () => void
  }

  let { onDismiss }: Props = $props()
</script>

<div class="overlay">
  <div class="card">
    <div class="icon">💻</div>
    <h2>Bienvenido a la terminal</h2>
    <p>
      Este juego simula una shell real de Linux. Vas a escribir comandos de verdad
      (<code>ls</code>, <code>cd</code>, <code>cat</code>, <code>chmod</code>, <code>ps</code>,
      <code>kill</code>, <code>export</code>, <code>grep</code>, <code>find</code>, <code>ln</code>,
      <code>echo</code>) en la terminal de abajo para resolver cada nivel — incluso podés combinarlos
      con <code>|</code> y redirigir su salida a un archivo con <code>&gt;</code> / <code>&gt;&gt;</code>.
    </p>
    <ul class="tips">
      <li>
        Los comandos que sólo cambian estado (<code>cd</code>, <code>chmod</code>, <code>kill</code>,
        <code>export</code>) no imprimen nada si salen bien — es el comportamiento real de bash.
      </li>
      <li>Usá el botón de pistas si te trabás; cada pista que pedís resta una estrella posible.</li>
      <li>Los niveles "challenges" se destraban cuando completás los 4 básicos.</li>
      <li>Los niveles "advanced" se destraban cuando completás los 4 "challenges".</li>
    </ul>
    <button onclick={onDismiss}>Entendido, ¡a jugar! →</button>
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
    z-index: 10;
  }

  .card {
    max-width: 480px;
    width: calc(100% - 32px);
    padding: 32px;
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    text-align: center;
  }

  .icon { font-size: 40px; margin-bottom: 8px; }

  h2 { margin-bottom: 12px; }

  p { color: var(--text-muted); margin-bottom: 16px; line-height: 1.5; }

  code {
    background: var(--bg-overlay);
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 0.9em;
  }

  .tips {
    text-align: left;
    list-style: disc;
    padding-left: 20px;
    color: var(--text-muted);
    font-size: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 24px;
  }

  button {
    background: var(--blue);
    border: none;
    border-radius: 6px;
    color: var(--bg);
    padding: 10px 20px;
    font-weight: bold;
    cursor: pointer;
  }
</style>
