import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath, URL } from 'node:url';

// Builds one self-contained HTML file (dist-single/labeling-hub.html) that works from file://.
export default defineConfig({
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __SINGLE_FILE__: 'true', __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
  plugins: [
    react(),
    viteSingleFile({ removeViteModuleLoader: true }),
    {
      name: 'rename-single-output',
      enforce: 'post',
      generateBundle(_opts, bundle) {
        const html = bundle['index.html'];
        if (html) html.fileName = 'labeling-hub.html';
      },
    },
  ],
  publicDir: false,
  build: {
    outDir: 'dist-single',
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 10_000,
    cssCodeSplit: false,
  },
});
