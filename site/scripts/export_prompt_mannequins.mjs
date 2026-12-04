/** The Render section's mannequins (src/sections/RenderPrompt.tsx): for each of its three figures, the site's own
 *  mannequin, the lay figure, posed as the Plugins section's Render window poses it on that figure's render
 *  (src/render/household.ts `poseAs`, `standOf`, and the member's `adjust` from export_household.py's ADJUST), drawn
 *  from straight above in the render's own square (2 * half m across, the body's spot at the middle, its front up the
 *  image, its left on the image's left), so that the mannequin and the person v1's Render stage made of the figure
 *  line up across the section's wipe. Nothing here is sent to an image model, and v1's images are only read: v1's own
 *  mannequin as it sent it (public/renders/<key>.ref1.png) stays as it was.
 *
 *      node site/scripts/export_prompt_mannequins.mjs     (with the site's dev server running: cd site && npm run dev)
 *
 *  Options: --site <url> (the dev server, http://127.0.0.1:5190), --chrome <chrome.exe> (else $CHROME or the usual
 *  place), --out <dir> (public/renders/lay), --size <px> (1024, ref1's), --opts '<json>' (prompt_mannequins.ts
 *  ShotOptions, to try another light).
 *
 *  1. The pictures: the dev-only page scripts/prompt_mannequins.html (prompt_mannequins.ts) poses the figures with the
 *     site's own code and draws each in the Render window's porcelain under the studio's light, its key lower and
 *     stronger and casting soft shadows on the figure itself (so the porcelain keeps its form on the section's paper),
 *     at twice the size and scaled down, transparent round the figure: the section lays it on its paper. It runs in a headless Chrome of its own (its own profile in the system's
 *     temp folder, software WebGL, so the GPU and any open Chrome are left alone), driven over the DevTools protocol.
 *     Writes <out>/<key>.png.
 *  2. The parts (the section's dots): the same figure posed here, in Node, with the same code (src/three, unchanged and
 *     read-only), and drawn from above into a depth buffer of the picture's size that keeps which part is on top. The
 *     head, a hand or a foot: a dot at the middle of what the camera above sees of its own shape (the egg, the mitten,
 *     the shoe; v1 took the middle of the whole shape, web/src/render/refs.ts marksOf, but a foot under the body shows
 *     only its toe). An elbow or a knee: at the joint, if the camera sees it as v1 tests it (a ray straight down at the
 *     joint, or 4 cm round it, meets the figure no more than 10 cm above it). Only the parts the prompt places get a
 *     dot; one the lay figure hides from above gets none.
 *  3. The fit: each picture's alpha (> 1/2) against the render's (> 1/2) on the render's 768 px grid (the picture read
 *     there by bilinear interpolation), their overlap as intersection over union; and v1's own mannequin as sent
 *     (ref1.png, keyed out of its chroma green the way v1's render/chroma.py keys: alpha from greenness, the edge at
 *     midway between its LO and HI) against the same render, for comparison.
 *  Writes <out>/lay.json: per figure its picture, square and size, its dots (u, v: % of the width from the left, of
 *  the height from the top) and its fit. */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { register } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'

const HOOKS = `
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export async function resolve(spec, ctx, next) {
  if ((spec.startsWith('./') || spec.startsWith('../')) && ctx.parentURL && ctx.parentURL.startsWith('file:')) {
    const url = new URL(spec, ctx.parentURL)
    const file = fileURLToPath(url)
    if (!/\\.[cm]?[jt]s$/.test(file)) for (const ext of ['.ts', '.js']) if (existsSync(file + ext)) return next(url.href + ext, ctx)
  }
  return next(spec, ctx)
}`
register('data:text/javascript,' + encodeURIComponent(HOOKS))

const SITE = new URL('../', import.meta.url)
const load = (rel) => import(new URL(rel, SITE).href)
const THREE = await load('node_modules/three/build/three.module.js')
const { BODIES } = await load('src/three/body.ts')
const { Rig } = await load('src/three/rig.ts')
const { applyPose, blankPose } = await load('src/three/poses.ts')
const { kitAt, placePart } = await load('src/three/kit.ts')
const { BODY_OF, poseAs, standOf, placed } = await load('src/render/household.ts')

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : dflt
}
const SITE_URL = arg('site', 'http://127.0.0.1:5190').replace(/\/$/, '')
const OUT = arg('out', fileURLToPath(new URL('public/renders/lay/', SITE)))
const SIZE = Number(arg('size', 1024))
const OPTS = JSON.parse(arg('opts', '{}'))
const CHROME =
  arg('chrome', process.env.CHROME) ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].find((p) => existsSync(p))
