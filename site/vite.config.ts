/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { textEdits } from './vite-text-edits.ts'

// The v2 launch site (docs/v2/review-and-brief.md §0b). Static: no API; its data is exported from v1 once
// (scripts/export_v1_data.py). Port 5190 keeps clear of the workbenches (5180, 5181) and the other project (5173-4).
// The one endpoint is the dev server's, for its text editor's Save (vite-text-edits.ts; README, Editing text on localhost).
export default defineConfig({
  plugins: [react(), textEdits()],
  server: { port: Number(process.env.SITE_PORT ?? 5190), strictPort: true },
  preview: { port: 5191 },
  // the one large chunk is three.js with the mannequins (about 160 kB gzipped), shared by every page that draws
  build: { chunkSizeWarningLimit: 700 },
  // site/attic/ keeps retired code as it was, untested (its README says why)
  test: { exclude: ['**/node_modules/**', 'attic/**'] },
})
