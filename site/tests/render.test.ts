import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inflateSync } from 'node:zlib'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  between,
  BODY_OF,
  CLOSE,
  closeOf,
  groupOf,
  hop,
  placed,
  poseAs,
  squareOf,
  standOf,
  viewOf,
  wholeOf,
  type Household,
  type Member,
  type V1Joint,
  type View,
} from '../src/render/household'
import { COVER, GROUP, GROUP_STOP, lineAt, ORDER, RENDER_HOLD, RENDER_S, renderAt, STEPS, stepsAt, STILL, WHOLE } from '../src/render/wipe'
import { IDLE_S, rowMovesOn, rowPlays } from '../src/sections/rowTimer'
import { BODIES } from '../src/three/body'
import { kitAt, placePart } from '../src/three/kit'
import { applyPose } from '../src/three/poses'
import { Rig, type Joint } from '../src/three/rig'

/** The Render window (sections/RenderWindow.tsx): its timeline and its frames, and its household checked against v1 itself: the
 *  demo's placements and brief (web/src/demo/script.ts, read as text), v1's brief reader (web/src/brief.ts), and v1's
 *  render cache (image-archive/renders/, keyed as backend render/cache.py `cache_key` keys it). */

const ROOT = resolve(__dirname, '../..')
const household = JSON.parse(readFileSync(resolve(__dirname, '../public/data/household.json'), 'utf8')) as Household
const people = household.people
const demo = readFileSync(resolve(ROOT, 'web/src/demo/script.ts'), 'utf8')
const times = (to: number, n = 600) => Array.from({ length: n + 1 }, (_, i) => (i / n) * to)

/** An 8-bit RGBA PNG (as v1's Render stage writes a render) as its width, height and alpha, row by row. */
function readAlpha(path: string): { w: number; h: number; a: Uint8Array } {
  const buf = readFileSync(path)
  let at = 8
  let w = 0
  let h = 0
  const idat: Buffer[] = []
  while (at < buf.length) {
    const len = buf.readUInt32BE(at)
    const type = buf.toString('latin1', at + 4, at + 8)
    const body = buf.subarray(at + 8, at + 8 + len)
    if (type === 'IHDR') {
      w = body.readUInt32BE(0)
      h = body.readUInt32BE(4)
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw new Error(`${path}: not an 8-bit RGBA PNG`)
    } else if (type === 'IDAT') idat.push(body)
    at += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const row = w * 4
  const px = new Uint8Array(row * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)]
    for (let x = 0; x < row; x++) {
      const v = raw[y * (row + 1) + 1 + x]
      const a = x >= 4 ? px[y * row + x - 4] : 0
      const b = y > 0 ? px[(y - 1) * row + x] : 0
      const c = x >= 4 && y > 0 ? px[(y - 1) * row + x - 4] : 0
      const p = a + b - c
      const pa = Math.abs(p - a)
      const pb = Math.abs(p - b)
      const pc = Math.abs(p - c)
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      px[y * row + x] = (v + [0, a, b, (a + b) >> 1, paeth][f]) & 255
    }
  }
  const alpha = new Uint8Array(w * h)
  for (let k = 0; k < w * h; k++) alpha[k] = px[k * 4 + 3]
  return { w, h, a: alpha }
}

/** Mark the pixels of an n x n mask whose centres fall in triangle (i, j, k) of `uv` (pixel coordinates, pairs). */
function fill(mask: Uint8Array, n: number, uv: number[], i: number, j: number, k: number) {
  const [ax, ay, bx, by, cx, cy] = [uv[2 * i], uv[2 * i + 1], uv[2 * j], uv[2 * j + 1], uv[2 * k], uv[2 * k + 1]]
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  if (Math.abs(area) < 1e-12) return
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)))
  const x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx)))
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)))
  const y1 = Math.min(n - 1, Math.ceil(Math.max(ay, by, cy)))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5
      const py = y + 0.5
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area
      if (w0 >= -1e-6 && w1 >= -1e-6 && 1 - w0 - w1 >= -1e-6) mask[y * n + x] = 1
    }
  }
}