/** the render's grid, where the fit is measured */
const GRID = 768
/** v1's chroma key (backend render/chroma.py): greenness, as a share of the background's, below LO is the figure and
 *  above HI the background; its alpha crosses 1/2 midway */
const KEY_EDGE = (0.3 + 0.65) / 2
/** of a head's, a hand's or a foot's own outline from above, the least share the camera must see for it to get a dot */
const SEEN = 0.1
/** m: an elbow or a knee is hidden when the first surface straight above it, or above a ring this far round it, is
 *  more than HIDDEN_BY above it (v1's web/src/render/refs.ts RING, HIDDEN_BY) */
const RING = 0.04
const HIDDEN_BY = 0.1

const json = (rel) => JSON.parse(readFileSync(new URL(rel, SITE), 'utf8'))
const prompts = json('public/data/render_prompts.json')
const household = json('public/data/household.json')

// ---------------------------------------------------------------------------------------------------------------
// the parts, from the figure posed here

/** each dot's part: the end's own shape on the lay figure (kit.ts LAY_ATTACH), or the joint */
const PART_OF = {
  head: ['head', 'head'],
  l_hand: ['hand', 'wristL'],
  r_hand: ['hand', 'wristR'],
  l_elbow: [null, 'elbowL'],
  r_elbow: [null, 'elbowR'],
  l_knee: [null, 'kneeL'],
  r_knee: [null, 'kneeR'],
  l_foot: ['foot', 'ankleL'],
  r_foot: ['foot', 'ankleR'],
}

/** The member's lay figure from straight above in its render's square, `n` px a side: for each pixel the part on top
 *  (its index in the kit's attach list, -1 none), and for each part the pixels its own outline covers. */
function topDown(m, n) {
  const kit = kitAt(1, 'lay')
  const rig = new Rig(BODIES[BODY_OF[m.type]])
  applyPose(rig, poseAs(m, rig, blankPose()))
  rig.update()
  const st = standOf(m)
  const px = (2 * m.half) / n
  const depth = new Float32Array(n * n).fill(-Infinity)
  const top = new Int16Array(n * n).fill(-1)
  const area = new Map()
  const M = new THREE.Matrix4()
  const v = new THREE.Vector3()
  kit.attach.forEach((a, id) => {
    if (a.part === 'glow') return
    const g = kit.parts[a.part]
    const p = g.getAttribute('position')
    placePart('lay', rig, a, M)
    // picture px: u = (half - x) / px, w = (half - z) / px; height y
    const q = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      placed(st, v.fromBufferAttribute(p, i).applyMatrix4(M), v)
      q[3 * i] = (m.half - v.x) / px
      q[3 * i + 1] = (m.half - v.z) / px
      q[3 * i + 2] = v.y
    }
    const own = new Uint8Array(n * n)
    const idx = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i)
    for (let t = 0; t < idx.length; t += 3) {
      const [a0, b0, c0] = [idx[t], idx[t + 1], idx[t + 2]]
      const ax = q[3 * a0], ay = q[3 * a0 + 1], az = q[3 * a0 + 2]
      const bx = q[3 * b0], by = q[3 * b0 + 1], bz = q[3 * b0 + 2]
      const cx = q[3 * c0], cy = q[3 * c0 + 1], cz = q[3 * c0 + 2]
      const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      if (Math.abs(ar) < 1e-12) continue
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)))
      const x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx)))
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)))
      const y1 = Math.min(n - 1, Math.ceil(Math.max(ay, by, cy)))
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const sx = x + 0.5
          const sy = y + 0.5
          const w0 = ((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) / ar
          const w1 = ((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) / ar
          const w2 = 1 - w0 - w1
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
          const k = y * n + x
          own[k] = 1
          const d = w0 * az + w1 * bz + w2 * cz
          if (d > depth[k]) {
            depth[k] = d
            top[k] = id
          }
        }
    }
    area.set(id, own)
  })
  const joint = (j) => placed(st, new THREE.Vector3().setFromMatrixPosition(rig.j[j].matrixWorld))
  return { kit, top, area, depth, joint, px }
}

