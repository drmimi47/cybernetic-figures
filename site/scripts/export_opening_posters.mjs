/** The opening's posters (src/story/Opening.tsx): its first frame as a still, shown under the title the moment the page
 *  draws, until the live stage is built and fades in over it. Nothing is drawn here: each is a screenshot of the
 *  opening's own canvas, frozen at its first state, the title, the brief's box and the nav hidden.
 *
 *      node site/scripts/export_opening_posters.mjs     (with the site's dev server running: cd site && npm run dev)
 *
 *  Options: --site <url> (the dev server, http://127.0.0.1:5190), --chrome <chrome.exe> (else $CHROME or the usual
 *  place), --quality <0..100> (WebP, 72), --only <id,id> (some posters only).
 *
 *  Four posters: `load-wide`, `load-square` and `load-tall`, the clinic as the page loads (script.ts `OPENING_LOAD`: its
 *  plain drawing straight down on the central hall, a beat before the brief is sent), for a screen wider than 3:5, one
 *  near square (5:4 or narrower: laid over the wide one) and a phone (laid over the square one); and
 *  `still`, the whole floor as a reader asking for less motion first sees it (`OPENING_STILL`: its first frame, the
 *  figures still to grow in over the next half second). Straight down on a flat drawing the picture is the plan scaled
 *  and moved, so one poster serves every screen of its kind: each is taken over a stretch of the plan (`rect`, m about
 *  the shot's point) at `ppm` px a metre, and the page lays it under the canvas where the stage will draw that stretch
 *  (stage.ts `panelFloor`). The opening's box is sized here so the stage shows the whole stretch at that scale (the
 *  drawing's own framing rules: a wide box shows 6 m above the point, so the box's dock is set to show the stretch below
 *  it); the stretch is then cut out and its plan rectangle written to src/story/openingPosters.ts. The wide one covers
 *  19 m either side of the hall (a picture up to about 3.2 times as wide as it is high above the box: 2560 x 1080 and a
 *  little wider), the tall one a phone's width; a screen whose framing reaches past a poster's stretch shows the paper
 *  there until the canvas fades in. The page's clock is stopped once the opening's canvas is made and the brief's box
 *  written in (the opening waits while the reader writes), so each is its stage's very first frame.
 *
 *  A headless Chrome of its own (its own profile in the system's temp folder, the machine's GPU, reduced motion where
 *  the poster asks for it), driven over the DevTools protocol, as scripts/export_plugin_posters.mjs drives it, at 1.75
 *  device px a CSS px (`DPR`). */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : dflt
}
const SITE_URL = arg('site', 'http://127.0.0.1:5190').replace(/\/$/, '')
const OUT = fileURLToPath(new URL('../public/posters/opening/', import.meta.url))
const META = fileURLToPath(new URL('../src/story/openingPosters.ts', import.meta.url))
const QUALITY = Number(arg('quality', 72))
const ONLY = arg('only', '')
  .split(',')
  .filter(Boolean)
const CHROME =
  arg('chrome', process.env.CHROME) ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((p) => existsSync(p))

/** Each poster: the shot it is of, px a metre, the stretch of the plan it holds (m left, right, up and down of the
 *  shot's point), and how its box is framed: `wide` (3:2 and wider, the stage at the shot's own distance) or `tall`
 *  (a phone's, the box `aspect` wide for its usable height, stood back to fill its width: script.ts `fillFit`). */
const POSTERS = [
  { id: 'load-wide', shot: 'load', ppm: 96, rect: { left: 19, right: 19, up: 5.99, down: 10 }, frame: 'wide' },
  // a screen near square: the picture less wide than 3:2 stands back (stage.ts standBack) and shows more above the hall
  // than the wide poster holds; this one, from a square picture's, is laid over it (Opening.tsx postersFor), and under
  // the phone's, whose width a small phone's picture reaches a little past
  { id: 'load-square', shot: 'load', ppm: 96, rect: { left: 8.3, right: 8.3, up: 8.3, down: 10 }, frame: 'wide', aspect: 1 },
  { id: 'load-tall', shot: 'load', ppm: 84, rect: { left: 4.69, right: 4.69, up: 10.4, down: 12.5 }, frame: 'tall', aspect: 0.45 },
  // the floor as drawn (data.ts OUTSIDE: x -52.3..0.4, y -0.4..56.5) and 2 m about it, from the whole floor's shot
  { id: 'still', shot: 'still', ppm: 18, rect: { left: 28.4, right: 28.4, up: 30.5, down: 30.5 }, frame: 'wide' },
]

/** device px a CSS px the posters are taken at: the most the stage draws at (stage.ts STAGE_DPR), so its lines (a fixed
 *  width in CSS px, or one device px) are as wide in a poster as on such a screen, near enough on any other */
const DPR = 1.75

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** what the capture hides (the title, the box, the nav, the page's grey layer: the poster is taken in colour, and
 *  lies under that layer as the canvas does), the box's size, and the brief's box placed so the stage's dock (Opening.tsx
 *  `dockPx`: from the box's top to the picture's foot, and 10 px) is `dock` */
