import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
  // Lets .svelte files be imported and compiled directly in test files (needed for the
  // component-level test in src/screens/LevelSelect.test.ts). Scoped to this file only --
  // vite.config.js (used by `vite dev`/`vite build`/`vite preview`) is untouched.
  plugins: [svelte()],
  test: {
    include: ['src/**/*.test.ts'],
  },
  // Svelte 5 ships separate browser (DOM-producing) and server (SSR) entry points. Without this,
  // Vitest's Node-hosted resolution would pick the server entry even under a jsdom environment,
  // and `mount()` would not produce real DOM nodes.
  resolve: {
    conditions: ['browser'],
  },
})
