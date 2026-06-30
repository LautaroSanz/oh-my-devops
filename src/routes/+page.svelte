<script lang="ts">
  import Terminal from '../components/Terminal.svelte'
</script>

<main>
  <div class="terminal-wrapper">
    <Terminal />
  </div>
</main>

<style>
  main {
    height: 100vh;
    display: flex;
    margin: 0;
    padding: 0;
  }

  .terminal-wrapper {
    flex: 1;
    min-height: 0;
  }
</style>
