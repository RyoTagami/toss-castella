import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages のサブパス (/toss-castella/) でも動くように相対パスにする
  base: './',
  build: { chunkSizeWarningLimit: 900 },
});
