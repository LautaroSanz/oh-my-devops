<script lang="ts">
  import { gameState, setScreen } from '../lib/stores/game'
  import { loadFromFile, playerSave } from '../lib/stores/player'
  import { get } from 'svelte/store'
  import Menu from '../screens/Menu.svelte'
  import Game from '../screens/Game.svelte'
  import Sandbox from '../screens/Sandbox.svelte'
  import Achievements from '../components/Achievements.svelte'
  import Onboarding from '../screens/Onboarding.svelte'
  import Settings from '../screens/Settings.svelte'
  import { onMount } from 'svelte'

  onMount(async () => {
    await loadFromFile()
    if (!get(playerSave).hasSeenOnboarding) {
      setScreen('onboarding')
    }
  })
</script>

{#if $gameState.screen === 'menu'}
  <Menu />
{:else if $gameState.screen === 'game'}
  <Game />
{:else if $gameState.screen === 'sandbox'}
  <Sandbox />
{:else if $gameState.screen === 'achievements'}
  <Achievements />
{:else if $gameState.screen === 'settings'}
  <Settings />
{:else if $gameState.screen === 'onboarding'}
  <Onboarding />
{:else}
  <Menu />
{/if}
