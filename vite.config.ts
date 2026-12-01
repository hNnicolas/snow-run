import { defineConfig } from 'vite';

// Publié sur GitHub Pages sous /snow-run/ ; en local, servi à la racine.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/snow-run/' : '/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
}));
