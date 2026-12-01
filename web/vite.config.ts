import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The workbench API: `uv run ke dev` starts it with this server in one window (ADR 0113), or `uv run ke serve`
// alone (http://127.0.0.1:8000). KE_UI_PORT / KE_API_PORT move both, for a second workbench beside the first
// (defaults 5173 / 8000).
const uiPort = Number(process.env.KE_UI_PORT) || 5173
const apiPort = Number(process.env.KE_API_PORT) || 8000

export default defineConfig({
  plugins: [react()],
  server: {
    port: uiPort,
    strictPort: !!process.env.KE_UI_PORT,
    proxy: { '/api': `http://127.0.0.1:${apiPort}` },
  },
  // three.js (~570 kB minified) is the largest chunk; it loads on demand, only once a seed has a participant
  // type (the mannequins), so the page itself stays small
  build: { chunkSizeWarningLimit: 700 },
})
