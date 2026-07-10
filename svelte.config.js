// Fully static, fully prerendered — every route is known at build time from
// roadmap.ts, so there's no need for adapter-static's SPA fallback mode
// (unlike the sibling oh-my-kube project, which is a Tauri desktop app with
// no Node server and uses fallback: 'index.html' for that reason).
import adapter from '@sveltejs/adapter-static'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({
      pages: 'build',
      assets: 'build',
      fallback: undefined,
      strict: true,
    }),
  },
}

export default config
