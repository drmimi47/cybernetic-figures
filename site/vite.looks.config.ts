import { defineConfig } from 'vite'

/** The mannequin studies (src/looks) as one script and one stylesheet, for a single-file page
 *  (`node looks/inline.mjs <out.html>` assembles it). Not part of the site's build. */
export default defineConfig({
  build: {
    outDir: 'dist-looks',
    emptyOutDir: true,
    lib: {
      entry: 'src/looks/main.ts',
      formats: ['iife'],
      name: 'MannequinStudies',
      fileName: () => 'looks.js',
      cssFileName: 'looks',
    },
    chunkSizeWarningLimit: 1200,
  },
})
