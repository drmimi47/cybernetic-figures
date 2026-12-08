/** The library reel's clinic posters (src/sections/ReelClinic.tsx): the stills Sight and Revise show until their stage is
 *  built and drawn, taken from the page itself (as scripts/export_plugin_posters.mjs takes the Plugins cards'), so the
 *  two scenes never show an empty frame. Nothing is drawn here: each is a screenshot of the reel's own stage, sought to
 *  the moment its scene holds (Sight's 0%, Revise's 45%), its words, controls, play button and the frame's edge and
 *  corners left out of the shot.
 *
 *      node site/scripts/export_reel_posters.mjs     (with the site's dev server running: cd site && npm run dev)
 *
 *  Options: --site <url> (the dev server, http://127.0.0.1:5190), --chrome <chrome.exe> (else $CHROME or the usual
 *  place), --out <dir> (public/posters/reel), --quality <0..100> (78, WebP).
 *
 *  Two shapes: the wide frame's (a 1440 px window, 1.25 device px a CSS px; the stage is the whole frame) and the
 *  phone's (a 390 px window, 2 device px; the stage is the strip between the line and the share). Writes
 *  <out>/sight.webp, sight-phone.webp, revise.webp and revise-phone.webp. A headless Chrome of its own (its own profile
 *  in the system's temp folder, software WebGL, reduced motion forced, so the reel rests where it is sought to). */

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
const OUT = arg('out', fileURLToPath(new URL('../public/posters/reel/', import.meta.url)))
const QUALITY = Number(arg('quality', 78))
const CHROME =
  arg('chrome', process.env.CHROME) ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((p) => existsSync(p))

/** the frame's two shapes */
const SHAPES = [
  { suffix: '', width: 1440, height: 1000, scale: 1.25, mobile: false },
  { suffix: '-phone', width: 390, height: 844, scale: 2, mobile: true },
]
/** each scene: its mark on the progress bar (library/reel.ts REEL), and s past its start it holds at (two 5 s steps) */
const SCENES = [
  { id: 'sight', mark: 3, steps: 2 },
  { id: 'revise', mark: 4, steps: 2 },
]

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function chrome(shape) {
  if (!CHROME) throw new Error('no Chrome found: pass --chrome <path> or set CHROME')
  const profile = mkdtempSync(join(tmpdir(), 'reel-posters-'))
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
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      waiting.set(++id, { ok, fail })
      ws.send(JSON.stringify({ id, method, params, sessionId }))
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  await send('Runtime.enable', {}, sessionId)
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width: shape.width, height: shape.height, deviceScaleFactor: shape.scale, mobile: shape.mobile },
    sessionId,
  )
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

mkdirSync(OUT, { recursive: true })
for (const shape of SHAPES) {
  const page = await chrome(shape)
  try {
    for (let i = 0; ; i++) {
      if (await page.evaluate(`!!document.querySelector('.reel__frame .reel__mark')`)) break
      if (i > 600) throw new Error(`no reel at ${SITE_URL}: is the dev server running?`)
      await wait(100)
    }
    // the words, the controls and the play button out of the shot (the stage alone)
    await page.evaluate(`(() => {
      const s = document.createElement('style')
      s.textContent =
        '.clinic__line, .clinic__share, .clinic__key, .reel__controls, .reel__big { visibility: hidden !important }' +
        ' .reel__frame { border-radius: 0 !important } .reel__frame::after { display: none !important }'
      document.head.appendChild(s)
    })()`)
    for (const sc of SCENES) {
      for (let i = 0; ; i++) {
        // kept on the screen and sought to its moment (the page may reload under it while the site is being worked on)
        await page.evaluate(`(() => {
          const f = document.querySelector('.reel__frame')
          f.scrollIntoView({ block: 'center' })
          document.querySelectorAll('.reel__mark')[${sc.mark}].click()
          const tr = document.querySelector('.reel__track')
          for (let k = 0; k < ${sc.steps}; k++) tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
        })()`)
        if (await page.evaluate(`!!document.querySelector('.clinic.is-ready')`)) break
        if (i % 100 === 99) console.log(`  ${sc.id}: waiting for the stage (${(i + 1) / 10} s)`)
        if (i > 1800) throw new Error(`${sc.id}: the stage never got drawn`)
        await wait(100)
      }
      // its figures settled, the tags placed
      await wait(3000)
      const clip = await page.evaluate(`(() => {
        const r = document.querySelector('.clinic__stage').getBoundingClientRect()
        return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }
      })()`)
      const file = join(OUT, `${sc.id}${shape.suffix}.webp`)
      writeFileSync(file, await page.shot(clip))
      console.log(`${sc.id}${shape.suffix}: ${Math.round(clip.width)} x ${Math.round(clip.height)} -> ${file}`)
    }
  } finally {
    await page.close()
  }
}
