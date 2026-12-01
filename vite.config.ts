import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/snow-run/' : '/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
}));
