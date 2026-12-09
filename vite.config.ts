import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: {
    // Keep input-switch-polyfill unbundled in dev so its internal relative CSS resolve never 404s
    exclude: ['input-switch-polyfill'],
  },
});
