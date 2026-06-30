<script lang="ts">
  import { gameState } from '../lib/stores/game'
  import { loadFromFile } from '../lib/stores/player'
  import Menu from '../screens/Menu.svelte'
  import Game from '../screens/Game.svelte'
  import { onMount } from 'svelte'

  onMount(() => {
    loadFromFile()
  })
</script>

{#if $gameState.screen === 'menu'}
  <Menu />
{:else if $gameState.screen === 'game' || $gameState.screen === 'sandbox'}
  <Game />
{:else}
  <Menu />
{/if}
