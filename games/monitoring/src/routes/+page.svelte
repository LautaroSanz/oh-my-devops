<script lang="ts">
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { gameState, setScreen } from '../lib/stores/game'
  import { playerSave, loadProgress } from '../lib/stores/player'
  import LevelSelect from '../screens/LevelSelect.svelte'
  import Game from '../screens/Game.svelte'
  import Onboarding from '../screens/Onboarding.svelte'

  onMount(() => {
    loadProgress()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })
</script>

{#if $gameState.screen === 'game'}
  <Game />
{:else if $gameState.screen === 'onboarding'}
  <Onboarding />
{:else}
  <LevelSelect />
{/if}
