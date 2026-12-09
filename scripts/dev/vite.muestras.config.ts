// Compila el banco de muestras de impresión (scripts/dev/impresion_muestras.html) a una carpeta
// estática temporal para imprimirlo con Chrome headless:  npx vite build --config scripts/dev/vite.muestras.config.ts
import { defineConfig } from 'vite';
import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: path.resolve(__dirname, '../..'),
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, '../../src') } },
  build: {
    outDir: path.resolve(__dirname, '../../.tmp_muestras'),
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(__dirname, 'impresion_muestras.html') },
  },
});
