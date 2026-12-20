import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { guardMonacoDiffVersions } from './scripts/monaco-diff-guard.mjs';
export default defineConfig({
  root: fileURLToPath(new URL('./src/web', import.meta.url)),
  publicDir: false,
  plugins: [guardMonacoDiffVersions(), react()],
  optimizeDeps: { exclude: ['monaco-editor'] },
  resolve: {
    alias: [
      {
        // Monaco also vendors DOMPurify; use the patched dependency in dev and production.
        find: './dompurify/dompurify.js',
        replacement: fileURLToPath(
          new URL('./node_modules/dompurify/dist/purify.es.mjs', import.meta.url),
        ),
      },
    ],
  },
  build: { outDir: '../../dist/web', emptyOutDir: true, target: 'es2022', sourcemap: false },
});
