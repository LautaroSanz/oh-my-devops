<script lang="ts">
  import '../app.css'
  import { onMount } from 'svelte'
  import { registerAllLevels } from '../levels'
  import { loadFromStorage } from '../lib/stores/player'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  onMount(() => {
    loadFromStorage()
  })

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