const style = (w, h, dock) => `
  body > :not(#root), #root > :not(main), .opening__title, .opening__poster { display: none !important; }
  body::after { display: none !important; }
  .opening { width: ${w}px !important; height: ${h}px !important; }
  .opening__canvas { transition: none !important; opacity: 1 !important; }
  .prompt { visibility: visible !important; opacity: 0 !important; top: ${h - dock + 10}px !important; bottom: auto !important; }`

/** run in the page from its start: the style; the page's clock stopped once the opening's canvas is made, so its
 *  stage draws its first frame for good (the populated floor's marks ripple and its walkers walk from it: stage.ts);
 *  and the brief's box written in as soon as it is there, so the opening waits at its first state (it waits while the
 *  reader writes) */
const freeze = (css) => `(() => {
  const s = document.createElement('style')
  s.textContent = ${JSON.stringify(css)}
  const now = performance.now.bind(performance)
  const raf = window.requestAnimationFrame.bind(window)
  let stopped = null
  performance.now = () => stopped ?? now()
  window.requestAnimationFrame = (cb) => raf((t) => cb(stopped ?? t))
  const mo = new MutationObserver(() => {
    if (!s.isConnected && document.head) document.head.appendChild(s)
    if (stopped === null && document.querySelector('.opening__canvas')) stopped = now()
    const f = document.querySelector('.prompt__input')
    if (!f) return
    f.focus({ preventScroll: true })
    if (stopped !== null) mo.disconnect()
  })
  mo.observe(document, { childList: true, subtree: true })
})()`

