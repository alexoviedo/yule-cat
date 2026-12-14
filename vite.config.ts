import { defineConfig } from 'vite';

// Relative base so the build works from any path, including
// https://<user>.github.io/yule-cat/ on GitHub Pages.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  server: { host: true },
});
