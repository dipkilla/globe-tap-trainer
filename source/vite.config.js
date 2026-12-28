import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The built site goes to the repo root, which is what GitHub Pages serves.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: '..', emptyOutDir: false, assetsDir: 'assets', chunkSizeWarningLimit: 900 },
});
