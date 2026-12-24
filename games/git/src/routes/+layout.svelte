<script lang="ts">
  import '../app.css'
  import { registerAllLevels } from '../levels'
  import { loadFromStorage } from '../lib/stores/player'
  import type { Snippet } from 'svelte'

  registerAllLevels()
  loadFromStorage()

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