async function chrome() {
  if (!CHROME) throw new Error('no Chrome found: pass --chrome <path> or set CHROME')
  const profile = mkdtempSync(join(tmpdir(), 'opening-posters-'))
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  const portFile = join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 300 && !existsSync(portFile); i++) await wait(100)
  const [port, path] = readFileSync(portFile, 'utf8').split(/\r?\n/)
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`)
  await new Promise((ok, fail) => {
    ws.onopen = ok
    ws.onerror = fail
  })
  let id = 0
  const waiting = new Map()
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data)
    if (msg.id && waiting.has(msg.id)) {
      const { ok, fail } = waiting.get(msg.id)
      waiting.delete(msg.id)
      if (msg.error) fail(new Error(msg.error.message))
      else ok(msg.result)
    } else if (msg.method === 'Runtime.exceptionThrown') console.error('  page:', msg.params.exceptionDetails.exception?.description)
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      waiting.set(++id, { ok, fail })
      ws.send(JSON.stringify({ id, method, params, sessionId }))
    })
  const close = async () => {
    await send('Browser.close').catch(() => {})
    ws.close()
    await new Promise((r) => (proc.exitCode === null ? proc.once('exit', r) : r()))
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  return { send, close }
}

/** One poster: a page of its own at the box's size, frozen at its first state, the stretch cut out. */
async function take(browser, p) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true })
  const send = (m, params) => browser.send(m, params, sessionId)
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  try {
    await send('Runtime.enable')
    const reduced = p.shot === 'still'
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] })
    // the shot, from the page's own modules (the dev server serves them), to size the box by
    await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
    await send('Page.navigate', { url: `${SITE_URL}/` })
    for (let i = 0; !(await evaluate(`!!document.querySelector('.opening')`).catch(() => false)); i++) {
      if (i > 600) throw new Error(`no opening at ${SITE_URL}: is the dev server running?`)
      await wait(100)
    }
    const c = await evaluate(`import('/src/story/script.ts').then((s) => s.openingAt(s.${reduced ? 'OPENING_STILL' : 'OPENING_LOAD'}.intro).cam)`)
    const K = 2 * Math.tan((10 * Math.PI) / 180)
    const r = p.rect
    // CSS px a metre in the box
    const ppm = p.ppm / DPR
    let w, usable
    if (p.frame === 'wide') {
      // 1:1 and wider: the stage at the shot's distance, stood back on a picture less wide than 3:2 (stage.ts
      // standBack), `up` the half height it shows above the point; 3:2 and wider unless `aspect` says
      const a = p.aspect ?? 1.5
      const fit = a < 1.5 ? Math.pow(1.5 / a, 0.82) : 1
      if (r.up > (c.dist * fit * K) / 2) throw new Error(`${p.id}: the box shows only ${((c.dist * fit * K) / 2).toFixed(2)} m above the point`)
      usable = Math.round(ppm * c.dist * fit * K)
      w = p.aspect ? Math.round(a * usable) : Math.max(Math.ceil(2 * Math.max(r.left, r.right) * ppm) + 4, Math.ceil(1.5 * usable) + 2)
    } else {
      // a phone's: stood back to fill its width with the floor (fillFit's `wide`)
      const fill = c.wide / (K * p.aspect)
      usable = Math.round(ppm * c.dist * fill * K)
      w = Math.round(p.aspect * usable)
    }
    // the dock that shows `down` below the point (and at least the box's own height)
    const dock = Math.max(140, Math.ceil(r.down * ppm - usable / 2) + 4)
    const h = usable + dock
    // the page again, at the box's size, frozen from its start
    await send('Page.enable')
    await send('Page.addScriptToEvaluateOnNewDocument', { source: freeze(style(w, h, dock)) })
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: DPR, mobile: false })
    await send('Page.navigate', { url: `${SITE_URL}/` })
    await wait(500)
    for (let i = 0; !(await evaluate(`!!document.querySelector('.opening__canvas.is-ready')`).catch(() => false)); i++) {
      if (i > 900) throw new Error(`${p.id}: the opening's stage never got drawn`)
      await wait(100)
    }
    await wait(1500)
    const at = await evaluate(`(async () => {
      const { panelFloor } = await import('/src/story/stage.ts')
      const host = document.querySelector('.opening__host')
      const box = document.querySelector('.prompt')
      const hb = host.getBoundingClientRect()
      const h = host.clientHeight
      const dock = Math.min(0.4 * h, Math.max(0, hb.bottom - box.getBoundingClientRect().top) + 10)
      const f = panelFloor(${JSON.stringify(c)}, host.clientWidth, h, dock)
      return { w: host.clientWidth, h, dock, top: hb.top + scrollY, left: hb.left, writing: document.querySelector('.prompt').classList.contains('is-writing'), ...f }
    })()`)
    if (!at.writing) throw new Error(`${p.id}: the brief's box was not written in, so the opening did not wait at its first state`)
    if (Math.abs(at.scale - ppm) > 0.02 * ppm) throw new Error(`${p.id}: framed at ${at.scale.toFixed(2)} px/m, not ${ppm.toFixed(2)}`)
    // the stretch, in the box's px, kept inside it
    const x0 = Math.max(0, at.x - r.left * at.scale)
    const y0 = Math.max(0, at.y - r.up * at.scale)
    const x1 = Math.min(at.w, at.x + r.right * at.scale)
    const y1 = Math.min(at.h, at.y + r.down * at.scale)
    // on the device px grid
    const g = (v) => Math.round(v * DPR) / DPR
    const px = { x: g(x0), y: g(y0), width: g(x1) - g(x0), height: g(y1) - g(y0) }
    const shot = await send('Page.captureScreenshot', {
      format: 'webp',
      quality: QUALITY,
      clip: { x: at.left + px.x, y: at.top + px.y, width: px.width, height: px.height, scale: 1 },
    })
    const file = join(OUT, `${p.id}.webp`)
    const bytes = Buffer.from(shot.data, 'base64')
    writeFileSync(file, bytes)
    // the plan rectangle it holds (m), from the px it was cut at
    const m = (v) => Math.round(v * 1000) / 1000
    const meta = {
      src: `/posters/opening/${p.id}.webp`,
      x0: m(c.x + (px.x - at.x) / at.scale),
      x1: m(c.x + (px.x + px.width - at.x) / at.scale),
      y1: m(c.y + (at.y - px.y) / at.scale),
      y0: m(c.y + (at.y - px.y - px.height) / at.scale),
    }
    console.log(`${p.id}: box ${at.w} x ${at.h} (dock ${Math.round(at.dock)}), ${Math.round(px.width * DPR)} x ${Math.round(px.height * DPR)} px, ${(bytes.length / 1024).toFixed(1)} kB -> ${file}`)
    return meta
  } finally {
    await browser.send('Target.closeTarget', { targetId }).catch(() => {})
  }
}

const browser = await chrome()
const metas = {}
try {
  mkdirSync(OUT, { recursive: true })
  // the posters not taken this time keep what the file says of them
  const old = existsSync(META) ? readFileSync(META, 'utf8') : ''
  for (const p of POSTERS) {
    if (ONLY.length && !ONLY.includes(p.id)) {
      const kept = old.match(new RegExp(`'${p.id}': (\\{[^}]*\\})`))
      if (kept) metas[p.id] = JSON.parse(kept[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"'))
      continue
    }
    metas[p.id] = await take(browser, p)
  }
} finally {
  await browser.close()
}
const line = (id) => {
  const v = metas[id]
  return v ? `  '${id}': { src: '${v.src}', x0: ${v.x0}, x1: ${v.x1}, y0: ${v.y0}, y1: ${v.y1} },` : ''
}
writeFileSync(
  META,
  `// Written by scripts/export_opening_posters.mjs: each poster of the opening's first frame, and the stretch of the
// clinic's plan it holds (m; x0..x1 west to east, y0..y1 south to north). Opening.tsx lays it under the canvas where
// the stage draws that stretch (stage.ts panelFloor).

export interface OpeningPoster {
  src: string
  x0: number
  x1: number
  y0: number
  y1: number
}

export const OPENING_POSTERS: Record<'load-wide' | 'load-square' | 'load-tall' | 'still', OpeningPoster> = {
${POSTERS.map((p) => line(p.id))
  .filter(Boolean)
  .join('\n')}
}
`,
)
console.log(`-> ${META}`)
