import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The workbench API: `uv run ke dev` starts it with this server in one window (ADR 0113), or `uv run ke serve`
// alone (http://127.0.0.1:8000).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  // three.js (~570 kB minified) is the largest chunk; it loads on demand, only once a seed has a participant
  // type (the mannequins), so the page itself stays small
  build: { chunkSizeWarningLimit: 700 },
})
