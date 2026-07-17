<script lang="ts">
  import '../app.css'
  import { get } from 'svelte/store'
  import { registerAllLevels } from '../levels'
  import { loadPlayerSave, playerSave } from '../lib/stores/player'
  import { setScreen } from '../lib/stores/game'
  import type { Snippet } from 'svelte'

  registerAllLevels()
  loadPlayerSave()
  if (!get(playerSave).hasSeenOnboarding) {
    setScreen('onboarding')
  }

  let { children }: { children: Snippet } = $props()
</script>

{@render children()}
