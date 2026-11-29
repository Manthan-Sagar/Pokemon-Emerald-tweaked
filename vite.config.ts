import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = id.replace(/\\/g, '/');
          if (!path.includes('/src/')) return undefined;
          if (path.includes('/src/audio/')) return 'audio';
          if (path.includes('/src/render/')) return 'render';
          if (path.includes('/src/data/')) return 'data';
          if (path.includes('/src/world/')) return 'world';
          if (path.includes('/src/engine/')) return 'engine';
          if (path.includes('/src/ui/')) return 'ui';
          return undefined;
        },
      },
    },
  },
});
