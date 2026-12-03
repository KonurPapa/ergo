import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {
  ergoFileSystemPlugin,
  ergoLocalModelPlugin,
  ergoMemoryPlugin,
  ergoModelCatalogPlugin,
  ergoPtyPlugin,
} from './bridge/plugins.ts';

// https://vite.dev/config/
// The device bridge lives in bridge/plugins.ts; bridge/standalone.ts runs it without Vite for the desktop app.
export default defineConfig({
  plugins: [react(), ergoFileSystemPlugin(), ergoPtyPlugin(), ergoMemoryPlugin(), ergoLocalModelPlugin(), ergoModelCatalogPlugin()],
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
    // Agent run files (.ergo/runs/…) change constantly during a task run; never reload the app for them.
    watch: { ignored: ['**/.ergo/**', '**/ergo-home/**'] },
  },
});
