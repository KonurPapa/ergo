import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {
  bernFileSystemPlugin,
  bernLocalModelPlugin,
  bernMemoryPlugin,
  bernModelCatalogPlugin,
  bernPtyPlugin,
} from './bridge/plugins.ts';

// https://vite.dev/config/
// The device bridge lives in bridge/plugins.ts; bridge/standalone.ts runs it without Vite for the desktop app.
export default defineConfig({
  plugins: [react(), bernFileSystemPlugin(), bernPtyPlugin(), bernMemoryPlugin(), bernLocalModelPlugin(), bernModelCatalogPlugin()],
  build: {
    sourcemap: false,
    reportCompressedSize: false,
    rollupOptions: {
      maxParallelFileOps: 2,
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/@tiptap/') || id.includes('/prosemirror-')) return 'vendor-editor';
          if (id.includes('/highlight.js/') || id.includes('/lowlight/')) return 'vendor-highlight';
          if (id.includes('/@xterm/')) return 'vendor-xterm';
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    // Agent run files (.bern/runs/…) change constantly during a task run; never reload the app for them.
    watch: { ignored: ['**/.bern/**', '**/bern-home/**'] },
  },
});
