import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: `npm run dev` (port 5173) proxies the API to the local server started with
// FKM_DEV_ORIGIN=http://localhost:5173 node server.mjs --no-open
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:47700', changeOrigin: true },
      '/files': { target: 'http://127.0.0.1:47700', changeOrigin: true },
    },
  },
});
