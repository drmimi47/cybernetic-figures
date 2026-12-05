/** The showcase's figures (src/sections/Showcase.tsx): the site's own mannequin, the lay figure, posed and drawn from
 *  any side as the passes scripts/showcase_composite.py makes a drawn figure from, for setting into a drawing. Nothing
 *  here is sent to an image model: the figure is the site's three.js mannequin (src/three, unchanged and read-only),
 *  drawn by the dev-only page scripts/showcase_figures.html (showcase_figures.ts) in a headless Chrome of its own (its
 *  own profile in the system's temp folder, software WebGL, so the GPU and any open Chrome are left alone), driven
 *  over the DevTools protocol.
 *
 *      node site/scripts/export_showcase_figures.mjs --jobs <jobs.json> --out <dir>   (the dev server running)
 *
 *  jobs.json: a list of { id, fig, view } (showcase_figures.ts ShotFigure, ShotView: a pose in poses.ts's terms, as
 *  scripts/pose_solve.mjs writes one, and the camera's side, height and px a metre). For each it writes
 *  <out>/<id>.shade.png (the porcelain, transparent round it), <out>/<id>.parts.raw (RGBA, rows from the top: depth in
 *  red and green, the part in blue) and <out>/<id>.json (the picture's size, where the floor point and the asked
 *  points fall, the depth span, the part names). Options: --site <url> (http://127.0.0.1:5190), --chrome <chrome.exe>
 *  (else $CHROME or the usual place). */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : dflt
}
const SITE_URL = arg('site', 'http://127.0.0.1:5190').replace(/\/$/, '')
const JOBS = arg('jobs')
const OUT = arg('out')
if (!JOBS || !OUT) throw new Error('usage: node export_showcase_figures.mjs --jobs <jobs.json> --out <dir>')
const CHROME =
  arg('chrome', process.env.CHROME) ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((p) => existsSync(p))

async function chromePage() {
  if (!CHROME) throw new Error('no Chrome found: pass --chrome <path> or set CHROME')
  const profile = mkdtempSync(join(tmpdir(), 'showcase-figures-'))
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--no-first-run',
      '--no-default-browser-check',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  const portFile = join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 300 && !existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100))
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
      console.error('  page:', msg.params.args.map((a) => a.value ?? a.description).join(' '))
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      waiting.set(++id, { ok, fail })
      ws.send(JSON.stringify({ id, method, params, sessionId }))
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  await send('Runtime.enable', {}, sessionId)
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const close = async () => {
    await send('Browser.close').catch(() => {})
    ws.close()
    await new Promise((r) => (proc.exitCode === null ? proc.once('exit', r) : r()))
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  try {
    await send('Page.navigate', { url: `${SITE_URL}/scripts/showcase_figures.html` }, sessionId)
    for (let i = 0; ; i++) {
      const state = await evaluate(`window.shotError ?? (typeof window.shoot === 'function' ? 'ready' : '')`)
      if (state === 'ready') break
      if (state) throw new Error(`the page failed:\n${state}`)
      if (i > 600) throw new Error(`the page at ${SITE_URL} never got ready: is the dev server running?`)
      await new Promise((r) => setTimeout(r, 100))
    }
  } catch (e) {
    await close()
    throw e
  }
  return { evaluate, close }
}

const jobs = JSON.parse(readFileSync(JOBS, 'utf8'))
mkdirSync(OUT, { recursive: true })
const page = await chromePage()
try {
  for (const job of jobs) {
    const s = await page.evaluate(`window.shoot(${JSON.stringify(job.fig)}, ${JSON.stringify(job.view)})`)
    writeFileSync(join(OUT, `${job.id}.shade.png`), Buffer.from(s.shade.split(',', 2)[1], 'base64'))
    writeFileSync(join(OUT, `${job.id}.parts.raw`), Buffer.from(s.parts, 'base64'))
    const { shade: _s, parts: _p, ...meta } = s
    writeFileSync(join(OUT, `${job.id}.json`), JSON.stringify(meta))
    console.log(`${job.id}: ${s.size} px`)
  }
} finally {
  await page.close()
}
