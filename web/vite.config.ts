import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The workbench API runs separately: `uv run ke serve` (http://127.0.0.1:8000).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
