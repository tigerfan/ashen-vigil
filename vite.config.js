import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the production bundle works from GitHub Pages sub-paths too.
  base: './',
  server: { host: '127.0.0.1', port: 5174, strictPort: false },
  preview: { host: '127.0.0.1', port: 4180, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    sourcemap: false,
  },
});
