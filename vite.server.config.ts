import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
export default defineConfig({
  publicDir: false,
  build: {
    ssr: fileURLToPath(new URL('./src/server/main.ts', import.meta.url)),
    outDir: 'dist/server',
    emptyOutDir: true,
    target: 'node22',
    sourcemap: false,
    rollupOptions: {
      output: { entryFileNames: 'main.mjs', chunkFileNames: 'chunks/[name]-[hash].mjs' },
    },
  },
  ssr: { noExternal: true },
});
