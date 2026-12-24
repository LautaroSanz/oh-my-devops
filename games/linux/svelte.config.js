// SPA mode: the whole game runs client-side with an internal screen
// state-machine (no server, no per-route pages) — same pattern as the
// sibling oh-my-kube/oh-my-docker/oh-my-pipeline/oh-my-iac/oh-my-helm projects, minus Tauri.
import adapter from '@sveltejs/adapter-static'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // monorepo: el build unificado sirve cada juego en /<juego> (BASE_PATH); suelto queda en la raíz
    paths: { base: process.env.BASE_PATH ?? '' },
    adapter: adapter({
      fallback: 'index.html',
    }),
  },
}

export default config
