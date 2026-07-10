<script lang="ts">
  import '../app.css'
  import { page } from '$app/state'
  import type { Snippet } from 'svelte'

  interface Props {
    children: Snippet
  }

  let { children }: Props = $props()

  const title = $derived(
    (page.data as { title?: string }).title ?? 'oh-my-devops — De cero a DevOps, jugando',
  )
  const description = $derived(
    (page.data as { description?: string }).description ??
      'Un ecosistema de simuladores interactivos para aprender el camino completo de DevOps.',
  )
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
</svelte:head>

{@render children()}