describe('the Render window: its timeline', () => {
  const n = people.length
  const at = (t: number) => renderAt(t)
  /** the camera's stop at `t`, or null while it moves */
  const stopAt = (t: number) => {
    const c = at(t).cam
    return c.from === c.to || c.k <= 0 ? c.from : c.k >= 1 ? c.to : null
  }
  /** s: the first time from `from` on at which `test` holds, scanning in hundredths */
  const first = (test: (t: number) => boolean, from = 0) => {
    for (let t = from; t <= RENDER_S; t = Math.round((t + 0.01) * 100) / 100) if (test(t)) return t
    return Infinity
  }

  it('plays one pass in the time the row of plugins gives the tab, and repeats', () => {
    expect(RENDER_HOLD).toBe(RENDER_S)
    for (const t of times(RENDER_S * 2.5)) {
      const s = at(t)
      for (const v of [s.cam.k, ...s.gen, s.look.wipe, s.line, s.veil]) {
        expect(Number.isFinite(v)).toBe(true)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
      expect(s.gen).toHaveLength(n)
      const again = at(t + RENDER_S)
      expect(again.cam.k).toBeCloseTo(s.cam.k, 9)
      again.gen.forEach((g, i) => expect(g).toBeCloseTo(s.gen[i], 9))
      expect(again.look.wipe).toBeCloseTo(s.look.wipe, 9)
      expect(again.veil).toBeCloseTo(s.veil, 9)
    }
  })

  it('renders every figure once, the four it frames last after the one standing apart', () => {
    expect([...ORDER].sort()).toEqual(people.map((m) => m.row))
    expect(GROUP).toEqual(ORDER.slice(1))
    expect(GROUP_STOP).toBe(n)
    expect(WHOLE).toBe(n + 1)
  })

  it('opens close on the first figure, a mannequin, coming up out of the paper', () => {
    const s = at(0)
    expect(s.veil).toBe(1)
    expect(s.gen.every((g) => g === 0)).toBe(true)
    expect(stopAt(0)).toBe(0)
    expect(at(0.5).veil).toBe(0)
    expect(at(0.5).gen.every((g) => g === 0)).toBe(true)
  })

  it('renders the figures one after another, each close up and each quicker than the last', () => {
    let lastEnd = 0
    let lastLength = Infinity
    ORDER.forEach((row, i) => {
      const start = first((t) => at(t).gen[row] > 0)
      const end = first((t) => at(t).gen[row] >= 1)
      // one after another
      expect(start).toBeGreaterThanOrEqual(lastEnd)
      expect(end - start).toBeLessThanOrEqual(lastLength + 0.02)
      lastEnd = end
      lastLength = end - start
      // only forward while it is rendered, and close on it at its middle
      let g = 0
      for (let t = start; t <= end; t += 0.02) {
        expect(at(t).gen[row]).toBeGreaterThanOrEqual(g)
        g = at(t).gen[row]
      }
      expect(stopAt(first((t) => at(t).gen[row] >= 0.5))).toBe(i)
      // the others wait as they are, mannequins or renders
      const mid = at((start + end) / 2)
      ORDER.forEach((other, j) => expect(mid.gen[other]).toBe(j < i ? 1 : j > i ? 0 : mid.gen[other]))
    })
  })

  it('covers the mannequin with grain first, then takes the denoising in discrete steps', () => {
    expect(COVER).toBeGreaterThan(0)
    expect(COVER).toBeLessThan(0.5)
    expect(stepsAt(0)).toBe(0)
    expect(stepsAt(COVER)).toBe(0)
    expect(stepsAt(1)).toBe(1)
    const seen = new Set<number>()
    let last = 0
    for (const g of times(1, 1000)) {
      const k = stepsAt(g)
      expect(k).toBeGreaterThanOrEqual(last)
      last = k
      seen.add(k)
    }
    expect(seen.size).toBe(STEPS + 1)
  })

  it('then sweeps the four from the renders to the sketch, the outline and the poché, a line carrying each across', () => {
    const done = Math.max(...ORDER.map((row) => first((t) => at(t).gen[row] >= 1)))
    const looks: string[] = ['render']
    const dirs: number[] = []
    let sweeping = false
    for (let t = 0; t < RENDER_S; t += 0.01) {
      const s = at(t)
      const moving = s.look.from !== s.look.to
      if (moving && !sweeping) {
        // no sweep before every figure is rendered, and every one over the four, the camera still
        expect(t).toBeGreaterThanOrEqual(done)
        expect(stopAt(t)).toBe(GROUP_STOP)
        expect(s.look.from).toBe(looks[looks.length - 1])
        looks.push(s.look.to)
        dirs.push(s.look.dir)
      }
      if (moving) expect(stopAt(t)).toBe(GROUP_STOP)
      else expect(s.line).toBe(0)
      sweeping = moving
    }
    expect(looks).toEqual(['render', 'sketch', 'outline', 'poche'])
    // one way, then the other, then back
    expect(dirs).toEqual([1, -1, 1])
    // the line is drawn across the picture mid-sweep, moving only the sweep's way
    const mid = at(first((t) => at(t).look.to === 'outline' && at(t).look.wipe < 0.5))
    expect(mid.line).toBe(1)
    let last = 2
    for (let t = first((t) => at(t).look.to === 'outline'); at(t).look.from !== at(t).look.to; t += 0.01) {
      expect(at(t).look.wipe).toBeLessThanOrEqual(last)
      last = at(t).look.wipe
    }
  })

  it('ends on the whole flat, every figure in poché, and the paper closes over the wrap', () => {
    const out = first((t) => stopAt(t) === WHOLE)
    expect(out).toBeLessThan(RENDER_S - 0.9)
    for (const t of [out, RENDER_S - 0.5]) {
      const s = at(t)
      expect(s.look).toMatchObject({ from: 'poche', to: 'poche' })
      expect(s.gen.every((g) => g === 1)).toBe(true)
      expect(s.veil).toBe(0)
    }
    expect(at(RENDER_S - 1e-6).veil).toBeCloseTo(1, 4)
    // only rising into the wrap
    let last = 0
    for (let t = RENDER_S - 0.5; t < RENDER_S; t += 0.01) {
      expect(at(t).veil).toBeGreaterThanOrEqual(last)
      last = at(t).veil
    }
  })

  it('draws the line only while it is inside the picture', () => {
    expect(lineAt(0)).toBe(0)
    expect(lineAt(1)).toBe(0)
    expect(lineAt(0.5)).toBe(1)
    expect(lineAt(0.1)).toBe(1)
  })

  it('holds still on two looks when the reader asks for less motion: over the four, every figure rendered', () => {
    expect(STILL.cam).toEqual({ from: GROUP_STOP, to: GROUP_STOP, k: 0 })
    expect(STILL.gen).toEqual(people.map(() => 1))
    expect(STILL.look.from).not.toBe(STILL.look.to)
    expect(STILL.look.wipe).toBeGreaterThan(0.2)
    expect(STILL.look.wipe).toBeLessThan(0.8)
    expect(STILL.line).toBe(1)
    expect(STILL.veil).toBe(0)
  })
})

describe('the row of plugins moves on by itself, waits after a touch, and moves on again when left alone', () => {
  it('plays from the start, nobody having touched it', () => {
    expect(rowPlays(Infinity, false)).toBe(true)
    expect(rowMovesOn(RENDER_HOLD - 0.01, RENDER_HOLD, Infinity, false)).toBe(false)
    expect(rowMovesOn(RENDER_HOLD, RENDER_HOLD, Infinity, false)).toBe(true)
  })

  it('waits IDLE_S after a touch, then moves on once the tab has played its pass', () => {
    expect(rowPlays(0, false)).toBe(false)
    expect(rowPlays(IDLE_S - 0.01, false)).toBe(false)
    expect(rowPlays(IDLE_S, false)).toBe(true)
    // a tab watched long past its pass moves on as soon as the reader has been away IDLE_S
    expect(rowMovesOn(40, RENDER_HOLD, IDLE_S - 0.01, false)).toBe(false)
    expect(rowMovesOn(40, RENDER_HOLD, IDLE_S, false)).toBe(true)
    // a tab just picked plays its whole pass first
    expect(rowMovesOn(IDLE_S, RENDER_HOLD, IDLE_S, false)).toBe(false)
  })

  it('never moves on by itself when the reader asks for less motion', () => {
    expect(rowPlays(Infinity, true)).toBe(false)
    expect(rowMovesOn(1000, RENDER_HOLD, Infinity, true)).toBe(false)
  })
})

describe("the Render window's household is v1's", () => {
  it('has the five people the demo places, each where its author placed it', () => {
    const from = demo.indexOf('= [', demo.indexOf('export const HOUSEHOLD_AT'))
    // up to the line that closes the array
    const block = demo.slice(from).split(/\r?\n\]/)[0]
    const at = [...block.matchAll(/\{ x: (-?[\d.]+), y: (-?[\d.]+), heading: (-?[\d.]+) \}/g)].map((m) => m.slice(1).map(Number))
    expect(at).toHaveLength(5)
    expect(people).toHaveLength(5)
    people.forEach((m, i) => {
      expect(m.row).toBe(i)
      expect([m.x, m.y, m.heading]).toEqual(at[i])
    })
  })

  it("has each person's type and pose as v1's brief reader reads the demo's brief", async () => {
    const brief = /export const BRIEF =\s*'([^']*)'/.exec(demo)![1]
    expect(household.brief).toBe(brief)
    expect(household.style).toBe(/export const DEMO_STYLE = '([^']*)'/.exec(demo)![1])
    const reader = (await import(/* @vite-ignore */ pathToFileURL(resolve(ROOT, 'web/src/brief.ts')).href)) as {
      readBrief: (b: string) => { people: { type: string; pose: string; aid: boolean; phrase: string }[] }
    }
    const read = reader.readBrief(brief).people
    expect(read).toHaveLength(people.length)
    people.forEach((m, i) => {
      expect(m.type).toBe(read[i].type)
      expect(m.pose).toBe(read[i].pose)
      expect(m.phrase).toBe(read[i].phrase)
      expect(m.keyed.aid).toBe(read[i].aid)
    })
  })

  it("has each person's own note as the demo gives it", () => {
    const notes = new Function(`return ${/const DEMO_NOTES[^=]*=\s*(\{[^}]*\})/.exec(demo)![1]}`)() as Record<number, string>
    people.forEach((m) => expect(m.note).toBe(notes[m.row] ?? ''))
  })

  it("has each person's render, found by v1's own cache key, its square the posed figure's", () => {
    // backend render/cache.py `cache_key`: SHA-256 over the canonical JSON (keys sorted, no spaces), 24 hex characters
    const key = (k: Member['keyed']) => {
      const doc: Record<string, unknown> = {
        aid: k.aid,
        height: Math.round(k.height * 100) / 100,
        model: k.model,
        ...(k.note.trim() ? { note: k.note.split(/\s+/).filter(Boolean).join(' ').toLowerCase() } : {}),
        pose: k.posture,
        prompt: k.prompt,
        style: k.style.split(/\s+/).filter(Boolean).join(' ').toLowerCase(),
        type: k.type,
      }
      return createHash('sha256').update(JSON.stringify(doc)).digest('hex').slice(0, 24)
    }
    const keys = new Set<string>()
    for (const m of people) {
      expect(m.keyed.type).toBe(m.type)
      expect(m.keyed.note).toBe(m.note)
      expect(m.keyed.style).toBe(household.style)
      expect(key(m.keyed)).toBe(m.render)
      keys.add(m.render)
      // the image the site shows, and the cache's own record of it
      expect(existsSync(resolve(__dirname, `../public/renders/${m.render}.png`))).toBe(true)
      const side = JSON.parse(readFileSync(resolve(ROOT, `image-archive/renders/${m.render}.json`), 'utf8'))
      expect(side.type).toBe(m.type)
      expect(side.note ?? '').toBe(m.note)
      expect(side.style).toBe(household.style)
      expect(side.half).toBeCloseTo(m.half, 4)
    }
    // one render each
    expect(keys.size).toBe(people.length)
    // the earlier renders kept in the cache are not shown
    for (const e of household.earlier) expect(keys.has(e.render)).toBe(false)
  })

  it('poses the site’s mannequin as v1 posed each person: hands and feet within a few centimetres', () => {
    const pairs: [V1Joint, Joint][] = [
      ['l_wrist', 'wristL'],
      ['r_wrist', 'wristR'],
      ['l_elbow', 'elbowL'],
      ['r_elbow', 'elbowR'],
      ['l_knee', 'kneeL'],
      ['r_knee', 'kneeR'],
      ['l_ankle', 'ankleL'],
      ['r_ankle', 'ankleR'],
      ['head', 'head'],
    ]
    const at = new THREE.Vector3()
    for (const m of people) {
      const body = BODIES[BODY_OF[m.type]]
      // the site's bodies stand as tall as v1's types
      expect(body.stature).toBeCloseTo(m.height, 3)
      const rig = new Rig(body)
      applyPose(rig, poseAs(m, rig))
      rig.update()
      // where the window stands it on its spot (its hips over v1's, and laid on its render)
      const st = standOf(m)
      for (const [v1, site] of pairs) {
        placed(st, at.setFromMatrixPosition(rig.j[site].matrixWorld), at)
        const d = at.distanceTo(new THREE.Vector3(...m.joints[v1]))
        // the lay figure's arms are shorter than v1's (its upper arm about as long as its forearm), so each hand reaches
        // for v1's wrist rather than copying v1's directions: one it can reach it lands on (moved a centimetre or two
        // toward the middle, as the renders draw it), one it cannot it falls short of by the arm's lack, up to 7 cm
        const most = ['l_knee', 'r_knee'].includes(v1) ? 0.1 : ['l_ankle', 'r_ankle', 'head'].includes(v1) ? 0.08 : 0.075
        expect(d, `${m.type} ${m.pose} ${v1}`).toBeLessThan(most)
      }
      // standing on the floor: the lower foot's ankle at the rig's ankle height
      const ankles = (['ankleL', 'ankleR'] as const).map((j) => at.setFromMatrixPosition(rig.j[j].matrixWorld).y)
      expect(Math.min(...ankles)).toBeCloseTo(rig.ankleY, 3)
    }
  })

  it("lays each mannequin on its render: their silhouettes from above overlap by three quarters or more", () => {
    const N = 768
    const kit = kitAt(1, 'lay')
    const M = new THREE.Matrix4()
    const v = new THREE.Vector3()
    const fits: number[] = []
    for (const m of people) {
      const rig = new Rig(BODIES[BODY_OF[m.type]])
      applyPose(rig, poseAs(m, rig))
      rig.update()
      const st = standOf(m)
      // the lay figure from straight above in the render's square, as the window lays the render on it: the figure's
      // front up the image, its left on the image's left (u = -x, v = -z), 2 * half m across N px
      const body = new Uint8Array(N * N)
      const px = (2 * m.half) / N
      for (const a of kit.attach) {
        if (a.part === 'glow') continue
        const g = kit.parts[a.part]
        const p = g.getAttribute('position')
        placePart('lay', rig, a, M)
        const uv: number[] = []
        for (let i = 0; i < p.count; i++) {
          placed(st, v.fromBufferAttribute(p, i).applyMatrix4(M), v)
          uv.push((m.half - v.x) / px, (m.half - v.z) / px)
        }
        const index = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i)
        for (let t = 0; t < index.length; t += 3) fill(body, N, uv, index[t], index[t + 1], index[t + 2])
      }
      const alpha = readAlpha(resolve(__dirname, `../public/renders/${m.render}.png`))
      expect(alpha.w).toBe(N)
      let both = 0
      let either = 0
      for (let k = 0; k < N * N; k++) {
        const r = alpha.a[k] > 127 ? 1 : 0
        both += body[k] & r
        either += body[k] | r
      }
      fits.push(both / either)
    }
    // per person, from the general retarget alone 0.75, 0.76, 0.67, 0.85, 0.72; with each one's adjustment 0.82, 0.80,
    // 0.82, 0.90, 0.77 (v1's own mannequin on the three renders whose reference was kept: 0.71, 0.73, 0.85)
    for (const [i, f] of fits.entries()) expect(f, `row ${people[i].row}`).toBeGreaterThan(0.75)
    expect(fits.reduce((s, f) => s + f, 0) / fits.length).toBeGreaterThan(0.8)
  })

  it('keeps each adjustment small and says why', () => {
    for (const m of people) {
      const a = m.adjust
      expect(a, `row ${m.row}`).toBeDefined()
      expect(a!.why?.length).toBeGreaterThan(20)
      for (const c of a!.at ?? []) expect(Math.abs(c)).toBeLessThanOrEqual(0.05)
      expect(Math.abs(a!.turn ?? 0)).toBeLessThanOrEqual(8)
      expect(a!.scale ?? 1).toBeGreaterThanOrEqual(0.95)
      expect(a!.scale ?? 1).toBeLessThanOrEqual(1)
      for (const c of a!.chest ?? []) expect(Math.abs(c)).toBeLessThanOrEqual(8)
      for (const c of a!.head ?? []) expect(Math.abs(c)).toBeLessThanOrEqual(15)
      for (const c of [...(a!.wristL ?? []), ...(a!.wristR ?? [])]) expect(Math.abs(c)).toBeLessThanOrEqual(0.05)
      for (const c of [a!.elbowL ?? 0, a!.elbowR ?? 0]) expect(Math.abs(c)).toBeLessThanOrEqual(30)
      // a hand bent within the wrist's range: with the rest's 4 degrees, inside a pose's ±35 (three/poses.ts LIMITS)
      for (const c of [a!.handL ?? 0, a!.handR ?? 0]) expect(Math.abs(c)).toBeLessThanOrEqual(30)
    }
  })

  it('frames the household with its squares inside the picture, square to the walls', () => {
    for (const aspect of [16 / 9, 1, 0.8]) {
      const v = viewOf(household, aspect)
      expect(v.halfW / v.halfH).toBeCloseTo(aspect, 6)
      const ux = Math.cos(v.up)
      const uy = Math.sin(v.up)
      for (const m of people) {
        for (const [x, y] of squareOf(m)) {
          const across = (x - v.cx) * uy - (y - v.cy) * ux
          const along = (x - v.cx) * ux + (y - v.cy) * uy
          expect(Math.abs(across)).toBeLessThanOrEqual(v.halfW)
          expect(Math.abs(along)).toBeLessThanOrEqual(v.halfH)
        }
      }
    }
  })

  it('opens on the whole flat, turned as the close frame is, and closes in on the household without turning', () => {
    for (const aspect of [16 / 9, 1, 0.8]) {
      const near = viewOf(household, aspect)
      const whole = wholeOf(household, aspect, near)
      expect(whole.up).toBe(near.up)
      expect(whole.halfW / whole.halfH).toBeCloseTo(aspect, 6)
      // every wall point inside the whole frame, and the close frame the smaller
      const ux = Math.cos(whole.up)
      const uy = Math.sin(whole.up)
      for (const [x, y] of household.plan.walls.flatMap((p) => p.flat())) {
        expect(Math.abs((x - whole.cx) * uy - (y - whole.cy) * ux)).toBeLessThanOrEqual(whole.halfW)
        expect(Math.abs((x - whole.cx) * ux + (y - whole.cy) * uy)).toBeLessThanOrEqual(whole.halfH)
      }
      expect(near.halfH).toBeLessThan(whole.halfH)
      // between the two: each end exactly, the size shrinking steadily, never turning
      expect(between(whole, near, 0)).toEqual(whole)
      const end = between(whole, near, 1)
      for (const k of ['cx', 'cy', 'halfW', 'halfH'] as const) expect(end[k]).toBeCloseTo(near[k], 9)
      let last = Infinity
      for (let k = 0; k <= 1; k += 0.05) {
        const v = between(whole, near, k)
        expect(v.up).toBe(near.up)
        expect(v.halfH).toBeLessThanOrEqual(last + 1e-12)
        last = v.halfH
      }
    }
  })

  /** whether plan point (x, y) is inside frame `v` */
  const inside = (v: View, x: number, y: number, slack = 1e-9) => {
    const ux = Math.cos(v.up)
    const uy = Math.sin(v.up)
    return (
      Math.abs((x - v.cx) * uy - (y - v.cy) * ux) <= v.halfW + slack && Math.abs((x - v.cx) * ux + (y - v.cy) * uy) <= v.halfH + slack
    )
  }

  it('closes in on each figure with it in the middle, its square a little under half the shorter side', () => {
    for (const aspect of [16 / 9, 1, 0.8]) {
      const near = viewOf(household, aspect)
      for (const m of people) {
        const v = closeOf(m, near, aspect)
        expect(v.up).toBe(near.up)
        expect([v.cx, v.cy]).toEqual([m.x, m.y])
        expect(v.halfW / v.halfH).toBeCloseTo(aspect, 9)
        expect(Math.min(v.halfW, v.halfH)).toBeCloseTo(CLOSE * m.half, 9)
        for (const [x, y] of squareOf(m)) expect(inside(v, x, y)).toBe(true)
      }
    }
  })

  it('frames the four of the style pass larger than the household, every square inside', () => {
    for (const aspect of [16 / 9, 1]) {
      const near = viewOf(household, aspect)
      const v = groupOf(household, GROUP, near, aspect)
      expect(v.up).toBe(near.up)
      expect(v.halfW / v.halfH).toBeCloseTo(aspect, 9)
      expect(v.halfH).toBeLessThan(near.halfH)
      for (const row of GROUP) for (const [x, y] of squareOf(people[row])) expect(inside(v, x, y)).toBe(true)
    }
  })

  it('hops from figure to figure: the ends exactly, opening out on the way, both ends in the picture at its middle', () => {
    for (const aspect of [16 / 9, 1]) {
      const near = viewOf(household, aspect)
      const close = ORDER.map((row) => closeOf(people[row], near, aspect))
      for (let i = 1; i < close.length; i++) {
        const [a, b] = [close[i - 1], close[i]]
        expect(hop(a, b, 0)).toEqual(a)
        expect(hop(a, b, 1)).toEqual(b)
        const mid = hop(a, b, 0.5)
        expect(mid.up).toBe(a.up)
        expect(mid.halfH).toBeGreaterThan(Math.max(a.halfH, b.halfH))
        expect(mid.halfW / mid.halfH).toBeCloseTo(aspect, 9)
        expect(inside(mid, a.cx, a.cy)).toBe(true)
        expect(inside(mid, b.cx, b.cy)).toBe(true)
        // the middle moves only forward along the way
        let last = -1
        for (const k of times(1, 50)) {
          const v = hop(a, b, k)
          const along = ((v.cx - a.cx) * (b.cx - a.cx) + (v.cy - a.cy) * (b.cy - a.cy)) / ((b.cx - a.cx) ** 2 + (b.cy - a.cy) ** 2)
          expect(along).toBeGreaterThanOrEqual(last - 1e-9)
          last = along
        }
      }
    }
  })

  it("lays each render as v1 does: its square on the figure's spot, its top the figure's front", () => {
    for (const m of people) {
      const sq = squareOf(m)
      // its middle on the spot, 2 * half on a side
      expect((sq[0][0] + sq[2][0]) / 2).toBeCloseTo(m.x, 9)
      expect((sq[0][1] + sq[2][1]) / 2).toBeCloseTo(m.y, 9)
      expect(Math.hypot(sq[1][0] - sq[0][0], sq[1][1] - sq[0][1])).toBeCloseTo(2 * m.half, 9)
      // the top edge's middle lies ahead of the figure, the right edge's to its right
      const top = [(sq[2][0] + sq[3][0]) / 2 - m.x, (sq[2][1] + sq[3][1]) / 2 - m.y]
      expect(top[0]).toBeCloseTo(m.half * Math.cos(m.heading), 9)
      expect(top[1]).toBeCloseTo(m.half * Math.sin(m.heading), 9)
      const right = [(sq[1][0] + sq[2][0]) / 2 - m.x, (sq[1][1] + sq[2][1]) / 2 - m.y]
      expect(right[0]).toBeCloseTo(m.half * Math.sin(m.heading), 9)
      expect(right[1]).toBeCloseTo(-m.half * Math.cos(m.heading), 9)
    }
  })
})
