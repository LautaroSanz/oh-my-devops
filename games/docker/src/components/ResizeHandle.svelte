<script lang="ts">
  interface Props {
    onResize: (deltaY: number) => void
  }

  let { onResize }: Props = $props()

  let dragging = $state(false)
  let startY = 0

  function onPointerDown(e: PointerEvent) {
    dragging = true
    startY = e.clientY
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: PointerEvent) {
    if (!dragging) return
    const delta = startY - e.clientY
    startY = e.clientY
    onResize(delta)
  }

  function onPointerUp() {
    dragging = false
  }
</script>

<div
  class="resize-handle"
  class:active={dragging}
  role="separator"
  aria-orientation="horizontal"
  aria-label="Redimensionar la terminal"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
>
  <div class="grip"></div>
</div>

<style>
  .resize-handle {
    height: 6px;
    cursor: row-resize;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--bg-surface);
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    user-select: none;
    touch-action: none;
    flex-shrink: 0;
    transition: background 0.1s;
  }

  .resize-handle:hover,
  .resize-handle.active {
    background: var(--bg-overlay);
  }

  .grip {
    width: 40px;
    height: 2px;
    border-radius: 1px;
    background: var(--border);
    transition: background 0.1s;
  }

  .resize-handle:hover .grip,
  .resize-handle.active .grip {
    background: var(--text-muted);
  }
</style>
