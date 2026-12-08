/** The Plugins cards' posters (src/sections/Plugins.tsx): each card's window as it rests when the reader asks for less
 *  motion, the still each scene holds then, taken from the page itself, so a card shows its own picture, not an empty
 *  ground, from the moment it comes on screen until its live scene is built and drawn over it. Nothing is drawn here:
 *  each is a screenshot of the page's own window.
 *
 *      node site/scripts/export_plugin_posters.mjs     (with the site's dev server running: cd site && npm run dev)
 *
 *  Options: --site <url> (the dev server, http://127.0.0.1:5190), --chrome <chrome.exe> (else $CHROME or the usual
 *  place), --out <dir> (public/posters/plugins), --width <px> (1440: the desktop grid, three columns), --scale <n> (1.5
 *  device px a CSS px), --quality <0..100> (80, WebP), --only <id,id> (some cards only).
 *
 *  A headless Chrome of its own (its own profile in the system's temp folder, software WebGL, reduced motion forced),
 *  driven over the DevTools protocol, as scripts/export_prompt_mannequins.mjs drives it. Writes <out>/<id>.webp for each
 *  card but Compose, whose window shows its photo from the start (compose-win__photo). */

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
const OUT = arg('out', fileURLToPath(new URL('../public/posters/plugins/', import.meta.url)))
const WIDTH = Number(arg('width', 1440))
const SCALE = Number(arg('scale', 1.5))
const QUALITY = Number(arg('quality', 80))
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

/** the cards taken, and what shows their scene is drawn */
const CARDS = [
  { id: 'populate', ready: '.plugin-stage.is-ready' },
  { id: 'animate', ready: '.plugin-stage.is-ready' },
  { id: 'render', ready: '.render-win.is-on' },
  { id: 'perceive', ready: '.perceive.is-on' },
  { id: 'pose', ready: '.pose-win.is-on' },
]

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function chrome() {
  if (!CHROME) throw new Error('no Chrome found: pass --chrome <path> or set CHROME')
  const profile = mkdtempSync(join(tmpdir(), 'plugin-posters-'))
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--force-prefers-reduced-motion',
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
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
      console.error('  page:', msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400))
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      waiting.set(++id, { ok, fail })
      ws.send(JSON.stringify({ id, method, params, sessionId }))
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  await send('Runtime.enable', {}, sessionId)
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 1000, deviceScaleFactor: SCALE, mobile: false }, sessionId)
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }, sessionId)
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const shot = async (clip) => {
    const r = await send('Page.captureScreenshot', { format: 'webp', quality: QUALITY, clip: { ...clip, scale: 1 }, captureBeyondViewport: false }, sessionId)
    return Buffer.from(r.data, 'base64')
  }
  const close = async () => {
    await send('Browser.close').catch(() => {})
    ws.close()
    await new Promise((r) => (proc.exitCode === null ? proc.once('exit', r) : r()))
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  await send('Page.navigate', { url: `${SITE_URL}/` }, sessionId)
  return { evaluate, shot, close }
}

const page = await chrome()
try {
  for (let i = 0; ; i++) {
    if (await evaluate(`!!document.querySelector('.plugins__grid')`)) break
    if (i > 600) throw new Error(`no Plugins grid at ${SITE_URL}: is the dev server running?`)
    await wait(100)
  }
  console.log('the page is up')
  mkdirSync(OUT, { recursive: true })
  for (const card of CARDS.filter((c) => !ONLY.length || ONLY.includes(c.id))) {
    const sel = `.plugin-card--${card.id}`
    for (let i = 0; ; i++) {
      // kept in the middle of the screen, so its scene is built and drawn
      // (the page may reload under it while the site is being worked on: then the card is looked for again)
      await evaluate(`document.querySelector('${sel} .plugin-card__window')?.scrollIntoView({ block: 'center' })`)
      if (await evaluate(`!!document.querySelector('${sel} ${card.ready}')`)) break
      if (i % 300 === 299) console.log(`  ${card.id}: waiting for its scene (${(i + 1) / 10} s)`)
      if (i > 1800) throw new Error(`${card.id}: its scene never got drawn`)
      await wait(100)
    }
    // a few frames more, so the still has settled (the stage's figures land, the renders resolve)
    await wait(2500)
    const clip = await evaluate(`(() => {
      const r = document.querySelector('${sel} .plugin-card__window').getBoundingClientRect()
      return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }
    })()`)
    const file = join(OUT, `${card.id}.webp`)
    writeFileSync(file, await page.shot(clip))
    console.log(`${card.id}: ${Math.round(clip.width)} x ${Math.round(clip.height)} -> ${file}`)
  }
} finally {
  await page.close()
}

async function evaluate(expression) {
  return page.evaluate(expression)
}
