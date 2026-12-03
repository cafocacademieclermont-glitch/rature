import path from 'node:path';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: '.',
  base: '/rature/',
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  plugins: [tailwindcss()],
  publicDir: false,
  worker: { format: 'es' },
  build: {
    target: 'esnext',
    outDir: 'build/demo',
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(__dirname, 'demo/index.html') },
  },
});
