import { defineConfig } from 'vite';

// Relative base so the build works from any path, including
// https://alexoviedo.github.io/yule-cat/ on GitHub Pages.
export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173
  },
  build: {
    target: 'es2020',
    sourcemap: true,
    chunkSizeWarningLimit: 2000
  }
});
