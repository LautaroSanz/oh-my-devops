<script lang="ts">
  import '../app.css'
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { registerAllLevels } from '../levels'
  import { loadFromFile, playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'
  import type { Snippet } from 'svelte'

  registerAllLevels()

  let { children }: { children: Snippet } = $props()

  onMount(() => {
    loadFromFile()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })
</script>

{@render children()}