/** The dots: each part the prompt places, at the middle of what the camera above sees of its shape (% of the picture). */
function dotsOf(m, fig, n) {
  const { kit, top, area, depth, joint: at, px } = topDown(m, n)
  const out = {}
  for (const [name, mark] of Object.entries(fig.marks)) {
    if (!mark.seen) continue
    const [part, joint] = PART_OF[name]
    if (!part) {
      const p = at(joint)
      const seen = [[0, 0], [RING, 0], [-RING, 0], [0, RING], [0, -RING]].some(([dx, dz]) => {
        const x = Math.floor((m.half - p.x - dx) / px)
        const y = Math.floor((m.half - p.z - dz) / px)
        const d = x >= 0 && y >= 0 && x < n && y < n ? depth[y * n + x] : -Infinity
        return d > -Infinity && d <= p.y + HIDDEN_BY
      })
      if (seen) out[name] = { u: +((100 * (m.half - p.x)) / (2 * m.half)).toFixed(1), v: +((100 * (m.half - p.z)) / (2 * m.half)).toFixed(1) }
      else console.warn(`  ${fig.key} ${name}: the prompt places it, but the lay figure hides it from above: no dot`)
      continue
    }
    const id = kit.attach.findIndex((a) => a.part === part && a.joint === joint)
    const own = area.get(id)
    let sx = 0
    let sy = 0
    let seen = 0
    let all = 0
    for (let k = 0; k < n * n; k++) {
      all += own[k]
      if (top[k] !== id) continue
      seen++
      sx += (k % n) + 0.5
      sy += Math.floor(k / n) + 0.5
    }
    if (seen < SEEN * all) {
      console.warn(`  ${fig.key} ${name}: the prompt places it, but the lay figure shows ${seen} of its ${all} px from above: no dot`)
      continue
    }
    out[name] = { u: +((100 * sx) / seen / n).toFixed(1), v: +((100 * sy) / seen / n).toFixed(1) }
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// the fit

/** An 8-bit RGB or RGBA PNG (no interlace) as its width, height and pixels (RGBA). */
function readPng(buf) {
  let at = 8
  let w = 0
  let h = 0
  let ch = 4
  const idat = []
  while (at < buf.length) {
    const len = buf.readUInt32BE(at)
    const type = buf.toString('latin1', at + 4, at + 8)
    const body = buf.subarray(at + 8, at + 8 + len)
    if (type === 'IHDR') {
      w = body.readUInt32BE(0)
      h = body.readUInt32BE(4)
      ch = { 2: 3, 6: 4 }[body[9]]
      if (body[8] !== 8 || !ch || body[12] !== 0) throw new Error('not an 8-bit RGB(A) PNG')
    } else if (type === 'IDAT') idat.push(body)
    at += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const row = w * ch
  const px = new Uint8Array(row * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)]
    for (let x = 0; x < row; x++) {
      const val = raw[y * (row + 1) + 1 + x]
      const a = x >= ch ? px[y * row + x - ch] : 0
      const b = y > 0 ? px[(y - 1) * row + x] : 0
      const c = x >= ch && y > 0 ? px[(y - 1) * row + x - ch] : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      px[y * row + x] = (val + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255
    }
  }
  const rgba = new Uint8Array(w * h * 4)
  for (let k = 0; k < w * h; k++) {
    for (let c = 0; c < 3; c++) rgba[4 * k + c] = px[ch * k + c]
    rgba[4 * k + 3] = ch === 4 ? px[ch * k + 3] : 255
  }
  return { w, h, rgba }
}

/** A coverage (0..1 per pixel, `w` a side) read on an n x n grid over the same square, bilinearly, cut at 1/2. */
function onGrid(cover, w, n) {
  const out = new Uint8Array(n * n)
  const s = w / n
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * s - 0.5))
      const fy = Math.min(w - 1, Math.max(0, (y + 0.5) * s - 0.5))
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const x1 = Math.min(w - 1, x0 + 1)
      const y1 = Math.min(w - 1, y0 + 1)
      const tx = fx - x0
      const ty = fy - y0
      const c = (1 - ty) * ((1 - tx) * cover[y0 * w + x0] + tx * cover[y0 * w + x1]) + ty * ((1 - tx) * cover[y1 * w + x0] + tx * cover[y1 * w + x1])
      out[y * n + x] = c > 0.5 ? 1 : 0
    }
  return out
}

const alphaOf = ({ w, h, rgba }) => Float32Array.from({ length: w * h }, (_, k) => rgba[4 * k + 3] / 255)

