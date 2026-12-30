import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          net: ['colyseus.js']
        }
      }
    }
  },
  server: {
    port: 5290,
    strictPort: true,
    host: '127.0.0.1',
    fs: {
      allow: ['..']
    }
  }
});
