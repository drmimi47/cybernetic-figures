// Assemble the mannequin studies into one self-contained HTML fragment (the page, its styles and its script inline;
// only the fonts load from Google Fonts). Run after `npx vite build -c vite.looks.config.ts`:
//   node looks/inline.mjs <out.html>
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const out = process.argv[2]
if (!out) {
  console.error('usage: node looks/inline.mjs <out.html>')
  process.exit(1)
}
const js = readFileSync(resolve('dist-looks/looks.js'), 'utf8').replace(/<\/script/gi, '<\\/script')
const css = readFileSync(resolve('dist-looks/looks.css'), 'utf8').replace(/<\/style/gi, '<\\/style')

const html = `<meta charset="utf-8">
<title>Mannequin studies</title>
<meta name="description" content="Five ways to draw the figures of Cybernetic Figures, live on the site's own rig and poses: today's clay, Porcelain after MotionBricks, Shell after Unreal's mannequin, Ink and Contour.">
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=Geist+Mono:wght@400..600&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet">
<style>
html, body { margin: 0; background: #f3f1ec; color: #141416; }
${css}
</style>
<div id="looks"></div>
<noscript><p style="padding:24px;font-family:system-ui">The mannequin studies draw their figures with WebGL and need JavaScript.</p></noscript>
<script>
${js}
</script>
`
writeFileSync(out, html)
console.log(`wrote ${out} (${(Buffer.byteLength(html) / 1024).toFixed(0)} kB)`)