/** v1's key on a picture on chroma green: 1 where the figure is (its greenness under KEY_EDGE of the background's). */
function keyed({ w, h, rgba }) {
  const border = []
  for (let i = 0; i < w; i++) border.push(i, (h - 1) * w + i)
  for (let j = 0; j < h; j++) border.push(j * w, j * w + w - 1)
  const med = (c) => {
    const s = border.map((k) => rgba[4 * k + c]).sort((a, b) => a - b)
    return s[s.length >> 1] / 255
  }
  const [r, g, b] = [med(0), med(1), med(2)]
  const bg = g - Math.max(r, b) > 0.25 ? g - Math.max(r, b) : 1
  return Float32Array.from({ length: w * h }, (_, k) => {
    const gr = (rgba[4 * k + 1] - Math.max(rgba[4 * k], rgba[4 * k + 2])) / 255
    return gr / bg < KEY_EDGE ? 1 : 0
  })
}

function iou(a, b) {
  let both = 0
  let either = 0
  for (let k = 0; k < a.length; k++) {
    both += a[k] & b[k]
    either += a[k] | b[k]
  }
  return +(both / either).toFixed(3)
}

// ---------------------------------------------------------------------------------------------------------------
// headless Chrome, over the DevTools protocol

async function chromePage() {
  if (!CHROME) throw new Error('no Chrome found: pass --chrome <path> or set CHROME')
  const profile = mkdtempSync(join(tmpdir(), 'prompt-mannequins-'))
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
    await send('Page.navigate', { url: `${SITE_URL}/scripts/prompt_mannequins.html` }, sessionId)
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

// ---------------------------------------------------------------------------------------------------------------

mkdirSync(OUT, { recursive: true })
const page = await chromePage()
const figures = []
try {
  for (const fig of prompts.figures) {
    const m = household.people.find((p) => p.render === fig.key)
    if (!m) throw new Error(`${fig.key}: not one of the household's renders (household.json)`)
    const url = await page.evaluate(`window.shoot(${JSON.stringify(fig.key)}, ${JSON.stringify({ size: SIZE, ...OPTS })})`)
    const png = Buffer.from(url.split(',', 2)[1], 'base64')
    writeFileSync(join(OUT, `${fig.key}.png`), png)
    const pic = readPng(png)
    const render = readPng(readFileSync(new URL(`public/renders/${fig.key}.png`, SITE)))
    const sent = readPng(readFileSync(new URL(`public/renders/${fig.key}.ref1.png`, SITE)))
    if (render.w !== GRID) throw new Error(`${fig.key}: the render is ${render.w} px, not ${GRID}`)
    const person = onGrid(alphaOf(render), GRID, GRID)
    const fit = {
      lay: iou(onGrid(alphaOf(pic), pic.w, GRID), person),
      v1: iou(onGrid(keyed(sent), sent.w, GRID), person),
    }
    const dots = dotsOf(m, fig, SIZE)
    figures.push({ key: fig.key, image: `/renders/lay/${fig.key}.png`, size: SIZE, half: m.half, row: m.row, dots, fit })
    console.log(`${fig.key} (row ${m.row}, ${m.type} ${m.pose}): ${png.length >> 10} KB, fit ${fit.lay} (v1's as sent ${fit.v1}), dots ${Object.keys(dots).join(' ')}`)
  }
} finally {
  await page.close()
}
const head = {
  source:
    "the site's lay figure, posed as the Render window poses it (src/render/household.ts, household.json's adjust), drawn from straight above in each render's square by site/scripts/export_prompt_mannequins.mjs",
  dots: 'each part the prompt places: the head, a hand or a foot at the middle of what the camera above sees of its shape, an elbow or a knee at its joint; u, v: % of the picture from the left, from the top',
  fit: "intersection over union, from above, with the render's alpha on its 768 px grid: lay, this picture; v1, v1's own mannequin as sent (ref1.png, keyed out of its green)",
  ...(Object.keys(OPTS).length ? { opts: OPTS } : {}),
}
// one figure a line
const body = figures.map((f) => '  ' + JSON.stringify(f)).join(',\n')
writeFileSync(join(OUT, 'lay.json'), JSON.stringify(head, null, 1).replace(/\n}$/, `,\n "figures": [\n${body}\n ]\n}\n`))
console.log(`${join(OUT, 'lay.json')}: ${figures.length} figures`)
