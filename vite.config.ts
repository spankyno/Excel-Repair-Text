import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        'acerca-de': resolve(import.meta.dirname, 'acerca-de/index.html'),
        privacidad: resolve(import.meta.dirname, 'privacidad/index.html'),
        licencia: resolve(import.meta.dirname, 'licencia/index.html'),
      },
    },
  },
});
