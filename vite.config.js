import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { proxy: { '/api': 'http://127.0.0.1:4201' } },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0, rolldownOptions: { input: { main: 'index.html', studio: 'model-studio.html' } } },
});
