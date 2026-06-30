<script lang="ts">
  import { gameState } from '../lib/stores/game'
  import { loadFromFile } from '../lib/stores/player'
  import Menu from '../screens/Menu.svelte'
  import Game from '../screens/Game.svelte'
  import Sandbox from '../screens/Sandbox.svelte'
  import Achievements from '../components/Achievements.svelte'
  import { onMount } from 'svelte'

  onMount(() => {
    loadFromFile()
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
{:else}
  <Menu />
{/if}
