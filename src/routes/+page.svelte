<!-- src/routes/+page.svelte -->
<script lang="ts">
  import Hero from '$lib/components/Hero.svelte'
  import RoadmapSketch from '$lib/components/RoadmapSketch.svelte'
</script>

<main>
  <Hero />

  <section id="roadmap" aria-labelledby="roadmap-heading" class="roadmap-section">
    <h2 id="roadmap-heading">Los diez simuladores</h2>
    <RoadmapSketch />
  </section>
</main>

<style>
  .roadmap-section {
    max-width: 640px;
    margin: 0 auto;
    padding: 32px 24px 96px;
  }

  .roadmap-section h2 {
    font-family: var(--font-hand);
    text-align: center;
    font-size: 28px;
    margin-bottom: 40px;
  }
</style>
